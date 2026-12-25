// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
import { useState } from "preact/hooks";
import type { Value } from "@genui/lang";
import { InTableContext } from "../host";
import { Icon } from "../icons";
import { RenderNode, register } from "../render";
import { useItemFeedback } from "./feedback";
import { cn, display, finiteNumber, formatNumber, isNode, isObject, list, optionalText, text, tone, type Props, type Tone } from "../values";

type Fields = Readonly<Record<string, unknown>>;
const fields = (item: Value, key = "title"): Fields => (isObject(item) && !isNode(item) ? (item as Fields) : { [key]: item });
const toneVar: Record<Tone, string> = { neutral: "var(--g-faint)", good: "var(--g-good)", warn: "var(--g-warn)", bad: "var(--g-bad)", info: "var(--g-accent)" };

export function Table({ props }: { props: Props }) {
  const columns = list(props.columns).map(display);
  const rows = list(props.rows);
  const source = optionalText(props.source);
  const fb = useItemFeedback({ comments: props.comments === true, editable: false });
  const numeric = columns.map((_, c) => rows.length > 0 && rows.every((r) => { const v = list(r)[c]; return typeof v === "number" || v === null || v === undefined; }));
  return (
    <div class="g-col" style={{ gap: "6px" }}>
      <div class="g-tablewrap">
        <table class="g-table">
          <thead><tr>{columns.map((c, i) => <th key={i} class={cn(numeric[i] && "num")}>{c}</th>)}{fb.enabled ? <th aria-label="Comments" /> : null}</tr></thead>
          <InTableContext.Provider value={true}>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {(Array.isArray(row) ? row : isObject(row) ? columns.map((c) => (row as Fields)[c] as Value) : [row]).map((cell, i) => (
                    <td key={i} class={cn(numeric[i] && "num")}>{isNode(cell) ? <RenderNode node={cell} /> : typeof cell === "number" ? formatNumber(cell) : display(cell)}</td>
                  ))}
                  {fb.enabled ? <td>{fb.controls(r, `row ${r + 1}` + (Array.isArray(row) && !isNode(row[0]) && row[0] !== undefined ? ` (${display(row[0] as Value)})` : ""), {})}</td> : null}
                </tr>
              ))}
            </tbody>
          </InTableContext.Provider>
        </table>
      </div>
      {source ? <span class="g-small g-dim">Source: {source}</span> : null}
    </div>
  );
}

export function Progress({ props }: { props: Props }) {
  const value = finiteNumber(props.value) ?? 0;
  const explicit = finiteNumber(props.max);
  const max = explicit ?? 100;
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const label = optionalText(props.label);
  const t = tone(props.tone);
  return (
    <div class="g-field">
      <div class="g-inline g-small" style={{ justifyContent: "space-between" }}>
        <span class="g-dim">{label}</span>
        <span style={{ fontWeight: 500 }}>{explicit === null ? Math.round(ratio * 100) + "%" : formatNumber(value) + "/" + formatNumber(explicit)}</span>
      </div>
      <div class="g-bar" role="progressbar" aria-label={label ?? undefined} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
        <div style={{ width: ratio * 100 + "%", background: t === "neutral" ? "var(--g-accent)" : toneVar[t] }} />
      </div>
    </div>
  );
}

export function Steps({ props }: { props: Props }) {
  const items = list(props.items);
  const fb = useItemFeedback({ comments: props.comments === true, editable: props.editable === true });
  return (
    <ol class="g-steps">
      {items.map((item, i) => {
        const raw = fields(item);
        const original = { title: text(raw.title), ...(optionalText(raw.detail) ? { detail: text(raw.detail) } : {}) };
        const f: Fields = { ...raw, ...fb.fields(i, original) };
        const s = f.status === "done" || f.status === "current" || f.status === "blocked" ? f.status : "todo";
        const detail = optionalText(f.detail);
        return (
          <li key={i} class={"s-" + s}>
            <span class="g-stepmark">{s === "done" ? <Icon name="check" size={12} /> : s === "blocked" ? "!" : i + 1}</span>
            <div class="g-grow">
              <div class="g-steptitle">{text(f.title)}{s === "blocked" ? <span class="g-small t-bad" style={{ marginLeft: "8px" }}>Blocked</span> : null}</div>
              {detail ? <div class="g-small g-dim">{detail}</div> : null}
              {fb.controls(i, `step ${i + 1} (${original.title})`, original)}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function Timeline({ props }: { props: Props }) {
  return (
    <ol class="g-timeline">
      {list(props.items).map((item, i) => {
        const f = fields(item);
        const detail = optionalText(f.detail);
        return (
          <li key={i}>
            <span class="g-small g-dim g-mono g-ttime">{text(f.time)}</span>
            <span class="g-tdot" style={{ background: toneVar[tone(f.tone)] }} />
            <div class="g-grow"><div>{text(f.title)}</div>{detail ? <div class="g-small g-dim">{detail}</div> : null}</div>
          </li>
        );
      })}
    </ol>
  );
}

interface TreeItem { label: string; note: string | null; children: TreeItem[] }

/** Paths ("a/b/c") merge into folders; objects nest as given. */
export function treeItems(items: readonly Value[]): TreeItem[] {
  const root: TreeItem[] = [];
  const at = (level: TreeItem[], label: string): TreeItem => {
    let found = level.find((n) => n.label === label);
    if (!found) level.push((found = { label, note: null, children: [] }));
    return found;
  };
  for (const item of items) {
    if (typeof item === "string") {
      let level = root;
      for (const part of item.split("/").filter(Boolean)) level = at(level, part).children;
    } else if (isObject(item) && !isNode(item)) {
      const f = item as Fields;
      const node = at(root, text(f.label));
      node.note = optionalText(f.note);
      node.children.push(...treeItems(list(f.children as Value)));
    }
  }
  return root;
}

function TreeNodes({ items }: { items: TreeItem[] }) {
  return (
    <ul class="g-tree">
      {items.map((n, i) => (
        <li key={i}>
          <span class="g-inline" style={{ gap: "6px" }}>
            <Icon name={n.children.length > 0 ? "folder" : "file"} size={14} class="g-dim" />
            <span class="g-mono g-small">{n.label}</span>
            {n.note ? <span class="g-pill">{n.note}</span> : null}
          </span>
          {n.children.length > 0 ? <TreeNodes items={n.children} /> : null}
        </li>
      ))}
    </ul>
  );
}

export function Tree({ props }: { props: Props }) {
  return <TreeNodes items={treeItems(list(props.items))} />;
}

export function Sparkline({ props }: { props: Props }) {
  const values = list(props.values).map(finiteNumber).filter((v): v is number => v !== null);
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - lo) / span) * 24}`).join(" ");
  const t = tone(props.tone);
  return (
    <svg class="g-spark" viewBox="0 0 100 30" preserveAspectRatio="none" role="img" aria-label={values.join(", ")}>
      <polyline points={points} fill="none" stroke={t === "neutral" ? "var(--g-accent)" : toneVar[t]} stroke-width={2} vector-effect="non-scaling-stroke" stroke-linejoin="round" />
    </svg>
  );
}

export function Gauge({ props }: { props: Props }) {
  const value = finiteNumber(props.value) ?? 0;
  const min = finiteNumber(props.min) ?? 0;
  const max = finiteNumber(props.max) ?? 100;
  const ratio = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const t = tone(props.tone);
  const arc = (r: number) => { const a = Math.PI * (1 - r); return `${50 + 40 * Math.cos(a)},${50 - 40 * Math.sin(a)}`; };
  return (
    <div class="g-gauge">
      <svg viewBox="0 0 100 58" role="img" aria-label={`${optionalText(props.label) ?? ""} ${value}`}>
        <path d={`M10,50 A40,40 0 0 1 90,50`} fill="none" stroke="var(--g-elev2)" stroke-width={9} stroke-linecap="round" />
        {ratio > 0 ? <path d={`M10,50 A40,40 0 0 1 ${arc(ratio)}`} fill="none" stroke={t === "neutral" ? "var(--g-accent)" : toneVar[t]} stroke-width={9} stroke-linecap="round" /> : null}
        <text x="50" y="48" text-anchor="middle" class="g-gaugev">{formatNumber(value)}</text>
      </svg>
      {optionalText(props.label) ? <div class="g-small g-dim">{text(props.label)}</div> : null}
    </div>
  );
}

const PALETTE = ["var(--g-accent)", "#8b5cf6", "#14b8a6", "#f59e0b", "#ec4899", "#64748b", "#22c55e", "#ef4444"];
export const seriesColor = (i: number) => PALETTE[i % PALETTE.length] ?? "var(--g-accent)";

export function SegmentedBar({ props }: { props: Props }) {
  const parts = list(props.parts).map((p) => fields(p, "label")).map((f) => ({ label: text(f.label), value: Math.max(0, finiteNumber(f.value) ?? 0), tone: f.tone === undefined ? null : tone(f.tone) }));
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const unit = optionalText(props.unit);
  const color = (p: (typeof parts)[number], i: number) => (p.tone === null ? seriesColor(i) : toneVar[p.tone]);
  return (
    <div class="g-field">
      <div class="g-segbar">{parts.map((p, i) => <div key={i} title={p.label} style={{ flexGrow: p.value, background: color(p, i) }} />)}</div>
      <div class="g-legend">
        {parts.map((p, i) => (
          <span key={i}><i style={{ background: color(p, i) }} />{p.label} <span class="g-dim">{formatNumber(p.value)}{unit ? " " + unit : ""} · {Math.round((p.value / total) * 100)}%</span></span>
        ))}
      </div>
    </div>
  );
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => { const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s); return m ? new Date(Date.UTC(+m[1]!, +m[2]! - 1, m[3] ? +m[3] : 1)) : null; };

export function Calendar({ props }: { props: Props }) {
  const events = list(props.events).map((e) => fields(e)).map((f) => ({ date: text(f.date), title: text(f.title), tone: tone(f.tone) })).filter((e) => utc(e.date) !== null);
  const first = utc(optionalText(props.month) ?? events[0]?.date ?? iso(new Date())) ?? new Date();
  const [offset, setOffset] = useState(0);
  const month = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + offset, 1));
  const start = new Date(month);
  start.setUTCDate(1 - ((month.getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getTime() + i * 864e5));
  const weeks = days[35]!.getUTCMonth() === month.getUTCMonth() ? 6 : 5;
  return (
    <div class="g-cal">
      <div class="g-inline" style={{ justifyContent: "space-between" }}>
        <button type="button" class="g-iconbtn" aria-label="Previous month" onClick={() => setOffset(offset - 1)}><Icon name="chevron-left" size={14} /></button>
        <strong>{month.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</strong>
        <button type="button" class="g-iconbtn" aria-label="Next month" onClick={() => setOffset(offset + 1)}><Icon name="chevron-right" size={14} /></button>
      </div>
      <div class="g-calgrid">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} class="g-small g-dim g-calhead">{d}</div>)}
        {days.slice(0, weeks * 7).map((d) => {
          const key = iso(d);
          const here = events.filter((e) => e.date.slice(0, 10) === key);
          return (
            <div key={key} class={cn("g-calday", d.getUTCMonth() !== month.getUTCMonth() && "out")}>
              <span class="g-small g-dim">{d.getUTCDate()}</span>
              {here.slice(0, 3).map((e, i) => <span key={i} class="g-calev" style={{ borderColor: toneVar[e.tone === "neutral" ? "info" : e.tone] }} title={e.title}>{e.title}</span>)}
              {here.length > 3 ? <span class="g-small g-dim">+{here.length - 3} more</span> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CalendarHeatmap({ props }: { props: Props }) {
  const counts = new Map<string, number>();
  const days = props.days;
  if (Array.isArray(days)) for (const d of days) { const f = fields(d, "date"); const v = finiteNumber(f.value); if (utc(text(f.date))) counts.set(text(f.date).slice(0, 10), v ?? 1); }
  else if (isObject(days)) for (const [k, v] of Object.entries(days)) if (utc(k)) counts.set(k.slice(0, 10), finiteNumber(v) ?? 0);
  const keys = [...counts.keys()].sort();
  if (keys.length === 0) return <p class="g-dim g-small">No days</p>;
  const first = utc(keys[0]!)!;
  const last = utc(keys[keys.length - 1]!)!;
  const start = new Date(first.getTime() - ((first.getUTCDay() + 6) % 7) * 864e5);
  const weeks = Math.ceil((last.getTime() - start.getTime()) / 864e5 / 7 + 1e-9) || 1;
  const max = Math.max(...counts.values(), 1);
  const t = tone(props.tone);
  const color = t === "neutral" ? "var(--g-accent)" : toneVar[t];
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return (
    <div class="g-field">
      <svg viewBox={`0 0 ${weeks * 13} ${7 * 13}`} class="g-heat" role="img" aria-label={optionalText(props.label) ?? "Activity"}>
        {Array.from({ length: weeks * 7 }, (_, i) => {
          const d = new Date(start.getTime() + i * 864e5);
          if (d > last) return null;
          const v = counts.get(iso(d)) ?? 0;
          return <rect key={i} x={Math.floor(i / 7) * 13} y={(i % 7) * 13} width={11} height={11} rx={2} fill={v > 0 ? color : "var(--g-elev2)"} fill-opacity={v > 0 ? 0.25 + 0.75 * (v / max) : 1}><title>{iso(d)}: {formatNumber(v)}</title></rect>;
        })}
      </svg>
      <span class="g-small g-dim">{optionalText(props.label) ? text(props.label) + ": " : ""}{formatNumber(total)} over {counts.size} days</span>
    </div>
  );
}

register({ Table, Progress, Steps, Timeline, Tree, Sparkline, Gauge, SegmentedBar, Calendar, CalendarHeatmap });
