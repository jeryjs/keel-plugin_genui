// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// All Chart types as plain SVG (no chart library): bar line area pie scatter
// radar funnel heatmap histogram box. Series: numbers, or {name: numbers |
// {values, tone}}.
import type { Value } from "@genui/lang";
import { seriesColor, display, finiteNumber, formatNumber, isNode, isObject, list, optionalText, text, tone, type Props } from "../values";

interface Series { name: string; values: (number | null)[]; color: string }
const TONE: Record<string, string> = { good: "var(--g-good)", warn: "var(--g-warn)", bad: "var(--g-bad)", info: "var(--g-accent)" };
const nums = (v: Value | undefined) => list(v).map(finiteNumber);

export function readSeries(value: Value | undefined): Series[] {
  if (Array.isArray(value)) return [{ name: "", values: nums(value), color: seriesColor(0) }];
  if (!isObject(value) || isNode(value)) return [];
  return Object.entries(value as Record<string, Value>).map(([name, v], i) => {
    if (isObject(v) && !isNode(v)) {
      const o = v as Record<string, Value>;
      const t = tone(o.tone);
      return { name, values: nums(o.values), color: TONE[t] ?? seriesColor(i) };
    }
    return { name, values: nums(v), color: seriesColor(i) };
  });
}

const W = 320, Hh = 180, L = 36, B = 22, T = 8, R = 8;
const fmt = (n: number) => (Math.abs(n) >= 1e4 ? formatNumber(Math.round(n / 1e3)) + "k" : formatNumber(n));

function ticks(lo: number, hi: number): number[] {
  const span = hi - lo || 1;
  const step = Math.pow(10, Math.floor(Math.log10(span / 4)));
  const nice = [1, 2, 5, 10].map((m) => m * step).find((s) => span / s <= 5) ?? step * 10;
  const out: number[] = [];
  for (let v = Math.floor(lo / nice) * nice; v <= hi + 1e-9; v += nice) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

function Axes({ lo, hi, y }: { lo: number; hi: number; y: (v: number) => number }) {
  return <g class="g-axis">{ticks(lo, hi).map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 4} y={y(t) + 3} text-anchor="end">{fmt(t)}</text></g>)}</g>;
}

function quantile(sorted: number[], q: number): number {
  const p = (sorted.length - 1) * q, f = Math.floor(p);
  return (sorted[f] ?? 0) + ((sorted[f + 1] ?? sorted[f] ?? 0) - (sorted[f] ?? 0)) * (p - f);
}

function Cartesian({ type, labels, series, stacked }: { type: string; labels: string[]; series: Series[]; stacked: boolean }) {
  const n = Math.max(labels.length, ...series.map((s) => s.values.length));
  const totals = Array.from({ length: n }, (_, i) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
  const all = stacked ? totals : series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const lo = Math.min(0, ...all), hi = Math.max(1, ...all);
  const y = (v: number) => T + (Hh - T - B) * (1 - (v - lo) / (hi - lo || 1));
  const band = (W - L - R) / Math.max(1, n);
  const x = (i: number) => L + band * (i + 0.5);
  const base = new Array<number>(n).fill(0);
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} class="g-chart" role="img">
      <Axes lo={lo} hi={hi} y={y} />
      {series.map((s, si) => {
        if (type === "bar") {
          const bw = stacked ? band * 0.6 : (band * 0.7) / series.length;
          return <g key={si}>{s.values.map((v, i) => {
            if (v === null) return null;
            const b0 = stacked ? base[i]! : 0, b1 = b0 + v;
            if (stacked) base[i] = b1;
            const bx = stacked ? x(i) - bw / 2 : x(i) - band * 0.35 + bw * si;
            return <rect key={i} x={bx} y={y(Math.max(b0, b1))} width={bw} height={Math.abs(y(b0) - y(b1))} rx={2} fill={s.color}><title>{labels[i] ?? i}: {formatNumber(v)}</title></rect>;
          })}</g>;
        }
        const pts = s.values.map((v, i) => (v === null ? null : [x(i), y(v)] as const)).filter((p): p is readonly [number, number] => p !== null);
        const d = pts.map((p, i) => (i ? "L" : "M") + p[0] + "," + p[1]).join("");
        return <g key={si}>
          {type === "area" && pts.length > 1 ? <path d={d + `L${pts[pts.length - 1]![0]},${y(lo)}L${pts[0]![0]},${y(lo)}Z`} fill={s.color} fill-opacity={0.15} /> : null}
          <path d={d} fill="none" stroke={s.color} stroke-width={2} stroke-linejoin="round" />
          {pts.length <= 24 ? pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={2.5} fill={s.color} />) : null}
        </g>;
      })}
      <XLabels labels={labels} x={x} />
    </svg>
  );
}

function XLabels({ labels, x }: { labels: string[]; x: (i: number) => number }) {
  const every = Math.ceil(labels.length / 8);
  return <g class="g-axis">{labels.map((l, i) => (i % every ? null : <text key={i} x={x(i)} y={Hh - 6} text-anchor="middle">{l.length > 10 ? l.slice(0, 9) + "…" : l}</text>))}</g>;
}

function Scatter({ xs, series }: { xs: number[]; series: Series[] }) {
  const ys = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const xlo = Math.min(...xs), xhi = Math.max(...xs), lo = Math.min(0, ...ys), hi = Math.max(1, ...ys);
  const x = (v: number) => L + (W - L - R) * ((v - xlo) / (xhi - xlo || 1));
  const y = (v: number) => T + (Hh - T - B) * (1 - (v - lo) / (hi - lo || 1));
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} class="g-chart" role="img">
      <Axes lo={lo} hi={hi} y={y} />
      {series.map((s, si) => <g key={si}>{s.values.map((v, i) => (v === null || xs[i] === undefined ? null : <circle key={i} cx={x(xs[i]!)} cy={y(v)} r={3.5} fill={s.color} fill-opacity={0.8}><title>{xs[i]}, {v}</title></circle>))}</g>)}
      <g class="g-axis">{ticks(xlo, xhi).map((t) => <text key={t} x={x(t)} y={Hh - 6} text-anchor="middle">{fmt(t)}</text>)}</g>
    </svg>
  );
}

function Pie({ labels, values }: { labels: string[]; values: number[] }) {
  const total = values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  let a = -Math.PI / 2;
  return (
    <svg viewBox="0 0 120 120" class="g-chart g-pie" role="img">
      {values.map((v, i) => {
        const sweep = (Math.max(0, v) / total) * Math.PI * 2;
        const a0 = a; a += sweep;
        const p = (t: number, r: number) => `${60 + r * Math.cos(t)},${60 + r * Math.sin(t)}`;
        const d = sweep >= Math.PI * 2 - 1e-6 ? "M60,6A54,54 0 1 1 59.99,6ZM60,30A30,30 0 1 0 60.01,30Z" : `M${p(a0, 54)}A54,54 0 ${sweep > Math.PI ? 1 : 0} 1 ${p(a, 54)}L${p(a, 30)}A30,30 0 ${sweep > Math.PI ? 1 : 0} 0 ${p(a0, 30)}Z`;
        return <path key={i} d={d} fill={seriesColor(i)}><title>{labels[i] ?? i}: {formatNumber(v)}</title></path>;
      })}
    </svg>
  );
}

function Radar({ labels, series }: { labels: string[]; series: Series[] }) {
  const n = labels.length || 3;
  const hi = Math.max(1, ...series.flatMap((s) => s.values.filter((v): v is number => v !== null)));
  const pt = (i: number, r: number) => { const t = -Math.PI / 2 + (i / n) * Math.PI * 2; return [100 + r * Math.cos(t), 85 + r * Math.sin(t)] as const; };
  return (
    <svg viewBox="0 0 200 170" class="g-chart" role="img">
      <g class="g-axis">{[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={Array.from({ length: n }, (_, i) => pt(i, 65 * k).join(",")).join(" ")} fill="none" />)}
        {labels.map((l, i) => { const [x, y] = pt(i, 76); return <text key={i} x={x} y={y + 3} text-anchor="middle">{l}</text>; })}</g>
      {series.map((s, si) => <polygon key={si} points={Array.from({ length: n }, (_, i) => pt(i, 65 * ((s.values[i] ?? 0) / hi)).join(",")).join(" ")} fill={s.color} fill-opacity={0.18} stroke={s.color} stroke-width={1.5} />)}
    </svg>
  );
}

function Funnel({ labels, values }: { labels: string[]; values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <div class="g-col" style={{ gap: "4px" }}>
      {values.map((v, i) => (
        <div key={i} class="g-funnel">
          <div style={{ width: Math.max(2, (v / max) * 100) + "%", background: seriesColor(0), opacity: 1 - i * 0.12 }} />
          <span>{labels[i] ?? ""} <strong>{formatNumber(v)}</strong>{i > 0 && values[i - 1] ? <span class="g-dim"> · {Math.round((v / values[i - 1]!) * 100)}%</span> : null}</span>
        </div>
      ))}
    </div>
  );
}

function Heatmap({ labels, series }: { labels: string[]; series: Series[] }) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const lo = Math.min(...all, 0), hi = Math.max(...all, 1);
  return (
    <div class="g-heatmap" style={{ gridTemplateColumns: `auto repeat(${labels.length},minmax(0,1fr))` }}>
      <span />{labels.map((l, i) => <span key={i} class="g-small g-dim">{l}</span>)}
      {series.map((s) => [<span key={s.name} class="g-small g-dim">{s.name}</span>, ...labels.map((_, i) => {
        const v = s.values[i];
        return <span key={s.name + i} class="g-hcell" title={`${s.name} ${labels[i]}: ${v ?? "—"}`} style={{ background: v === null || v === undefined ? "var(--g-elev)" : `color-mix(in srgb,var(--g-accent) ${Math.round(12 + 88 * ((v - lo) / (hi - lo || 1)))}%,transparent)` }} />;
      })])}
    </div>
  );
}

/** Histogram: bins from labels (edges) or ~sqrt(n) equal bins; series overlaid. */
function histogram(labels: number[], series: Series[]): { labels: string[]; series: Series[] } {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const lo = Math.min(...all), hi = Math.max(...all);
  const edges = labels.length > 1 ? labels : (() => { const k = Math.max(4, Math.min(20, Math.ceil(Math.sqrt(all.length)))); return Array.from({ length: k + 1 }, (_, i) => lo + ((hi - lo) * i) / k); })();
  const bin = (v: number) => { for (let i = 0; i < edges.length - 1; i++) if (v < edges[i + 1]! || i === edges.length - 2) return v >= edges[i]! ? i : -1; return -1; };
  return {
    labels: edges.slice(0, -1).map((e) => fmt(Math.round(e * 10) / 10)),
    series: series.map((s) => { const c = new Array<number | null>(edges.length - 1).fill(0); for (const v of s.values) if (v !== null) { const b = bin(v); if (b >= 0) c[b] = (c[b] ?? 0) + 1; } return { ...s, values: c }; }),
  };
}

function Box({ series }: { series: Series[] }) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const lo = Math.min(...all), hi = Math.max(...all);
  const rowH = 26;
  const H2 = series.length * rowH + 20;
  const x = (v: number) => 130 + (W + 80 - 130 - R) * ((v - lo) / (hi - lo || 1));
  return (
    <svg viewBox={`0 0 ${W + 80} ${H2}`} class="g-chart" role="img">
      {series.map((s, i) => {
        const v = s.values.filter((n): n is number => n !== null).sort((a, b) => a - b);
        if (!v.length) return null;
        const [q1, md, q3] = [quantile(v, 0.25), quantile(v, 0.5), quantile(v, 0.75)];
        const cy = i * rowH + 13;
        return <g key={i}><text class="g-axis-t" x={0} y={cy + 4}>{s.name.length > 22 ? s.name.slice(0, 21) + "…" : s.name}</text>
          <line x1={x(v[0]!)} x2={x(v[v.length - 1]!)} y1={cy} y2={cy} stroke="var(--g-faint)" />
          <rect x={x(q1)} y={cy - 8} width={Math.max(1, x(q3) - x(q1))} height={16} rx={2} fill={s.color} fill-opacity={0.25} stroke={s.color} />
          <line x1={x(md)} x2={x(md)} y1={cy - 8} y2={cy + 8} stroke={s.color} stroke-width={2} /><title>{`min ${v[0]} · q1 ${q1} · median ${md} · q3 ${q3} · max ${v[v.length - 1]}`}</title></g>;
      })}
      <g class="g-axis">{ticks(lo, hi).map((t) => <text key={t} x={x(t)} y={H2 - 4} text-anchor="middle">{fmt(t)}</text>)}</g>
    </svg>
  );
}

export function Chart({ props }: { props: Props }) {
  const type = text(props.type) || "bar";
  const raw = list(props.labels);
  const labels = raw.map(display);
  const series = readSeries(props.series);
  const unit = optionalText(props.unit);
  const source = optionalText(props.source);
  const first = series[0]?.values.map((v) => v ?? 0) ?? [];
  let body;
  if (series.length === 0) body = <p class="g-dim g-small">No data</p>;
  else if (type === "pie") body = <Pie labels={labels} values={first} />;
  else if (type === "funnel") body = <Funnel labels={labels} values={first} />;
  else if (type === "radar") body = <Radar labels={labels} series={series} />;
  else if (type === "heatmap") body = <Heatmap labels={labels} series={series} />;
  else if (type === "box") body = <Box series={series} />;
  else if (type === "scatter") body = <Scatter xs={raw.map((v) => finiteNumber(v) ?? 0)} series={series} />;
  else if (type === "histogram") { const h = histogram(raw.map((v) => finiteNumber(v)).filter((v): v is number => v !== null), series); body = <Cartesian type="bar" labels={h.labels} series={h.series} stacked={false} />; }
  else body = <Cartesian type={type} labels={labels} series={series} stacked={props.stacked === true} />;
  const legend = type === "pie" ? labels.map((l, i) => ({ name: l, color: seriesColor(i) })) : series.length > 1 && type !== "heatmap" && type !== "box" ? series : [];
  return (
    <div class="g-field">
      {body}
      {legend.length > 0 || unit ? <div class="g-legend">{legend.map((s, i) => <span key={i}><i style={{ background: s.color }} />{s.name}</span>)}{unit ? <span class="g-dim">Unit: {unit}</span> : null}</div> : null}
      {source ? <span class="g-small g-dim">Source: {source}</span> : null}
    </div>
  );
}


/** Ships with this lazy chunk (not the eager theme). */
export const CSS = `
.g-chart{width:100%;max-height:260px;display:block;overflow:visible}.g-pie{max-width:200px;align-self:center}
.g-axis line,.g-axis polygon{stroke:var(--g-border-soft);stroke-width:1}.g-axis text,.g-axis-t{font-size:9px;fill:var(--g-dim)}
.g-funnel{display:flex;flex-direction:column;gap:2px;font-size:12px}.g-funnel>div{height:14px;border-radius:3px}
.g-heatmap{display:grid;gap:2px;align-items:center;font-size:11px}.g-hcell{display:block;height:18px;border-radius:3px}
`;
