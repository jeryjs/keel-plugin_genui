// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// Calendar views are rare in replies, so they ship as a lazy chunk.
import { useState } from "preact/hooks";
import { Icon } from "../icons";
import { fields, toneVar } from "./data";
import { cn, finiteNumber, formatNumber, isObject, list, optionalText, text, tone, type Props } from "../values";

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

/** Ships with this lazy chunk (not the eager theme). */
export const CSS = `
.g-cal{display:flex;flex-direction:column;gap:8px}.g-calgrid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}
.g-calhead{text-align:center}.g-calday{min-height:56px;border-radius:4px;background:var(--g-elev);padding:3px 4px;display:flex;flex-direction:column;gap:2px;min-width:0}
.g-calday.out{opacity:.45}.g-calev{font-size:11px;line-height:14px;border-left:2px solid;padding-left:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.g-heat{width:100%;max-height:120px}
`;
