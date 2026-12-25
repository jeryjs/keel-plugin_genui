// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/Pipeline.tsx,
// Benchmark.tsx, Waterfall.tsx and Treemap.tsx as Preact with the dev kit (tables and
// CSS bars instead of BB's chart kit and motion).
import { useMemo, useState } from "preact/hooks";
import { ErrorLine } from "../../render";
import { optionalText, seriesColor, type Props } from "../../values";
import { formatElapsed, investigateMessage, jobCountsText, readPipeline, rerunMessage, type PipelineJob, type PipelineStatus } from "../../parsers/pipeline";
import { bestValues, formatConditions, formatRatio, readBenchmark, runStatusWord, type AllRunsReport, type CompareReport, type RunsReport } from "../../parsers/benchmark";
import { ancestry, readWaterfall } from "../../parsers/waterfall";
import { findNode, layoutTreemap, readTreemap, trail } from "../../parsers/treemap";
import { formatAmount, formatDelta, formatMs, formatPercent, formatShare } from "../../parsers/perf-units";
import { Bar, Dot, Fold, Head, More, Pill, plural, QueueButton, Style, UrlLink, type DevTone } from "./kit";

const P_TONE: Readonly<Record<PipelineStatus, DevTone>> = { failure: "bad", in_progress: "info", queued: "neutral", cancelled: "warn", success: "good", neutral: "neutral", skipped: "neutral" };
const P_WORD: Readonly<Record<PipelineStatus, string>> = { failure: "failed", in_progress: "running", queued: "queued", cancelled: "cancelled", success: "passed", neutral: "neutral", skipped: "skipped" };

export function Pipeline({ props }: { props: Props }) {
  const read = useMemo(() => readPipeline(props.run), [props.run]);
  const [open, setOpen] = useState<Readonly<Record<string, boolean>>>({});
  if (!read.ok) return <ErrorLine message={read.error} />;
  const run = read.run;
  const investigate = investigateMessage(run);
  const rerun = rerunMessage(run);
  const sub = [run.title, run.branch, run.sha?.slice(0, 7), run.event, run.ms === null ? null : formatElapsed(run.ms), jobCountsText(run.counts)].filter(Boolean).join(" · ");
  const bar = (job: PipelineJob) => run.span === null || job.offset === null || job.ms === null ? null
    : <div class="d-track" style={{ width: "120px", flex: "none" }} aria-hidden><div class={"t-" + P_TONE[job.status]} style={{ left: (job.offset / run.span) * 100 + "%", width: (job.ms / run.span) * 100 + "%" }} /></div>;
  return (
    <div class="d-col">
      <Style />
      <Head title={run.url ? <UrlLink url={run.url}>{run.name ?? "Pipeline"}</UrlLink> : run.name ?? (run.source === "checks" ? "Checks" : "Pipeline")} sub={sub}
        actions={<><Pill tone={P_TONE[run.status]}>{run.detail ?? P_WORD[run.status]}</Pill>{investigate ? <QueueButton label="Investigate" text={investigate} /> : null}{rerun ? <QueueButton label="Re-run" text={rerun} /> : null}</>} />
      {run.stages.map((stage, si) => (
        <section key={si} class="d-col" style={{ gap: "2px" }}>
          {stage.name ? <div class="d-row"><Dot tone={P_TONE[stage.status]} /><strong class="d-grow">{stage.url ? <UrlLink url={stage.url}>{stage.name}</UrlLink> : stage.name}</strong><span class="d-num">{P_WORD[stage.status]}{stage.ms === null ? "" : " · " + formatElapsed(stage.ms)}</span></div> : null}
          <div class={stage.name ? "d-indent" : undefined}>
            {stage.jobs.map((job, ji) => {
              const key = si + "/" + ji;
              const head = <><Dot tone={P_TONE[job.status]} /><span class="d-grow">{job.name}{job.detail ? <span class="d-sub"> · {job.detail}</span> : null}</span>{bar(job)}<span class="d-num">{job.ms === null ? P_WORD[job.status] : formatElapsed(job.ms)}</span></>;
              const body = <>{job.message ? <div class="d-sub c-bad">{job.message}</div> : null}{job.url ? <UrlLink url={job.url}><span class="g-small">Open job</span></UrlLink> : null}</>;
              if (job.steps.length === 0) return <div key={key} class="d-col" style={{ gap: "2px", padding: "4px 0" }}><div class="d-row">{head}</div>{body}</div>;
              const isOpen = open[key] ?? job.status === "failure";
              return (
                <Fold key={key} open={isOpen} onToggle={() => setOpen((p) => ({ ...p, [key]: !isOpen }))} summary={head}>
                  <ul class="d-rows">{job.steps.map((s, k) => (
                    <li key={k} class="d-col" style={{ gap: "0" }}>
                      <div class="d-row"><Dot tone={P_TONE[s.status]} /><span class={k === job.failedStep ? "d-grow c-bad" : "d-grow"}>{s.name}</span><span class="d-num">{s.ms === null ? P_WORD[s.status] : formatElapsed(s.ms)}</span></div>
                      {s.message ? <div class="d-sub d-indent">{s.message}</div> : null}
                    </li>
                  ))}</ul>
                  {body}
                </Fold>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export function Benchmark({ props }: { props: Props }) {
  const read = useMemo(() => readBenchmark(props.results, optionalText(props.unit)), [props.results, props.unit]);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const r = read.report;
  return <div class="d-col"><Style />{r.kind === "compare" ? <CompareView report={r} /> : r.kind === "runs" ? <RunsView report={r} /> : <AllRunsView report={r} />}</div>;
}

const conditions = (c: Readonly<Record<string, string>>) => (Object.keys(c).length === 0 ? null : <div class="d-sub">{formatConditions(c)}</div>);

function CompareView({ report: r }: { report: CompareReport }) {
  const overall = r.geomean === null ? null : r.geomean <= 1 ? formatPercent((1 - r.geomean) * 100) + " " + r.words.better + " overall" : formatPercent((r.geomean - 1) * 100) + " " + r.words.worse + " overall";
  const sub = [r.counts.better > 0 ? r.counts.better + " " + r.words.better : null, r.counts.worse > 0 ? r.counts.worse + " " + r.words.worse : null, r.counts.same > 0 ? r.counts.same + " unchanged" : null, r.incomparable > 0 ? r.incomparable + " not comparable" : null].filter(Boolean).join(" · ");
  return (
    <>
      <Head title="Benchmark" sub={sub} actions={overall ? <Pill tone={(r.geomean ?? 1) <= 1 ? "good" : "bad"}>{overall}</Pill> : null} />
      {conditions(r.shared)}
      <div class="d-tablewrap"><table class="d-table">
        <thead><tr><th>Measure</th><th class="r">Before</th><th class="r">After</th><th class="r">Change</th><th /></tr></thead>
        <tbody>{r.rows.map((c, i) => (
          <tr key={i}>
            <td>{c.name}{c.note ? <div class="d-sub">{c.note}</div> : null}</td>
            <td class="r">{formatAmount(c.before, c.unit)}</td>
            <td class="r">{formatAmount(c.after, c.unit)}</td>
            <td class="r">{formatDelta(c.delta, c.unit)}{c.percent === null ? "" : " (" + (c.percent > 0 ? "+" : "") + formatPercent(c.percent) + ")"}</td>
            <td>{!c.comparable ? <Pill tone="warn">not comparable</Pill> : c.verdict === "same" ? <Pill>same</Pill> : <Pill tone={c.verdict === "better" ? "good" : "bad"}>{c.verdict === "better" ? r.words.better : r.words.worse}</Pill>}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

function RunsView({ report: r }: { report: RunsReport }) {
  return (
    <>
      <Head title="Benchmark" sub={r.tool + " · " + plural(r.groups.reduce((n, g) => n + g.runs.length, 0), "run")} />
      {r.groups.map((g, gi) => {
        const max = Math.max(...g.runs.map((run) => run.mean), 0) || 1;
        return (
          <section key={gi} class="d-col" style={{ gap: "4px" }}>
            {g.name || g.source ? <div class="d-sub">{g.name}{g.source ? " · " + g.source : ""}</div> : null}
            <div class="d-tablewrap"><table class="d-table"><tbody>{g.runs.map((run, i) => (
              <tr key={i}>
                <td>{run.name}{run.failed ? <> <Pill tone="bad">exit ≠ 0</Pill></> : null}</td>
                <td class="r">{formatAmount(run.mean, r.unit)}{run.stddev === null ? "" : " ± " + formatAmount(run.stddev, r.unit)}</td>
                <td><Bar share={run.mean / max} tone={i === 0 ? "good" : undefined} /></td>
                <td class="r">{i === 0 ? "fastest" : formatRatio(run.ratio, run.ratioStddev) + "×"}</td>
              </tr>
            ))}</tbody></table></div>
          </section>
        );
      })}
    </>
  );
}

function AllRunsView({ report: r }: { report: AllRunsReport }) {
  const best = bestValues(r.runs, r.metrics);
  return (
    <>
      <Head title="Benchmark runs" sub={plural(r.runs.length, "run") + (r.varying.length > 0 ? " · varies by " + r.varying.join(", ") : "")} />
      {conditions(r.shared)}
      <div class="d-tablewrap"><table class="d-table">
        <thead><tr><th>Run</th><th>Status</th>{r.metrics.map((m) => <th key={m.key} class="r">{m.label}</th>)}</tr></thead>
        <tbody>{r.runs.map((run, i) => (
          <tr key={i}>
            <td>{run.name}{run.note ? <div class="d-sub">{run.note}</div> : null}</td>
            <td>{run.status === "ok" ? <span class="d-q">ok</span> : <Pill tone="bad">{runStatusWord(run)}</Pill>}</td>
            {r.metrics.map((m) => {
              const v = run.values[m.key];
              return <td key={m.key} class="r" style={{ fontWeight: v !== undefined && run.status === "ok" && best[m.key] === v ? 600 : undefined }}>{v === undefined ? "–" : formatAmount(v, m.unit)}</td>;
            })}
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

const SPAN_PAGE = 200;

export function Waterfall({ props }: { props: Props }) {
  const read = useMemo(() => readWaterfall(props.spans, optionalText(props.unit)), [props.spans, props.unit]);
  const [picked, setPicked] = useState<number | null>(null);
  const [shown, setShown] = useState(SPAN_PAGE);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const w = read.waterfall;
  const total = w.total || 1;
  const critical = new Set(w.critical);
  const sel = picked === null ? null : w.spans.find((s) => s.index === picked) ?? null;
  return (
    <div class="d-col">
      <Style />
      <Head title="Waterfall" sub={[formatMs(w.total) + " total", plural(w.spans.length, "span"), w.critical.length > 0 ? "critical path " + formatMs(w.criticalMs) : null, ...w.markers.map((m) => m.label + " " + formatMs(m.at))].filter(Boolean).join(" · ")} />
      <div class="d-tablewrap"><table class="d-table">
        <tbody>{w.spans.slice(0, shown).map((s) => {
          const tone: DevTone | undefined = s.failed ? "bad" : s.tone !== null ? s.tone : s.track ? "neutral" : critical.has(s.index) ? undefined : "info";
          return (
            <tr key={s.index} aria-selected={picked === s.index} style={{ cursor: "pointer", background: picked === s.index ? "var(--g-elev)" : undefined }} onClick={() => setPicked(picked === s.index ? null : s.index)}>
              <td style={{ paddingLeft: 8 + s.depth * 12 + "px", maxWidth: "260px", overflowWrap: "anywhere" }} class={s.track ? "d-q" : undefined}>{s.name}</td>
              <td style={{ width: "55%" }}><div class="d-track" aria-hidden><div class={tone ? "t-" + tone : undefined} style={{ left: (s.start / total) * 100 + "%", width: ((s.end - s.start) / total) * 100 + "%" }} /></div></td>
              <td class="r">{formatMs(s.end - s.start)}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <More hidden={w.spans.length - shown} noun="span" onMore={() => setShown((n) => n + SPAN_PAGE)} />
      {sel ? (
        <div class="d-box">
          <div class="d-sub">{ancestry(w.spans, sel.index).map((a) => a.name).join(" › ")}</div>
          <strong style={{ overflowWrap: "anywhere" }}>{sel.name}</strong>
          <div class="d-num">starts {formatMs(sel.start)} · takes {formatMs(sel.end - sel.start)}{critical.has(sel.index) ? " · on the critical path" : ""}</div>
          {sel.detail ? <div class="g-small">{sel.detail}</div> : null}
          {sel.request ? <div class="g-small g-mono" style={{ overflowWrap: "anywhere" }}>{sel.request.method} {sel.request.url} → {sel.request.status > 0 ? sel.request.status + " " + sel.request.statusText : sel.request.failure ?? "no response"}{sel.request.transfer !== null ? " · " + formatAmount(sel.request.transfer, "B") : ""}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

const TW = 1000;
const TH = 500;

export function Treemap({ props }: { props: Props }) {
  const read = useMemo(() => readTreemap(props.items, optionalText(props.unit)), [props.items, props.unit]);
  const [path, setPath] = useState<string | null>(null);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const t = read.treemap;
  const node = (path === null ? null : findNode(t.root, path)) ?? t.root;
  const tiles = layoutTreemap(node, TW, TH).tiles;
  const crumbs = node === t.root ? [t.root] : trail(t.root, node.path);
  return (
    <div class="d-col">
      <Style />
      <Head title="Treemap" sub={formatAmount(t.root.value, t.unit) + (t.ignored > 0 ? " · " + plural(t.ignored, "item") + " ignored" : "")} />
      <nav class="d-row g-small" aria-label="Path">{crumbs.map((c, i) => (
        <span key={c.path}>{i > 0 ? <span class="d-q"> / </span> : null}{c === node ? <strong>{c.name || "All"}</strong> : <button type="button" class="g-quiet" onClick={() => setPath(c === t.root ? null : c.path)}>{c.name || "All"}</button>}</span>
      ))}<span class="d-num">{formatAmount(node.value, t.unit)}{node === t.root ? "" : " · " + formatShare(node.value, t.root.value)}</span></nav>
      <div class="d-tiles" role="list">{tiles.map((tile, i) => {
        const label = tile.folded > 0 ? tile.folded + " more" : tile.node.name;
        const big = tile.w > 70 && tile.h > 30;
        const zoomable = tile.folded === 0 && tile.node.children.length > 0;
        const style = { left: (tile.x / TW) * 100 + "%", top: (tile.y / TH) * 100 + "%", width: (tile.w / TW) * 100 + "%", height: (tile.h / TH) * 100 + "%", background: "color-mix(in srgb," + seriesColor(tile.group) + (tile.level === 1 ? " 70%" : " 90%") + ",#000)" };
        const title = label + " · " + formatAmount(tile.node.value, t.unit) + " · " + formatShare(tile.node.value, node.value);
        const body = big ? <><div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</div><div style={{ opacity: 0.8 }}>{formatAmount(tile.node.value, t.unit)}</div></> : null;
        return zoomable
          ? <button key={i} type="button" role="listitem" class="d-tile" style={style} title={title} aria-label={title} onClick={() => setPath(tile.node.path)}>{body}</button>
          : <div key={i} role="listitem" class="d-tile" style={style} title={title} aria-label={title}>{body}</div>;
      })}</div>
    </div>
  );
}
