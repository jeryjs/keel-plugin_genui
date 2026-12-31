// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/tracking.tsx and
// decisions.tsx as Preact with g-* classes. Plan and Decision comments/edits go through
// useItemFeedback; approving a plan or picking an option answers through the runtime.
import { useMemo, useState } from "preact/hooks";
import { Markdown } from "../../markdown";
import { ErrorLine } from "../../render";
import { useRuntime } from "../../host";
import { optionalText, type Props } from "../../values";
import { useItemFeedback } from "../feedback";
import { axisShare, cardLate, formatDay, formatRange, HEALTH_LABEL, healthSummary, localDay, readBoard, readRoadmap, readStatus, relativeDue, ROADMAP_STATUS_LABEL, type Health, type Priority, type RoadmapStatus } from "../../parsers/tracking";
import { decisionMessage, estimateTask, estimateTotals, estimateUnit, formatWithUnit, formatQuantity, initialChecks, leaderMargin, planMessage, planTotal, rankOptions, readDecision, readEstimate, readPlan, round, type Risk } from "../../parsers/decisions";
import { Bar, Dot, FileRef, Head, Pill, plural, Style, UrlLink, type DevTone } from "../dev/kit";

const PRI_TONE: Readonly<Record<Priority, DevTone>> = { urgent: "bad", high: "warn", medium: "info", low: "neutral", none: "neutral" };
const today = () => localDay(new Date());

export function Board({ props }: { props: Props }) {
  const read = useMemo(() => readBoard(props.items, props.columns), [props.items, props.columns]);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const b = read.value;
  const day = today();
  return (
    <div class="d-col">
      <Style />
      <Head title="Board" sub={[plural(b.total, "card"), b.hidden > 0 ? b.hidden + " in other columns" : null, b.truncated ? "list truncated" : null].filter(Boolean).join(" · ")} />
      <div style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(200px,1fr)", gap: "10px", overflowX: "auto" }}>
        {b.columns.map((c) => (
          <section key={c.status} class="d-col" style={{ gap: "6px", background: "var(--g-elev)", borderRadius: "8px", padding: "8px" }}>
            <div class="d-sub"><strong>{c.label}</strong> · {c.cards.length}</div>
            {c.cards.map((card) => {
              const late = cardLate(card, day);
              return (
                <article key={card.id} class="d-box" style={{ background: "var(--g-bg)" }}>
                  <div class="d-row">{card.key ? <span class="g-mono g-small d-q">{card.key}</span> : null}{card.priority && card.priority !== "none" ? <Pill tone={PRI_TONE[card.priority]}>{card.priority}</Pill> : null}{card.agents > 0 ? <Pill tone="info">{plural(card.agents, "agent")}</Pill> : null}</div>
                  <div style={{ fontWeight: 500, overflowWrap: "anywhere" }}>{card.url ? <UrlLink url={card.url}>{card.title}</UrlLink> : card.title}</div>
                  {card.labels.length > 0 ? <div class="d-row">{card.labels.map((l) => <span key={l.name} class="g-pill">{l.name}</span>)}</div> : null}
                  <div class="d-row d-sub">{card.owners.join(", ")}{card.due !== null && !card.closed ? <span class={late ? "c-bad" : undefined}>{relativeDue(card.due, day).text}</span> : null}</div>
                  {card.detail ? <details><summary class="d-sub" style={{ cursor: "pointer" }}>Details</summary><Markdown text={card.detail} /></details> : null}
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}

const RM_TONE: Readonly<Record<RoadmapStatus, DevTone>> = { done: "good", active: "info", planned: "neutral", blocked: "bad", "at-risk": "warn" };

export function Roadmap({ props }: { props: Props }) {
  const read = useMemo(() => readRoadmap(props.items, today()), [props.items]);
  const [picked, setPicked] = useState<number | null>(null);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const r = read.value;
  const share = (d: number) => Math.max(0, Math.min(100, axisShare(d, r) * 100));
  const pct = (d: number) => share(d) + "%";
  const sel = picked === null ? null : r.items.find((i) => i.index === picked) ?? null;
  return (
    <div class="d-col">
      <Style />
      <Head title="Roadmap" sub={formatRange(r.from, r.to - 1, r.today) + " · " + plural(r.items.length, "item")} />
      <div style={{ position: "relative", height: "18px" }} class="d-sub">{r.ticks.map((t) => <span key={t.day} style={{ position: "absolute", left: pct(t.day), fontWeight: t.major ? 600 : undefined, whiteSpace: "nowrap" }}>{t.label}</span>)}</div>
      {r.lanes.map((lane) => (
        <section key={lane.name} class="d-col" style={{ gap: "4px" }}>
          <div class="d-sub"><strong>{lane.name}</strong></div>
          {lane.items.map((it) => (
            <button key={it.index} type="button" title={it.title} onClick={() => setPicked(picked === it.index ? null : it.index)} style={{ position: "relative", height: "24px", border: 0, background: "var(--g-elev)", borderRadius: "4px", padding: 0, cursor: "pointer" }}>
              {r.today >= r.from && r.today < r.to ? <span aria-hidden style={{ position: "absolute", top: 0, bottom: 0, left: pct(r.today), width: "1px", background: "var(--g-bad)" }} /> : null}
              {it.milestone
                ? <span class="t-info" style={{ position: "absolute", top: "6px", left: "calc(" + pct(it.start) + " - 6px)", width: "12px", height: "12px", transform: "rotate(45deg)", borderRadius: "2px" }} />
                : <span class={"t-" + RM_TONE[it.status]} style={{ position: "absolute", top: "3px", bottom: "3px", left: pct(it.start), width: share(it.end + 1) - share(it.start) + "%", minWidth: "4px", borderRadius: "4px", opacity: it.status === "planned" ? 0.6 : 1 }} />}
              <span style={{ position: "absolute", left: "calc(" + pct(it.start) + (it.milestone ? " + 10px)" : " + 6px)"), top: "3px", fontSize: "12px", lineHeight: "18px", color: it.milestone ? "var(--g-text)" : "#fff", whiteSpace: "nowrap", textShadow: it.milestone ? undefined : "0 0 2px #0008" }}>{it.title}{it.late ? " · late" : ""}</span>
            </button>
          ))}
        </section>
      ))}
      {sel ? (
        <div class="d-box">
          <div class="d-row"><strong class="d-grow">{sel.title}</strong>{sel.milestone ? <Pill tone="info">milestone</Pill> : <Pill tone={RM_TONE[sel.status]}>{ROADMAP_STATUS_LABEL[sel.status]}</Pill>}</div>
          <div class="d-sub">{sel.milestone ? formatDay(sel.start, r.today) : formatRange(sel.start, sel.end, r.today)}{sel.owner ? " · " + sel.owner : ""}{sel.progress !== null ? " · " + Math.round(sel.progress) + "%" : ""}{sel.after ? " · after " + sel.after : ""}{sel.overlap ? " (overlaps)" : ""}</div>
          {sel.detail ? <Markdown text={sel.detail} /> : null}
        </div>
      ) : null}
      {r.skipped.length > 0 ? <div class="d-sub">Skipped: {r.skipped.map((s) => s.title + " (" + s.reason + ")").join("; ")}</div> : null}
    </div>
  );
}

const H_TONE: Readonly<Record<Health, DevTone>> = { "off-track": "bad", blocked: "bad", "at-risk": "warn", "on-track": "good", "not-started": "neutral", done: "good" };

export function Status({ props }: { props: Props }) {
  const read = useMemo(() => readStatus(props.items, today()), [props.items]);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const r = read.value;
  const day = today();
  return (
    <div class="d-col">
      <Style />
      <Head title="Status" sub={healthSummary(r)} />
      <ul class="d-rows d-gap">{r.items.map((it) => {
        const tone: DevTone = it.status === null ? "neutral" : H_TONE[it.status];
        return (
          <li key={it.index} class="d-box">
            <div class="d-row"><Dot tone={tone} /><strong class="d-grow">{it.name}</strong><Pill tone={tone}>{it.status === null ? it.given ?? "?" : HEALTH_LABEL[it.status]}</Pill></div>
            <div class="d-row d-sub">{it.progress !== null ? <><Bar share={it.progress / 100} tone={tone} />{Math.round(it.progress)}%</> : null}{it.owner ? <span>{it.owner}</span> : null}{it.due !== null && it.status !== "done" ? <span class={it.late ? "c-bad" : undefined}>{relativeDue(it.due, day).text}</span> : null}</div>
            {it.note ? <Markdown text={it.note} /> : null}
          </li>
        );
      })}</ul>
    </div>
  );
}

const RISK_TONE: Readonly<Record<Risk, DevTone>> = { low: "good", medium: "warn", high: "bad" };

export function Plan({ props }: { props: Props }) {
  const runtime = useRuntime();
  const read = useMemo(() => readPlan(props.steps), [props.steps]);
  const [checked, setChecked] = useState<boolean[] | null>(null);
  const feedback = useItemFeedback({ comments: props.comments === true, editable: props.editable === true });
  if (read.error !== null) return <ErrorLine message={read.error} />;
  const steps = read.steps;
  const marks = checked ?? initialChecks(steps);
  const total = planTotal(steps, marks);
  const message = planMessage(steps, marks);
  const done = runtime.sent.length > 0;
  return (
    <div class="d-col">
      <Style />
      <Head title={optionalText(props.title) ?? "Plan"} sub={[plural(marks.filter(Boolean).length, "step") + " selected", total.total ? "about " + formatQuantity(total.total) : null, total.unparsed > 0 ? total.unparsed + " unestimated" : null].filter(Boolean).join(" · ")} />
      <ol class="d-rows d-gap">{steps.map((s, i) => {
        const original = { title: s.title, detail: s.detail ?? "" };
        const shown = feedback.fields(i, original);
        return (
          <li key={i} class="d-box" style={{ opacity: marks[i] ? 1 : 0.6 }}>
            <label class="d-row" style={{ cursor: done ? "default" : "pointer" }}>
              <input type="checkbox" checked={marks[i]} disabled={done} onChange={() => setChecked(marks.map((m, k) => (k === i ? !m : m)))} />
              <span class="d-num">{i + 1}.</span><strong class="d-grow"><Markdown text={shown.title} inline /></strong>
              {s.optional ? <Pill>optional</Pill> : null}{s.risk ? <Pill tone={RISK_TONE[s.risk]}>{s.risk} risk</Pill> : null}{s.estimate ? <span class="d-num">{s.estimate}</span> : null}
            </label>
            {shown.detail ? <Markdown text={shown.detail} /> : null}
            {s.files.length > 0 ? <div class="d-row">{s.files.map((f, k) => <FileRef key={k} path={f.path} line={f.line} />)}</div> : null}
            {feedback.controls(i, "step " + (i + 1) + " (" + s.title + ")", original)}
          </li>
        );
      })}</ol>
      <div class="g-btns">
        <button type="button" class="g-btn v-primary" disabled={done || message === ""} onClick={() => void runtime.answer(message)}>{marks.every(Boolean) ? "Approve plan" : "Approve selected"}</button>
      </div>
    </div>
  );
}

export function Decision({ props }: { props: Props }) {
  const runtime = useRuntime();
  const read = useMemo(() => readDecision(props.options, props.criteria), [props.options, props.criteria]);
  const [weights, setWeights] = useState<number[] | null>(null);
  const feedback = useItemFeedback({ comments: props.comments === true, editable: false });
  if (!read.ok) return <ErrorLine message={read.error} />;
  const m = read.model;
  const w = weights ?? m.criteria.map((c) => c.weight);
  const ranked = rankOptions(m, w);
  const lead = leaderMargin(ranked);
  const top = ranked[0];
  const totals = new Map(ranked.map((r) => [r.index, r.total] as const));
  const done = runtime.sent.length > 0;
  const step = Math.max(...w, 0) > 10 ? 5 : 1;
  const nudge = (i: number, d: number) => setWeights((prev) => (prev ?? m.criteria.map((c) => c.weight)).map((x, k) => (k === i ? Math.max(0, round(x + d, 4)) : x)));
  const sub = lead === null || top === undefined ? "" : lead.tied.length > 0 ? "Tied at the top" : (m.options[top.index]?.name ?? "") + " leads by " + round(lead.margin) + " of " + m.scale;
  return (
    <div class="d-col">
      <Style />
      <Head title="Decision" sub={sub} />
      <div class="d-tablewrap"><table class="d-table">
        <thead><tr><th>Criterion</th><th class="r">Weight</th>{m.options.map((o, i) => <th key={i} class={top?.index === i ? "r d-win" : "r"}>{o.name}</th>)}</tr></thead>
        <tbody>
          {m.criteria.map((c, ci) => (
            <tr key={ci}>
              <td><Markdown text={c.name} inline />{c.note ? <div class="d-sub"><Markdown text={c.note} inline /></div> : null}</td>
              <td class="r"><span class="d-wt"><button type="button" class="g-iconbtn" aria-label={"Less weight on " + c.name} disabled={done} onClick={() => nudge(ci, -step)}>−</button>{round(w[ci] ?? 0, 4)}<button type="button" class="g-iconbtn" aria-label={"More weight on " + c.name} disabled={done} onClick={() => nudge(ci, step)}>+</button></span></td>
              {m.options.map((o, oi) => <td key={oi} class={top?.index === oi ? "r d-win" : "r"}>{o.scores[ci] ?? "–"}</td>)}
            </tr>
          ))}
          <tr><td><strong>Weighted</strong></td><td />{m.options.map((_, oi) => <td key={oi} class={top?.index === oi ? "r d-win" : "r"}><strong>{round(totals.get(oi) ?? 0)}</strong></td>)}</tr>
        </tbody>
      </table></div>
      <ul class="d-rows d-gap">{ranked.map((r, place) => {
        const o = m.options[r.index];
        if (o === undefined) return null;
        return (
          <li key={r.index} class={place === 0 ? "d-box d-lead" : "d-box"}>
            <div class="d-row"><span class="d-num">#{place + 1}</span><strong class="d-grow"><Markdown text={o.name} inline /></strong><span class="d-num">{round(r.total)} / {m.scale}</span>
              <button type="button" class={place === 0 ? "g-btn v-primary" : "g-btn"} disabled={done} onClick={() => void runtime.answer(decisionMessage(m, r.index, w))}>Choose</button></div>
            {o.pros.length > 0 ? <ul class="d-rows">{o.pros.map((p, k) => <li key={k} class="g-small"><span class="c-good">+ </span><Markdown text={p} inline /></li>)}</ul> : null}
            {o.cons.length > 0 ? <ul class="d-rows">{o.cons.map((p, k) => <li key={k} class="g-small"><span class="c-bad">− </span><Markdown text={p} inline /></li>)}</ul> : null}
            {o.note ? <div class="d-sub"><Markdown text={o.note} inline /></div> : null}
            {feedback.controls(r.index, "option " + o.name, { name: o.name })}
          </li>
        );
      })}</ul>
      {m.issues.length > 0 ? <div class="d-sub">{m.issues.join(" · ")}</div> : null}
    </div>
  );
}

export function Estimate({ props }: { props: Props }) {
  const read = useMemo(() => readEstimate(props.tasks), [props.tasks]);
  if (read.error !== null) return <ErrorLine message={read.error} />;
  const unit = estimateUnit(props.unit);
  const rows = read.tasks.map(estimateTask);
  const t = estimateTotals(rows);
  const f = (v: number) => formatWithUnit(round(v, 1), unit);
  const stats: readonly (readonly [string, string])[] = [["P50", f(t.p50)], ["P80", f(t.p80)], ["P90", f(t.p90)], ["Range", f(t.low) + "–" + f(t.high)]];
  return (
    <div class="d-col">
      <Style />
      <Head title="Estimate" sub={plural(t.count, "task") + (t.excluded > 0 ? " · " + t.excluded + " left out" : "")} actions={<Pill tone="info">P80 {f(t.p80)}</Pill>} />
      <div class="d-row" style={{ gap: "24px" }}>
        {stats.map(([k, v]) => <div key={k} class="d-col" style={{ gap: "2px" }}><span class="d-sub">{k}</span><span class="d-big" style={{ fontSize: "20px", lineHeight: "26px" }}>{v}</span></div>)}
      </div>
      <div class="d-tablewrap"><table class="d-table">
        <thead><tr><th>Task</th><th class="r">Low</th><th class="r">Likely</th><th class="r">High</th><th class="r">Mean</th></tr></thead>
        <tbody>{rows.map((e, i) => (
          <tr key={i}>
            <td>{e.task.title}{e.error ? <div class="d-sub c-bad">{e.error}</div> : null}</td>
            <td class="r">{e.task.low ?? "–"}</td>
            <td class="r">{e.task.likely ?? (e.error ? "–" : <span class="d-q">{round(e.likely, 2)}</span>)}</td>
            <td class="r">{e.task.high ?? "–"}</td>
            <td class="r">{e.error ? "–" : f(e.mean)}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}