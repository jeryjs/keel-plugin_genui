// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/Tests.tsx, Logs.tsx and
// StackTrace.tsx as Preact with the dev kit. Paging is kept so long runs mount little;
// motion, persisted state and BB's toasts are dropped.
import { Fragment } from "preact";
import { useMemo, useRef, useState } from "preact/hooks";
import { ErrorLine } from "../../render";
import { cn, finiteNumber, optionalText, type Props } from "../../values";
import { ansiLines, commonDirectory, countsText, displayPath, firstAppFrame, formatDuration, groupTests, readTestRun, stripAnsi, type TestCase, type TestGroup, type TestStatus } from "../../parsers/test-results";
import { firstError, foldRepeats, lineRuns, occurrences, readLogs, type LogLevel, type LogRun } from "../../parsers/logs";
import { frameRows, LANGUAGE_NAMES, memberPlaces, readTrace, relationLabel, sourcePath, type TraceFrame } from "../../parsers/stack-trace";
import { ANSI_CLASS, Ansi, CopyButton, Dot, FileRef, Fold, Head, More, Pill, plural, QueueButton, Seg, Style, type DevTone } from "./kit";

const FAILURE_PAGE = 20;
const GROUP_PAGE = 30;
const TEST_PAGE = 100;
const MESSAGE_LINES = 40;
const STATUS_TONE: Readonly<Record<TestStatus, DevTone>> = { passed: "good", failed: "bad", skipped: "neutral" };

export function Tests({ props }: { props: Props }) {
  const read = useMemo(() => readTestRun(props.results), [props.results]);
  const [failures, setFailures] = useState(FAILURE_PAGE);
  const [groupsShown, setGroupsShown] = useState(GROUP_PAGE);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const run = read.run;
  const common = commonDirectory(run.tests.flatMap((t) => (t.file === null ? [] : [t.file])));
  const failed = run.tests.filter((t) => t.status === "failed");
  const groups = groupTests(run.tests);
  const verdict: [DevTone, string] = failed.length > 0 ? ["bad", `${failed.length} failed`] : run.counts.passed > 0 ? ["good", "All passed"] : ["neutral", "Nothing ran"];
  const sub = [countsText(run.counts), run.ms === null ? null : formatDuration(run.ms), run.ignored > 0 ? plural(run.ignored, "item") + " ignored" : null].filter(Boolean).join(" · ");
  const fix = failed.length === 0 ? null : `Fix the failing test${failed.length === 1 ? "" : "s"}: ${failed.slice(0, 8).map((t) => t.name + (t.file ? ` (${t.file}${t.line ? ":" + t.line : ""})` : "")).join("; ")}${failed.length > 8 ? `; and ${failed.length - 8} more` : ""}`;
  return (
    <div class="d-col">
      <Style />
      <Head title={optionalText(props.title) ?? "Tests"} sub={sub} actions={<><Pill tone={verdict[0]}>{verdict[1]}</Pill>{fix ? <QueueButton label="Fix failures" text={fix} /> : null}</>} />
      {failed.length > 0 ? (
        <ul class="d-rows d-gap">
          {failed.slice(0, failures).map((t, i) => <Failure key={i} test={t} common={common} />)}
          <More hidden={failed.length - failures} noun="failure" onMore={() => setFailures((n) => n + FAILURE_PAGE)} />
        </ul>
      ) : null}
      <div class="d-col" style={{ gap: "0" }}>
        {groups.slice(0, groupsShown).map((g) => <Group key={g.label} group={g} common={common} />)}
        <More hidden={groups.length - groupsShown} noun="group" onMore={() => setGroupsShown((n) => n + GROUP_PAGE)} />
      </div>
    </div>
  );
}

function Failure({ test, common }: { test: TestCase; common: string }) {
  const [all, setAll] = useState(false);
  const message = test.message ?? "";
  const lines = useMemo(() => ansiLines(message), [message]);
  const frame = useMemo(() => firstAppFrame(stripAnsi(message).split("\n")), [message]);
  const shown = all ? lines : lines.slice(0, MESSAGE_LINES);
  return (
    <li class="d-box bad">
      <div class="d-row"><Dot tone="bad" /><strong class="d-grow">{test.name}</strong>{test.ms === null ? null : <span class="d-num">{formatDuration(test.ms)}</span>}</div>
      {frame ? <FileRef path={frame.path} line={frame.line} column={frame.column} text={displayPath(frame.path.replace(/^file:\/\//, ""), null, common) + ":" + frame.line} />
        : test.file ? <FileRef path={test.file} line={test.line} text={displayPath(test.file, null, common) + (test.line ? ":" + test.line : "")} /> : null}
      {message.trim() === "" ? null : <pre class="d-pre">{shown.map((segs, i) => <Fragment key={i}><Ansi segments={segs} />{"\n"}</Fragment>)}</pre>}
      <More hidden={lines.length - shown.length} noun="line" onMore={() => setAll(true)} />
      {test.output ? <details><summary class="d-sub" style={{ cursor: "pointer" }}>Output</summary><pre class="d-pre">{stripAnsi(test.output)}</pre></details> : null}
    </li>
  );
}

function Group({ group, common }: { group: TestGroup; common: string }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(TEST_PAGE);
  const label = group.file !== null && group.label === group.file ? displayPath(group.file, null, common) : group.label;
  const tone: DevTone = group.counts.failed > 0 ? "bad" : group.counts.passed > 0 ? "good" : "neutral";
  return (
    <Fold open={open} onToggle={() => setOpen(!open)} summary={<><Dot tone={tone} /><span class="d-grow">{label}</span><span class="d-num">{countsText(group.counts)}{group.ms === null ? "" : " · " + formatDuration(group.ms)}</span></>}>
      <ul class="d-rows">
        {group.tests.slice(0, shown).map((t, i) => (
          <li key={i} class="d-row"><Dot tone={STATUS_TONE[t.status]} /><span class="d-grow">{t.name}{t.detail ? <span class="d-sub"> · {t.detail}</span> : null}</span>{t.ms === null ? null : <span class="d-num">{formatDuration(t.ms)}</span>}</li>
        ))}
        <More hidden={group.tests.length - shown} noun="test" onMore={() => setShown((n) => n + TEST_PAGE)} />
      </ul>
    </Fold>
  );
}

const LOG_PAGE = 400;
const PROBLEM: ReadonlySet<LogLevel | null> = new Set<LogLevel | null>(["fatal", "error", "warn"]);

export function Logs({ props }: { props: Props }) {
  const read = useMemo(() => readLogs(props.output), [props.output]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "problems">("all");
  const [shown, setShown] = useState(LOG_PAGE);
  const box = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => {
    if (!read.ok) return [];
    const lines = read.output.lines;
    const indices: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      if (filter === "problems" && !PROBLEM.has(line.level)) continue;
      if (query !== "" && occurrences(line.text, query).length === 0) continue;
      indices.push(i);
    }
    return foldRepeats(lines, indices);
  }, [read, query, filter]);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const out = read.output;
  const command = optionalText(props.command);
  const exit = finiteNumber(props.exit);
  const visible = rows.slice(Math.max(0, rows.length - shown));
  const first = firstError(out.lines);
  const problems = out.counts.fatal + out.counts.error + out.counts.warn;
  const counts = (["fatal", "error", "warn"] as const).filter((l) => out.counts[l] > 0).map((l) => plural(out.counts[l], l === "warn" ? "warning" : l === "fatal" ? "fatal" : "error", l === "fatal" ? "fatal" : undefined));
  const jump = () => {
    setQuery("");
    setFilter("all");
    setShown(Math.max(shown, out.lines.length));
    setTimeout(() => box.current?.querySelector(`[data-i="${first}"]`)?.scrollIntoView({ block: "center" }), 0);
  };
  return (
    <div class="d-col">
      <Style />
      <Head title={command ? <span class="g-mono">$ {command}</span> : "Logs"}
        sub={[plural(out.lines.length, "line"), ...counts, out.dropped > 0 ? `first ${plural(out.dropped, "line")} dropped` : null].filter(Boolean).join(" · ")}
        actions={exit === null ? null : <Pill tone={exit === 0 ? "good" : "bad"}>exit {exit}</Pill>} />
      {out.context.length > 0 ? <div class="d-sub g-mono">{out.context.map(([k, v]) => `${k}=${v}`).join("  ")}</div> : null}
      <div class="d-row" style={{ alignItems: "center" }}>
        <input class="g-input d-search" type="search" placeholder="Filter lines" aria-label="Filter lines" value={query} onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)} />
        {problems > 0 ? <Seg<"all" | "problems"> label="Levels" value={filter} onChange={(v) => setFilter(v)} options={[["all", "All"], ["problems", "Errors & warnings"]]} /> : null}
        {first >= 0 ? <button type="button" class="g-quiet" onClick={jump}>First error</button> : null}
      </div>
      <div class="d-log" ref={box} role="log">
        {rows.length > visible.length ? <div class="d-ll"><span class="d-ln" /><More hidden={rows.length - visible.length} noun="earlier line" onMore={() => setShown((n) => n + LOG_PAGE)} /></div> : null}
        {visible.map(({ index, count }) => {
          const line = out.lines[index]!;
          return (
            <div key={index} data-i={index} class={cn("d-ll", line.level !== null && "l-" + line.level)}>
              <span class="d-ln">{line.number}</span>
              <span class="d-grow">{lineRuns(line, query).map((r, k) => <RunSpan key={k} run={r} />)}{count > 1 ? <span class="g-pill" style={{ marginLeft: "8px" }}>×{count}</span> : null}</span>
            </div>
          );
        })}
        {rows.length === 0 ? <div class="d-ll d-q"><span class="d-ln" />No matching lines</div> : null}
      </div>
    </div>
  );
}

function RunSpan({ run }: { run: LogRun }) {
  const cls = cn(run.color && ANSI_CLASS[run.color], run.bold && "a-b", run.inverse && "a-inv", run.quiet && "d-q") || undefined;
  const body = run.link ? <FileRef path={run.link.path} line={run.link.line} column={run.link.column} text={run.text} /> : run.text;
  const styled = cls === undefined ? body : <span class={cls}>{body}</span>;
  return run.match ? <mark class="d-mark">{styled}</mark> : <>{styled}</>;
}

const NONE: ReadonlySet<number> = new Set();

export function StackTrace({ props }: { props: Props }) {
  const read = useMemo(() => readTrace(props.trace), [props.trace]);
  const [unfolded, setUnfolded] = useState<Readonly<Record<number, ReadonlySet<number>>>>({});
  if (!read.ok) return <ErrorLine message={read.error} />;
  const trace = read.trace;
  const places = memberPlaces(trace.sections);
  const unfold = (section: number, start: number) => setUnfolded((prev) => ({ ...prev, [section]: new Set([...(prev[section] ?? NONE), start]) }));
  const sub = [LANGUAGE_NAMES[trace.language], ...trace.notes, trace.reversed ? "most recent call first" : null].filter(Boolean).join(" · ");
  return (
    <div class="d-col">
      <Style />
      <Head title={optionalText(props.title) ?? "Stack trace"} sub={sub} actions={<CopyButton text={trace.raw} />} />
      {trace.sections.map((s, si) => (
        <section key={si} class={cn("d-box", si === 0 && "bad")} style={{ marginLeft: `${s.depth * 16}px` }}>
          {si > 0 ? <div class="d-sub">{relationLabel(s.relation, places[si] ?? null)}</div> : null}
          <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{s.type ? <strong class="c-bad">{s.type}</strong> : null}{s.type && s.message ? ": " : ""}{s.message}</div>
          {s.fields.length > 0 ? <div class="d-sub g-mono">{s.fields.map(([k, v]) => `${k}: ${v}`).join("  ")}</div> : null}
          <ul class="d-rows">
            {frameRows(s.frames, unfolded[si] ?? NONE).map((row) =>
              row.type === "fold"
                ? <li key={"f" + row.start}><button type="button" class="g-quiet" onClick={() => unfold(si, row.start)}>{plural(row.count, "library frame")}</button></li>
                : <FrameLine key={row.index} frame={s.frames[row.index]!} />,
            )}
          </ul>
          {s.omitted > 0 ? <div class="d-sub">… {plural(s.omitted, "more frame")} shared with the error above</div> : null}
        </section>
      ))}
    </div>
  );
}

function FrameLine({ frame }: { frame: TraceFrame }) {
  const location = frame.location;
  const path = sourcePath(frame);
  return (
    <li class="d-col" style={{ gap: "0" }}>
      <div class="d-row g-mono g-small">
        <span class={frame.app ? undefined : "d-q"}>{location === null ? frame.text : (frame.fn ?? "<anonymous>")}</span>
        {location !== null && path !== null ? <FileRef path={path} line={location.line} column={location.column} text={location.path.replace(/^file:\/\//, "") + ":" + location.line + (location.column ? ":" + location.column : "")} />
          : location !== null ? <span class="d-q">{location.path}:{location.line}</span> : null}
      </div>
      {frame.source ? <div class="g-mono g-small d-q d-indent">{frame.source}</div> : null}
    </li>
  );
}
