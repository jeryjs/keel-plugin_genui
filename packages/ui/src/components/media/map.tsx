// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/Map.tsx.
// A tiny in-house slippy map (no Leaflet: ~4 KB vs ~40 KB min): OpenStreetMap raster tiles
// fetched by the server (web.tile), pins for places (names without lat/lng geocoded via
// web.geocode, nudged toward places already known), drag to pan, buttons / double click /
// ctrl+wheel / +- keys to zoom, a route line per day, a tour that drops pins in turn
// (skipped under prefers-reduced-motion) and a selected place's card with its Wikipedia photo.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useHost } from "../../host";
import { ErrorLine } from "../../render";
import { list, seriesColor, type Props } from "../../values";
import { errorOf, isOff, lookup, peek, reducedMotion, usePhotoUrl, useLookup, type FoundImage, type Located } from "./lookups";
import { clampView, fitView, groupByDay, pan, project, readPlaces, toScreen, tourStep, visibleTiles, zoomAround, type Size, type View } from "./map-math";
import { Credit, Link, OffLine, Style } from "./kit";

const PADDING = 44;
const FIT_MAX_ZOOM = 15;
const SINGLE_ZOOM = 14;
const HEIGHT = 340;

type Pos = { ok: true; at: Located } | { ok: false; error: string; off: boolean };

function useGeocoded(names: readonly (string | null)[], given: readonly (Located | null)[]): Map<number, Pos> {
  const host = useHost();
  const [found, setFound] = useState(() => new Map<number, Pos>());
  const key = names.map((n, i) => (given[i] ? "" : n ?? "")).join("\u0001");
  useEffect(() => {
    let live = true;
    const anchor = given.find((g) => g !== null) ?? null;
    void (async () => {
      let near: Located | null = anchor;
      for (let i = 0; i < names.length; i++) {
        const name = names[i];
        if (!live) return;
        if (name == null || given[i]) continue;
        const args = { name, near: near === null ? null : { lat: near.lat, lng: near.lng } };
        let pos: Pos;
        try {
          const at = peek<Located>("web.geocode", args) ?? (await lookup<Located>(host.data, "web.geocode", args));
          pos = { ok: true, at };
          near ??= at;
        } catch (cause) {
          pos = { ok: false, error: errorOf(cause), off: isOff(cause) };
        }
        if (live) setFound((m) => new Map(m).set(i, pos));
      }
    })();
    return () => void (live = false);
  }, [key]);
  return found;
}

function MapTile({ z, x, y, left, top, size }: { z: number; x: number; y: number; left: number; top: number; size: number }) {
  const host = useHost();
  const tile = useLookup<string>(host.data, "web.tile", { z, x, y });
  const style = { left: left + "px", top: top + "px", width: size + 0.5 + "px", height: size + 0.5 + "px" };
  // A failed tile shows as a muted square with the error as its tooltip, so a broken map never looks merely empty.
  if (tile.status === "missing") return <div class="m-tile m-tile-failed" style={style} title={tile.error} />;
  if (tile.status !== "ok") return null;
  return <img class="m-tile" src={tile.value} alt="" draggable={false} style={style} />;
}

function PlacePhoto({ title }: { title: string }) {
  const host = useHost();
  const photo = useLookup<FoundImage | null>(host.data, "web.photo", { title });
  const url = usePhotoUrl(host.data, photo.status === "ok" && photo.value !== null ? photo.value.url : null);
  if (photo.status !== "ok" || photo.value === null) return null;
  return (
    <div>
      <div class="m-frame m-photo">{url.status === "ok" ? <img src={url.value} alt={title} /> : <span class="m-skel" />}</div>
      <Credit image={photo.value} />
    </div>
  );
}

export function MapView({ props }: { props: Props }) {
  const host = useHost();
  const places = useMemo(() => readPlaces(list(props.places)), [props.places]);
  const groups = useMemo(() => groupByDay(places), [places]);
  const order = groups.flatMap((g) => g.places);
  const given = places.map((p) => p?.given ?? null);
  const looked = useGeocoded(places.map((p) => p?.name ?? null), given);
  const at = (i: number): Located | null => given[i] ?? (looked.get(i)?.ok ? (looked.get(i) as { at: Located }).at : null);
  const known = order.filter((i) => at(i) !== null);
  const failed = order.filter((i) => looked.get(i)?.ok === false);
  const isOffAt = (i: number) => (looked.get(i) as { off: boolean }).off;
  const skipped = failed.filter(isOffAt);
  const missing = failed.filter((i) => !isOffAt(i));
  const off = skipped.length > 0 && known.length === 0;

  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (el === null) return;
    setWidth(el.clientWidth || 600);
    if (typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth || 600));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const size: Size = { width, height: HEIGHT };
  const fitted = fitView(known.map((i) => project(at(i)!.lat, at(i)!.lng)), size, PADDING, known.length === 1 ? SINGLE_ZOOM : FIT_MAX_ZOOM);
  const [moved, setMoved] = useState<View | null>(null);
  const view = moved ?? fitted;

  // Tour: pins drop one by one at tourStep's pace; reduced motion shows them all.
  const touring = props.tour === true && !reducedMotion();
  const [shown, setShown] = useState(touring ? 0 : Infinity);
  useEffect(() => {
    if (!touring || shown >= order.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 300 : tourStep(order.length));
    return () => clearTimeout(t);
  }, [touring, shown, order.length]);
  const rank = new Map(order.map((i, n) => [i, n]));
  const down = (i: number) => (rank.get(i) ?? 0) < shown;

  const [selected, setSelected] = useState<number | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; view: View; moved: boolean } | null>(null);
  const zoomBy = (d: number, anchor = { left: width / 2, top: HEIGHT / 2 }) => setMoved(zoomAround(view, Math.round(view.zoom) + d, anchor, size));

  useEffect(() => {
    const el = box.current;
    if (el === null) return;
    // ctrl/⌘ + wheel (and trackpad pinch) zooms; a plain wheel scrolls the chat.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setMoved((v) => zoomAround(v ?? fitted, (v ?? fitted).zoom - e.deltaY / 200, { left: e.clientX - r.left, top: e.clientY - r.top }, size));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  if (list(props.places).length === 0) return <ErrorLine message="Map needs places: [{name, lat?, lng?, note?, day?, wiki?}]" />;
  if (off) return <><Style /><OffLine what="Map" /></>;

  const dayColor = (i: number) => seriesColor(Math.max(0, groups.findIndex((g) => g.places.includes(i))) + (groups.length > 1 ? 0 : 0));
  const screen = (i: number) => toScreen(project(at(i)!.lat, at(i)!.lng), view, size);
  const sel = selected === null ? null : places[selected] ?? null;
  return (
    <div class="m-col">
      <Style />
      <div ref={box} class="m-map" tabIndex={0} role="application" aria-label={"Map of " + order.map((i) => places[i]!.name).join(", ")}
        onKeyDown={(e) => {
          const step = 80;
          const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
          if (e.key === "+" || e.key === "=") zoomBy(1);
          else if (e.key === "-") zoomBy(-1);
          else if (e.key === "Escape") setSelected(null);
          else if (moves[e.key]) setMoved(pan(view, moves[e.key]![0], moves[e.key]![1], size));
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, view, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d === null || d.id !== e.pointerId) return;
          const dx = e.clientX - d.x, dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 4) return;
          if (!d.moved) (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          d.moved = true;
          setMoved(pan(d.view, dx, dy, size));
        }}
        onPointerUp={() => void (drag.current = null)}
        onDblClick={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          zoomBy(1, { left: e.clientX - r.left, top: e.clientY - r.top });
        }}>
        {visibleTiles(view, size).map((t) => <MapTile key={t.key} z={t.z} x={t.x} y={t.y} left={t.left} top={t.top} size={t.size} />)}
        {props.route === true ? (
          <svg width={width} height={HEIGHT} aria-hidden>
            {groups.map((g, n) => {
              const pts = g.places.filter((i) => at(i) !== null && down(i)).map((i) => { const s = screen(i); return `${s.left},${s.top}`; });
              return pts.length < 2 ? null : <polyline key={n} points={pts.join(" ")} fill="none" stroke={dayColor(g.places[0]!)} stroke-width={3} stroke-linejoin="round" stroke-dasharray="7 5" opacity={0.9} />;
            })}
          </svg>
        ) : null}
        {order.map((i, n) => {
          if (at(i) === null || !down(i)) return null;
          const s = screen(i);
          return (
            <button key={i} type="button" class={"m-mark" + (touring ? " m-drop" : "")} style={{ left: s.left + "px", top: s.top + "px", zIndex: selected === i ? 3 : 1 }}
              aria-label={`${n + 1}. ${places[i]!.name}`} aria-pressed={selected === i}
              onPointerDown={(e) => e.stopPropagation()} onClick={() => setSelected(selected === i ? null : i)}>
              <b style={{ background: dayColor(i) }}>{n + 1}</b><i />
            </button>
          );
        })}
        <div class="m-ctl" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1)}>+</button>
          <button type="button" aria-label="Zoom out" onClick={() => zoomBy(-1)}>−</button>
          <button type="button" aria-label="Fit all places" onClick={() => setMoved(null)}>⌂</button>
        </div>
        <div class="m-attr">© <Link url="https://www.openstreetmap.org/copyright">OpenStreetMap</Link> contributors</div>
      </div>
      {groups.length > 1 ? (
        <div class="m-legend">{groups.map((g, n) => <span key={n}><i style={{ background: dayColor(g.places[0]!) }} />{g.label ?? "Other"}</span>)}</div>
      ) : null}
      {sel !== null ? (
        <div class="g-tile">
          <strong>{sel.name}</strong>
          {sel.note ? <span class="g-dim g-small">{sel.note}</span> : null}
          {sel.wiki ? <PlacePhoto title={sel.wiki} /> : null}
        </div>
      ) : null}
      {skipped.length > 0 ? <p class="m-off">Web lookups are off (Generative UI plugin settings), so these aren't placed: {skipped.map((i) => places[i]!.name).join(", ")}</p> : null}
      {missing.length > 0 ? <p class="m-off">Not found: {missing.map((i) => places[i]!.name).join(", ")}</p> : null}
    </div>
  );
}
