// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/webMedia.tsx (ImageSearch,
// Gallery) and references.tsx (Hotspots). Searches and Commons photos come through the server's
// web.* lookups; paths and https URLs the block names go through the host's imageUrl as Image does.
import { useEffect, useState } from "preact/hooks";
import { useHost } from "../../host";
import { ErrorLine } from "../../render";
import { finiteNumber, isObject, list, optionalText, text, type Props } from "../../values";
import type { Value } from "@genui/lang";
import { usePhotoUrl, useLookup, type FoundImage, type Lookup } from "./lookups";
import { Credit, OffLine, Style } from "./kit";

/** An object value's fields (actions and lists are not fields). */
const fields = (v: Value): Readonly<Record<string, Value>> | null => (isObject(v) && !("kind" in v && v.kind === "action") ? (v as Readonly<Record<string, Value>>) : null);

const ASPECT: Record<string, string> = { wide: "16 / 9", square: "1 / 1", tall: "3 / 4" };

/** The searched photo and its displayable URL. */
function useSearched(query: string | null): { found: Lookup<FoundImage>; url: Lookup<string> } {
  const host = useHost();
  const found = useLookup<FoundImage>(host.data, "web.search", query === null || query.trim() === "" ? null : { query: query.trim() });
  const url = usePhotoUrl(host.data, found.status === "ok" ? found.value.url : null);
  return { found, url };
}

function Picture({ state, alt, aspect, note }: { state: Lookup<string>; alt: string; aspect: string; note?: string | null }) {
  return (
    <div class="m-frame" style={{ aspectRatio: aspect }}>
      {state.status === "ok" ? <img src={state.value} alt={alt} /> : note ? <span class="m-note">{note}</span>
        : state.status === "loading" ? <span class="m-skel" role="status" aria-label={"Loading " + alt} />
        : <span class="m-note">{state.status === "off" ? "Web lookups are off" : state.error}</span>}
    </div>
  );
}

export function ImageSearch({ props }: { props: Props }) {
  const query = text(props.query);
  const alt = optionalText(props.alt) ?? query;
  const aspect = ASPECT[text(props.aspect)] ?? ASPECT.wide!;
  const { found, url } = useSearched(query);
  if (query.trim() === "") return <ErrorLine message="ImageSearch needs a query" />;
  if (found.status === "off") return <><Style /><OffLine what="ImageSearch" /></>;
  const missing = found.status === "missing" ? found.error : null;
  return (
    <figure class="m-col" style={{ margin: 0 }}>
      <Style />
      <Picture state={found.status === "ok" ? url : found.status === "loading" ? found : { status: "missing", error: missing ?? "" }} alt={alt} aspect={aspect} />
      {found.status === "ok" ? <Credit image={found.value} /> : null}
    </figure>
  );
}

interface Entry { readonly src: string | null; readonly query: string | null; readonly caption: string | null }
function entryOf(item: Value): Entry | null {
  if (typeof item === "string") return item.trim() === "" ? null : { src: item.trim(), query: null, caption: null };
  const f = fields(item);
  if (f === null) return null;
  const src = optionalText(f.src)?.trim() || null;
  const query = optionalText(f.query)?.trim() || null;
  if (src === null && query === null) return null;
  return { src, query, caption: optionalText(f.caption)?.trim() || null };
}

function GalleryTile({ entry }: { entry: Entry }) {
  const host = useHost();
  const { found, url } = useSearched(entry.src === null ? entry.query : null);
  const direct = entry.src === null ? null : host.imageUrl(entry.src);
  const state: Lookup<string> = entry.src !== null
    ? direct === null ? { status: "missing", error: "Can't show " + entry.src } : { status: "ok", value: direct }
    : found.status === "ok" ? url : found.status === "loading" ? found : found.status === "off" ? found : { status: "missing", error: `No photo found for “${entry.query}”` };
  const alt = entry.caption ?? entry.query ?? entry.src ?? "";
  return (
    <figure role="listitem" class="m-col" style={{ margin: 0, gap: "4px" }}>
      <Picture state={state} alt={alt} aspect="4 / 3" />
      {entry.caption ? <span class="m-cap">{entry.caption}</span> : null}
      {found.status === "ok" ? <Credit image={found.value} /> : null}
    </figure>
  );
}

export function Gallery({ props }: { props: Props }) {
  const items = list(props.images);
  const entries = items.map(entryOf);
  if (items.length === 0) return <ErrorLine message="Gallery needs images: paths, https URLs or {query} searches" />;
  const shown = entries.filter((e): e is Entry => e !== null);
  const requested = finiteNumber(props.columns);
  const auto = shown.length === 1 ? 1 : shown.length === 2 || shown.length === 4 ? 2 : 3;
  const columns = requested === null ? auto : Math.min(6, Math.max(1, Math.round(requested)));
  const bad = entries.findIndex((e, i) => e === null && i < entries.length - 1);
  return (
    <div class="m-col">
      <Style />
      {bad === -1 ? null : <ErrorLine message={`Gallery item ${bad + 1} needs a src (path or https URL) or a query`} />}
      <div role="list" aria-label="Gallery" class="m-grid" style={{ gridTemplateColumns: `repeat(auto-fill,minmax(max(8rem,calc((100% - ${columns - 1} * 8px) / ${columns})),1fr))` }}>
        {shown.map((entry, i) => <GalleryTile key={i + (entry.src ?? entry.query ?? "")} entry={entry} />)}
      </div>
    </div>
  );
}

interface HotPoint { readonly n: number; readonly x: number; readonly y: number; readonly title: string; readonly text: string | null }
export function hotspotPoints(items: readonly Value[]): HotPoint[] {
  return items.flatMap((item, i) => {
    const f = fields(item);
    if (f === null) return [];
    const x = finiteNumber(f.x);
    const y = finiteNumber(f.y);
    const title = optionalText(f.title)?.trim() ?? "";
    if (x === null || y === null || title === "") return [];
    return [{ n: i + 1, x: Math.min(100, Math.max(0, x)), y: Math.min(100, Math.max(0, y)), title, text: optionalText(f.text)?.trim() || null }];
  });
}

/** A displayable URL for `src`: the host's, or a workspace .svg read as text through the bridge; null otherwise. */
function useSourceUrl(src: string): { url: string | null; waiting: boolean } {
  const host = useHost();
  const direct = src === "" ? null : host.imageUrl(src);
  const svg = direct === null && /\.svg$/i.test(src) && host.data !== null;
  const [read, setRead] = useState<{ src: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!svg || host.data === null) return;
    let live = true;
    void host.data.read(src, true).then((r) => {
      if (live) setRead({ src, url: r.ok && typeof r.value === "string" ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(r.value) : null });
    });
    return () => void (live = false);
  }, [src, svg]);
  if (direct !== null) return { url: direct, waiting: false };
  if (!svg) return { url: null, waiting: false };
  return read?.src === src ? { url: read.url, waiting: false } : { url: null, waiting: true };
}

/** Numbered pins at x/y percentages, mirrored by a numbered list (the keyboard and screen-reader path). */
export function Hotspots({ props }: { props: Props }) {
  const src = text(props.image).trim();
  const { url, waiting } = useSourceUrl(src);
  const points = hotspotPoints(list(props.points));
  const [open, setOpen] = useState<number | null>(null);
  if (src === "") return <ErrorLine message="Hotspots needs an image" />;
  const toggle = (n: number) => setOpen((o) => (o === n ? null : n));
  return (
    <div class="m-col" onKeyDown={(e) => e.key === "Escape" && setOpen(null)}>
      <Style />
      <div class="m-hot">
        {url === null ? <div class="m-frame" style={{ aspectRatio: "16 / 9", border: 0 }}>{waiting ? <span class="m-skel" /> : <span class="m-note">{src}</span>}</div> : null}
        <img hidden={url === null} src={url ?? undefined} alt={points.length ? "Picture with " + points.map((p) => `${p.n}. ${p.title}`).join(", ") : "Picture"} />
        {points.map((p) => (
          <button key={p.n} type="button" class="m-pin" aria-pressed={open === p.n} aria-label={`${p.n}. ${p.title}`}
            style={{ left: `clamp(14px, ${p.x}%, calc(100% - 14px))`, top: `clamp(14px, ${p.y}%, calc(100% - 14px))` }} onClick={() => toggle(p.n)}>{p.n}</button>
        ))}
      </div>
      <ol class="m-list">
        {points.map((p) => (
          <li key={p.n}>
            <button type="button" class="m-row" aria-expanded={open === p.n} onClick={() => toggle(p.n)}>
              <span class="m-num">{p.n}</span>
              <span class="m-rowt"><span>{p.title}</span>{open === p.n && p.text ? <span>{p.text}</span> : null}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
