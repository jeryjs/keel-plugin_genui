// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
import { useContext } from "preact/hooks";
import { InTableContext, useHost, useRuntime } from "../host";
import { Icon as Glyph } from "../icons";
import { Markdown } from "../markdown";
import { RenderNode, register } from "../render";
import { useItemFeedback } from "./feedback";
import { actions, cn, display, finiteNumber, isNode, isObject, list, optionalText, text, tone, type Props } from "../values";

export function Text({ props }: { props: Props }) {
  const t = tone(props.tone);
  return <Markdown text={text(props.text)} class={t === "neutral" ? undefined : "t-" + t} />;
}

const CALLOUT_ICON = { neutral: "info", info: "info", good: "circle-check", warn: "alert-triangle", bad: "circle-x" } as const;

export function Callout({ props }: { props: Props }) {
  const t = tone(props.tone);
  const title = optionalText(props.title);
  return (
    <div class={"g-callout p-" + t} role="note">
      <Glyph name={CALLOUT_ICON[t]} class={t === "neutral" ? "g-dim" : "t-" + t} />
      <div class="g-grow">
        {title ? <div style={{ fontWeight: 600 }}><Markdown text={title} inline /></div> : null}
        <Markdown text={text(props.text)} />
      </div>
    </div>
  );
}

export function Metric({ props }: { props: Props }) {
  const note = optionalText(props.note);
  const t = tone(props.tone);
  const source = optionalText(props.source);
  return (
    <div class="g-metric">
      <span class="g-small g-dim">{text(props.label)}</span>
      <span class={cn("g-metric-v", t !== "neutral" && "t-" + t)}>{text(props.value)}</span>
      {note === null ? null : <span class="g-small g-dim"><Markdown text={note} inline /></span>}
      {source === null ? null : <span class="g-small g-dim">Source: {source}</span>}
    </div>
  );
}

/** Standalone a tinted pill; in a table cell a colored dot before plain text. */
export function Badge({ props }: { props: Props }) {
  const inTable = useContext(InTableContext);
  const t = tone(props.tone);
  if (inTable) {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
        <span class={"g-dot p-" + t} />
        {text(props.text)}
      </span>
    );
  }
  return <span class={"g-pill p-" + t}>{text(props.text)}</span>;
}

export function Icon({ props }: { props: Props }) {
  const t = tone(props.tone);
  return <Glyph name={text(props.name)} size={18} class={t === "neutral" ? undefined : "t-" + t} />;
}

function Cell({ value }: { value: unknown }) {
  if (isNode(value)) return <RenderNode node={value} />;
  return typeof value === "string" ? <Markdown text={value} inline /> : <>{display(value)}</>;
}

/** An object, or a list of [key, value] pairs. */
export function KeyValue({ props }: { props: Props }) {
  const pairs: [string, unknown][] = Array.isArray(props.pairs)
    ? props.pairs.flatMap((pair): [string, unknown][] => (Array.isArray(pair) && pair.length >= 2 ? [[display(pair[0]), pair[1]]] : isObject(pair) && "key" in pair ? [[display(pair.key), pair.value]] : []))
    : isObject(props.pairs) && !isNode(props.pairs)
      ? Object.entries(props.pairs)
      : [];
  return (
    <dl class="g-kv">
      {pairs.map(([key, value], index) => [<dt key={"k" + index}>{key}</dt>, <dd key={"v" + index}><Cell value={value} /></dd>])}
    </dl>
  );
}

export function Image({ props }: { props: Props }) {
  const host = useHost();
  const src = text(props.src);
  const url = host.imageUrl(src);
  const alt = optionalText(props.alt) ?? "";
  if (url === null) return <p class="g-dim g-small"><Glyph name="image" size={14} /> {alt || src}</p>;
  return <img class="g-img" src={url} alt={alt} loading="lazy" />;
}

export function File({ props }: { props: Props }) {
  const host = useHost();
  const path = text(props.path);
  const line = finiteNumber(props.line);
  const label = line === null ? path : path + ":" + line;
  const inner = [<Glyph key="i" name="file-text" size={14} />, <span key="t">{label}</span>];
  if (host.openFile === null) return <span class="g-filelink g-dim" style={{ cursor: "default" }}>{inner}</span>;
  const open = host.openFile;
  return (
    <button type="button" class="g-filelink" title={"Open " + label} onClick={async () => {
      if (!(await open(path, line ?? undefined))) host.notify("Couldn't open " + path, "error");
    }}>{inner}</button>
  );
}

/** Rows {title, detail?, icon?, value?, tone?, action?}; a row with an action is clickable. */
export function List({ props }: { props: Props }) {
  const runtime = useRuntime();
  const fb = useItemFeedback({ comments: props.comments === true, editable: props.editable === true });
  return (
    <ul class="g-listrows">
      {list(props.items).map((item, index) => {
        const given: Readonly<Record<string, unknown>> = isObject(item) ? item : { title: item };
        const original = { title: text(given.title), ...(optionalText(given.detail) ? { detail: text(given.detail) } : {}) };
        const row: Readonly<Record<string, unknown>> = { ...given, ...fb.fields(index, original) };
        const run = actions(row.action as Props[string]);
        const t = tone(row.tone);
        const icon = optionalText(row.icon);
        const value = row.value;
        const detail = optionalText(row.detail);
        const clickable = run.length > 0;
        return (
          <li key={index} class="g-listrow" role={clickable ? "button" : undefined} tabIndex={clickable ? 0 : undefined}
            onClick={clickable ? () => void runtime.run(run) : undefined}
            onKeyDown={clickable ? (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); void runtime.run(run); } } : undefined}>
            {icon ? <Glyph name={icon} class={t === "neutral" ? "g-dim" : "t-" + t} /> : t !== "neutral" ? <span class={"g-dot p-" + t} /> : null}
            <div class="g-grow">
              <div><Markdown text={text(row.title)} inline /></div>
              {detail ? <div class="g-small g-dim"><Markdown text={detail} inline /></div> : null}
              {fb.enabled ? <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>{fb.controls(index, `"${original.title}"`, original)}</div> : null}
            </div>
            {value === undefined || value === null ? null : <span class="g-dim"><Cell value={value} /></span>}
            {clickable ? <Glyph name="chevron-right" size={14} class="g-dim" /> : null}
          </li>
        );
      })}
    </ul>
  );
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function Sources({ props }: { props: Props }) {
  const host = useHost();
  const links = list(props.links).map((link) => {
    if (!isObject(link)) return { url: text(link), title: null, note: null };
    const o = link as Readonly<Record<string, unknown>>;
    return { url: text(o.url), title: optionalText(o.title), note: optionalText(o.note) };
  });
  return (
    <div class="g-chips">
      {links.filter((link) => /^https?:\/\//i.test(link.url)).map((link, index) => (
        <button key={index} type="button" class="g-chip" title={link.note ?? link.url} onClick={() => host.openUrl(link.url)}>
          <span class="g-dim">{index + 1}</span>
          {link.title ?? hostname(link.url)}
        </button>
      ))}
    </div>
  );
}

export function Entity({ props }: { props: Props }) {
  const host = useHost();
  const image = optionalText(props.image);
  const imageUrl = image === null ? null : host.imageUrl(image);
  const url = optionalText(props.url);
  const note = optionalText(props.note);
  const facts = isObject(props.facts) && !isNode(props.facts) ? Object.entries(props.facts) : [];
  const kind = optionalText(props.kind);
  return (
    <div class="g-entity">
      {imageUrl ? <img src={imageUrl} alt="" loading="lazy" /> : null}
      <div class="g-grow g-col" style={{ gap: "4px" }}>
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <strong>{text(props.name)}</strong>
          {kind && kind !== "other" ? <span class="g-pill">{kind}</span> : null}
          {url && /^https?:\/\//i.test(url) ? <button type="button" class="g-filelink" onClick={() => host.openUrl(url)}><Glyph name="external-link" size={13} />{hostname(url)}</button> : null}
        </div>
        {note ? <Markdown text={note} class="g-dim" /> : null}
        {facts.length > 0 ? <dl class="g-kv g-small">{facts.map(([k, v], i) => [<dt key={"k" + i}>{k}</dt>, <dd key={"v" + i}><Cell value={v} /></dd>])}</dl> : null}
      </div>
    </div>
  );
}

register({ Text, Callout, Metric, Badge, Icon, KeyValue, Image, File, List, Sources, Entity });
