// Ported from ComicBit/bb-plugin-genui (Apache-2.0): ui/components/mapMath.ts and core/map.ts.
// Web Mercator math for Map (world coordinates run 0..1 across and down; a view is
// the world point at the viewport's centre and a fractional zoom), plus the places
// as written and their grouping by day. Pure: no DOM.
import type { Value } from "@genui/lang";

export const TILE_SIZE = 256;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 18;
const MAX_LATITUDE = 85.05112878;

export interface Point { readonly x: number; readonly y: number }
export interface View extends Point { readonly zoom: number }
export interface Size { readonly width: number; readonly height: number }
export interface Tile { readonly z: number; readonly x: number; readonly y: number; readonly key: string; readonly left: number; readonly top: number; readonly size: number }

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const worldSize = (zoom: number) => TILE_SIZE * 2 ** zoom;

export function project(lat: number, lng: number): Point {
  const sin = Math.sin((clamp(lat, -MAX_LATITUDE, MAX_LATITUDE) * Math.PI) / 180);
  return { x: (lng + 180) / 360, y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI) };
}

export function clampView(view: View, size: Size): View {
  const zoom = clamp(view.zoom, MIN_ZOOM, MAX_ZOOM);
  const half = size.height / 2 / worldSize(zoom);
  const y = half >= 0.5 ? 0.5 : clamp(view.y, half, 1 - half);
  return { x: view.x - Math.floor(view.x), y, zoom };
}

export function fitView(points: readonly Point[], size: Size, padding: number, maxZoom: number): View {
  if (points.length === 0) return clampView({ x: 0.5, y: 0.5, zoom: MIN_ZOOM }, size);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const width = Math.max(1, size.width - 2 * padding);
  const height = Math.max(1, size.height - 2 * padding);
  const zoomFor = (span: number, pixels: number) => (span === 0 ? maxZoom : Math.log2(pixels / (span * TILE_SIZE)));
  const zoom = Math.min(maxZoom, zoomFor(maxX - minX, width), zoomFor(maxY - minY, height));
  return clampView({ x: (minX + maxX) / 2, y: (minY + maxY) / 2, zoom }, size);
}

export function toScreen(point: Point, view: View, size: Size): { readonly left: number; readonly top: number } {
  const scale = worldSize(view.zoom);
  const dx = point.x - view.x;
  return { left: (dx - Math.round(dx)) * scale + size.width / 2, top: (point.y - view.y) * scale + size.height / 2 };
}

export function pan(view: View, dx: number, dy: number, size: Size): View {
  const scale = worldSize(view.zoom);
  return clampView({ x: view.x - dx / scale, y: view.y - dy / scale, zoom: view.zoom }, size);
}

export function zoomAround(view: View, zoom: number, anchor: { left: number; top: number }, size: Size): View {
  const target = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const ox = anchor.left - size.width / 2;
  const oy = anchor.top - size.height / 2;
  const before = worldSize(view.zoom);
  const after = worldSize(target);
  return clampView({ x: view.x + ox / before - ox / after, y: view.y + oy / before - oy / after, zoom: target }, size);
}

export const tileZoom = (view: View): number => clamp(Math.round(view.zoom), 0, MAX_ZOOM);

export function visibleTiles(view: View, size: Size, z = tileZoom(view)): Tile[] {
  const count = 2 ** z;
  const scale = worldSize(view.zoom);
  const tileSize = scale / count;
  const left = view.x - size.width / 2 / scale;
  const right = view.x + size.width / 2 / scale;
  const top = view.y - size.height / 2 / scale;
  const bottom = view.y + size.height / 2 / scale;
  const tiles: Tile[] = [];
  for (let ty = Math.max(0, Math.floor(top * count)); ty <= Math.min(count - 1, Math.floor(bottom * count)); ty += 1) {
    for (let tx = Math.floor(left * count); tx <= Math.floor(right * count); tx += 1) {
      tiles.push({ z, x: ((tx % count) + count) % count, y: ty, key: `${z}/${tx}/${ty}`, left: (tx / count - view.x) * scale + size.width / 2, top: (ty / count - view.y) * scale + size.height / 2, size: tileSize });
    }
  }
  return tiles;
}

export const TOUR_MS = 6000;
export const tourStep = (count: number): number => clamp(TOUR_MS / Math.max(1, count - 1), 300, 1500);

export interface MapPlace {
  readonly name: string;
  readonly note: string | null;
  readonly given: { readonly lat: number; readonly lng: number } | null;
  readonly day: string | null;
  readonly wiki: string | null;
}

const str = (v: Value | undefined): string | null => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);

function dayLabel(value: Value | undefined): string | null {
  const text = str(value)?.trim() ?? null;
  if (text === null || text === "") return null;
  return /^\d+$/.test(text) ? `Day ${Number(text)}` : text.slice(0, 40);
}

/** Each place as written ({name, lat?, lng?, note?, day?, wiki?} or a bare name); a place without day stays on the previous one's. */
export function readPlaces(items: readonly Value[]): (MapPlace | null)[] {
  let day: string | null = null;
  return items.map((item) => {
    const fields = (typeof item === "object" && item !== null && !Array.isArray(item) ? item : { name: item }) as Record<string, Value>;
    const name = str(fields.name)?.trim() ?? "";
    if (name === "") return null;
    day = dayLabel(fields.day) ?? day;
    const { lat, lng } = fields;
    const valid = typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    return { name, note: str(fields.note)?.trim() || null, given: valid ? { lat, lng } : null, day, wiki: str(fields.wiki)?.trim() || null };
  });
}

export interface DayGroup { readonly label: string | null; readonly places: readonly number[] }

/** Places by day, days in first-appearance order: the order stops are numbered, routed and toured. */
export function groupByDay(places: readonly (MapPlace | null)[]): DayGroup[] {
  const groups = new Map<string | null, number[]>();
  places.forEach((place, index) => {
    if (place === null) return;
    const group = groups.get(place.day);
    if (group === undefined) groups.set(place.day, [index]);
    else group.push(index);
  });
  return [...groups].map(([label, indexes]) => ({ label, places: indexes }));
}
