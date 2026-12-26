// The Plugin page's Usage tab (spec 11), a lazy chunk of its own: how often finished
// replies carry a card, which components, how clean they compile, and the replies
// that probably should have had one. Data: op "usage" over the bridge.
import { useEffect, useState } from "preact/hooks";
import type { UsageSummary } from "./usage";

interface Requester {
  request(body: { op: "usage"; clear?: boolean }): Promise<unknown>;
}

export const USAGE_CSS = `
.use{flex:1;overflow:auto;padding:12px 16px}
.use h3{margin:16px 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--text-dim,#57606a)}
.kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.kpi{border:1px solid var(--border,#d0d7de);border-radius:10px;padding:8px 10px}
.kpi b{display:block;font-size:22px;font-weight:650}.kpi span{font-size:12px;color:var(--text-dim,#57606a)}
.bars{display:grid;grid-template-columns:max-content 1fr max-content;gap:4px 8px;align-items:center;font-size:13px}
.bar-f{height:8px;border-radius:4px;background:var(--accent,#3b82f6)}
.fl{list-style:none;margin:0;padding:0}.fl li{border-bottom:1px solid var(--border,#d0d7de);padding:6px 0;font-size:13px}
.fl .m{font-size:11px;color:var(--text-dim,#57606a)}
.tag{display:inline-block;border-radius:99px;padding:0 7px;font-size:11px;background:var(--accent-soft,rgba(59,130,246,.14));margin-right:6px}
.uhead{display:flex;gap:8px;align-items:center}.uhead span{margin-right:auto;font-size:12px;color:var(--text-dim,#57606a)}
`;

export const pct = (n: number, d: number) => (d === 0 ? "—" : Math.round((n / d) * 100) + "%");

export function UsageTab({ client }: { client: Requester }) {
  const [data, setData] = useState<UsageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = (clear = false) => client.request({ op: "usage", ...(clear ? { clear: true } : {}) }).then((d) => (setData(d as UsageSummary), setError(null)), (e: unknown) => setError(String(e)));
  useEffect(() => void load(), [client]);
  if (error !== null) return <p class="empty" role="alert">Couldn't load usage: {error}</p>;
  if (data === null) return <p class="empty" role="status">Loading usage…</p>;
  const max = data.topComponents[0]?.[1] ?? 1;
  return (
    <div class="use" aria-label="Usage">
      <div class="uhead">
        <span>
          {data.enabled ? "" : "Usage stats are off (Settings → Plugins → Generative UI). "}
          {data.replies} replies{data.since !== null ? ` since ${new Date(data.since).toLocaleString()}` : ""} · {Object.entries(data.engines).map(([k, v]) => `${k} ${v}`).join(", ") || "no engines yet"}
        </span>
        <button onClick={() => void load()}>Refresh</button>
        <button onClick={() => confirm("Clear all usage stats?") && void load(true)}>Clear</button>
      </div>
      <h3>Cards</h3>
      <div class="kpis">
        <div class="kpi"><b>{pct(data.withCard, data.replies)}</b><span>card rate, all ({data.withCard}/{data.replies})</span></div>
        <div class="kpi"><b>{pct(data.week.withCard, data.week.replies)}</b><span>card rate, last 7 days ({data.week.withCard}/{data.week.replies})</span></div>
        <div class="kpi"><b>{pct(data.clean, data.blocks)}</b><span>clean compiles ({data.clean}/{data.blocks} blocks)</span></div>
        <div class="kpi"><b>{data.fixes}</b><span>auto-fixes</span></div>
        <div class="kpi"><b>{data.repairs}</b><span>repairs asked</span></div>
      </div>
      <h3>Top components</h3>
      {data.topComponents.length === 0 ? <p class="empty">No cards yet.</p> : (
        <div class="bars">
          {data.topComponents.map(([name, n]) => [<span key={name}>{name}</span>, <div key={name + "b"} class="bar-f" style={`width:${Math.max(4, (n / max) * 100)}%`} />, <span key={name + "n"}>{n}</span>])}
        </div>
      )}
      <h3>Probably should have had a card ({data.flagged.length})</h3>
      {data.flagged.length === 0 ? <p class="empty">None flagged.</p> : (
        <ul class="fl">
          {data.flagged.map((f) => (
            <li key={f.t + f.preview}>
              <span class="tag">{f.flag}</span>{f.preview}
              <div class="m">{new Date(f.t).toLocaleString()} · {f.engine} · {f.chars} chars</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}