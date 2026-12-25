// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/Findings.tsx,
// Coverage.tsx and Dependencies.tsx as Preact with the dev kit. Comments and edits on
// findings go through useItemFeedback, the one path every item-feedback card shares.
import { useMemo, useState } from "preact/hooks";
import { Markdown } from "../../markdown";
import { ErrorLine } from "../../render";
import { optionalText, type Props } from "../../values";
import { useItemFeedback } from "../feedback";
import { countSeverities, fixAllMessage, fixThisMessage, groupByFile, isResolved, needsFix, readFindings, SEVERITIES, severityCount, severityLabel, sortFindings, statusSentence, verdictHeadline, type Finding, type SeverityScale, type Severity } from "../../parsers/findings";
import { coverageTone, formatPercent, headline, mostUncovered, percent, rangeLabel, readCoverage } from "../../parsers/coverage";
import { commonDirectory, displayPath } from "../../parsers/test-results";
import { fixMessage, groupOutdated, readDependencies, severityText, updateMessage, type OutdatedGroupKey, type Severity as DepSeverity } from "../../parsers/dependencies";
import { Bar, FileRef, Head, More, Pill, plural, QueueButton, Seg, Style, UrlLink, type DevTone } from "./kit";

const SEV_TONE: Readonly<Record<Severity, DevTone>> = { critical: "bad", high: "bad", medium: "warn", low: "info", info: "neutral" };
type Feedback = ReturnType<typeof useItemFeedback>;

export function Findings({ props }: { props: Props }) {
  const read = useMemo(() => readFindings(props.items), [props.items]);
  const feedback = useItemFeedback({ comments: props.comments === true, editable: props.editable === true });
  const [by, setBy] = useState<"severity" | "file">("severity");
  if (!read.ok) return <ErrorLine message={read.error} />;
  const report = read.report;
  const sorted = sortFindings(report.findings);
  const counts = countSeverities(sorted);
  const indexOf = new Map(report.findings.map((f, i) => [f, i] as const));
  const verdict = verdictHeadline(report);
  const fixable = sorted.filter((f) => needsFix(f) && !isResolved(f));
  const title = optionalText(props.title) ?? report.review?.subject ?? report.tool ?? "Findings";
  const sub = [SEVERITIES.filter((s) => counts[s] > 0).map((s) => severityCount(s, report.scale, counts[s])).join(" · ") || "No findings", report.ignored > 0 ? plural(report.ignored, "item") + " ignored" : null].filter(Boolean).join(" · ");
  const item = (f: Finding) => <Item key={indexOf.get(f)} item={f} index={indexOf.get(f) ?? 0} scale={report.scale} feedback={feedback} />;
  return (
    <div class="d-col">
      <Style />
      <Head title={title} sub={sub} actions={<>
        {verdict ? <Pill tone={verdict.tone}>{verdict.text}</Pill> : null}
        {sorted.some((f) => f.file !== null) ? <Seg<"severity" | "file"> label="Group by" value={by} onChange={(v) => setBy(v)} options={[["severity", "Severity"], ["file", "File"]]} /> : null}
        {fixable.length > 1 ? <QueueButton label={"Fix all " + fixable.length} text={fixAllMessage(fixable, report.scale, (f) => f.file, report.review?.subject ?? null)} /> : null}
      </>} />
      {by === "file"
        ? groupByFile(sorted).map((g) => <section key={g.key} class="d-col" style={{ gap: "8px" }}><div class="d-sub g-mono">{g.file ?? "No file"}</div><ul class="d-rows d-gap">{g.findings.map(item)}</ul></section>)
        : <ul class="d-rows d-gap">{sorted.map(item)}</ul>}
    </div>
  );
}

function Item({ item, index, scale, feedback }: { item: Finding; index: number; scale: SeverityScale; feedback: Feedback }) {
  const original = { title: item.title, detail: item.detail ?? "" };
  const shown = feedback.fields(index, original);
  const fix = item.fix;
  return (
    <li class="d-box">
      <div class="d-row"><Pill tone={SEV_TONE[item.severity]}>{severityLabel(item.severity, scale)}</Pill><strong class="d-grow">{shown.title}</strong>
        {item.rule ? (item.url ? <UrlLink url={item.url}><span class="g-mono g-small">{item.rule}</span></UrlLink> : <span class="g-mono g-small d-q">{item.rule}</span>) : null}</div>
      {item.file ? <FileRef path={item.file} line={item.line} column={item.column} /> : null}
      {item.status !== null && item.status !== "open" ? <div class="d-sub">{statusSentence(item)}</div> : null}
      {shown.detail === "" ? null : item.detailIsText ? <pre class="d-pre">{shown.detail}</pre> : <Markdown text={shown.detail} />}
      {item.evidence ? <Markdown text={item.evidence} /> : null}
      {fix === null ? null : fix.kind === "patch" ? <pre class="d-pre">{fix.patch.split("\n").map((l, i) => <div key={i} class={l.startsWith("+") && !l.startsWith("+++") ? "a-green" : l.startsWith("-") && !l.startsWith("---") ? "a-red" : undefined}>{l || " "}</div>)}</pre>
        : fix.kind === "code" ? <pre class="d-pre">{fix.code}</pre>
        : fix.kind === "proposal" ? <Markdown text={fix.text} />
        : <div class="d-sub">{plural(fix.edits.length, "suggested edit")}{item.fixNote ? ": " + item.fixNote : ""}</div>}
      <div class="d-row" style={{ alignItems: "center" }}>
        {needsFix(item) && !isResolved(item) ? <QueueButton label="Fix this" text={fixThisMessage(item)} /> : null}
        {feedback.controls(index, "finding " + (item.id ?? String(index + 1)) + " (" + item.title + ")", original)}
      </div>
    </li>
  );
}

const FILE_PAGE = 20;
const METRICS = ["lines", "statements", "branches", "functions"] as const;

export function Coverage({ props }: { props: Props }) {
  const read = useMemo(() => readCoverage(props.report), [props.report]);
  const [shown, setShown] = useState(FILE_PAGE);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const r = read.report;
  const total = percent(headline(r.total, r.unit));
  const common = commonDirectory(r.files.map((f) => f.path));
  const files = mostUncovered(r.files, r.unit);
  return (
    <div class="d-col">
      <Style />
      <Head title="Coverage" sub={[r.format, plural(r.files.length, "file")].join(" · ")} actions={total === null ? null : <Pill tone={coverageTone(total)}>{formatPercent(total)} {r.unit}</Pill>} />
      <div class="d-row" style={{ gap: "24px" }}>
        {METRICS.filter((m) => r.total[m] !== null).map((m) => {
          const ratio = r.total[m]!;
          const p = percent(ratio);
          return <div key={m} class="d-col" style={{ gap: "2px" }}><span class="d-sub">{m}</span><span class="d-big" style={{ fontSize: "22px", lineHeight: "28px" }}>{p === null ? "–" : formatPercent(p)}</span><span class="d-num">{ratio.covered} / {ratio.total}</span></div>;
        })}
      </div>
      <div class="d-tablewrap"><table class="d-table">
        <thead><tr><th>File</th><th class="r">{r.unit}</th><th /><th class="r">Missed</th><th>Uncovered</th></tr></thead>
        <tbody>{files.slice(0, shown).map((f) => {
          const p = percent(headline(f, r.unit));
          const first = f.uncovered?.[0];
          return (
            <tr key={f.path}>
              <td><FileRef path={f.path} line={first?.start ?? null} text={displayPath(f.path, null, common)} /></td>
              <td class="r">{p === null ? "–" : formatPercent(p)}</td>
              <td>{p === null ? null : <Bar share={p / 100} tone={coverageTone(p)} />}</td>
              <td class="r">{f.missed}</td>
              <td class="g-mono g-small d-q">{(f.uncovered ?? []).slice(0, 6).map(rangeLabel).join(", ")}{(f.uncovered?.length ?? 0) > 6 ? " …" : ""}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <More hidden={files.length - shown} noun="file" onMore={() => setShown((n) => n + FILE_PAGE)} />
    </div>
  );
}

const DEP_TONE: Readonly<Record<DepSeverity, DevTone>> = { critical: "bad", high: "bad", moderate: "warn", low: "info", info: "neutral" };
const GROUP_LABEL: Readonly<Record<OutdatedGroupKey, string>> = { major: "Major updates", minor: "Minor updates", patch: "Patch updates", prerelease: "Pre-releases", missing: "Not installed", other: "Other" };

export function Dependencies({ props }: { props: Props }) {
  const read = useMemo(() => readDependencies(props.report), [props.report]);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const r = read.report;
  const update = updateMessage(r);
  const fix = fixMessage(r);
  const sevs = severityText(r.severities);
  const sub = [[r.source, r.auditSource].filter(Boolean).join(" + "), r.outdated.length > 0 ? plural(r.outdated.length, "outdated package") : null, sevs ? sevs + " vulnerabilit" + (r.vulnerable.length === 1 ? "y" : "ies") : null, r.scanned === null ? null : plural(r.scanned, "dependency", "dependencies") + " scanned"].filter(Boolean).join(" · ");
  return (
    <div class="d-col">
      <Style />
      <Head title="Dependencies" sub={sub || "Everything is up to date"} actions={<>{update ? <QueueButton label="Update safe ones" text={update} /> : null}{fix ? <QueueButton label="Fix vulnerabilities" text={fix} /> : null}</>} />
      {r.vulnerable.length > 0 ? (
        <ul class="d-rows d-gap">{r.vulnerable.map((v) => (
          <li key={v.name} class="d-box bad">
            <div class="d-row"><Pill tone={DEP_TONE[v.severity]}>{v.severity}</Pill><strong class="g-mono d-grow">{v.name}</strong>{v.range ? <span class="d-num">{v.range}</span> : null}</div>
            {v.advisories.map((a, i) => <div key={i} class="g-small">{a.url ? <UrlLink url={a.url}>{a.title}</UrlLink> : a.title}</div>)}
            {v.through.length > 0 ? <div class="d-sub">via {v.through.join(", ")}</div> : null}
            {v.pulledInBy.length > 0 ? <div class="d-sub">pulled in by {v.pulledInBy.join(", ")}</div> : null}
            <div class="d-sub">{v.fix === null ? "No fix available" : "Fix: " + (v.fix.name ?? v.name) + (v.fix.version ? "@" + v.fix.version : "") + (v.fix.major ? " (major update)" : "")}</div>
          </li>
        ))}</ul>
      ) : null}
      {groupOutdated(r.outdated).filter((g) => g.packages.length > 0).map((g) => (
        <section key={g.key} class="d-col" style={{ gap: "4px" }}>
          <div class="d-sub">{GROUP_LABEL[g.key]} · {g.packages.length}</div>
          <div class="d-tablewrap"><table class="d-table"><tbody>{g.packages.map((p) => (
            <tr key={p.name + (p.dependent ?? "")}>
              <td class="g-mono">{p.url ? <UrlLink url={p.url}>{p.name}</UrlLink> : p.name}{p.dependent ? <span class="d-q"> · {p.dependent}</span> : null}</td>
              <td class="r g-mono">{p.current ?? "–"} → {p.latest ?? p.wanted ?? "?"}</td>
              <td>{p.type && p.type !== "prod" ? <Pill>{p.type}</Pill> : null} {p.severity ? <Pill tone={DEP_TONE[p.severity]}>{p.severity}</Pill> : null} {p.deprecated ? <Pill tone="warn">deprecated</Pill> : null} {p.breaking ? <Pill tone="warn">breaking</Pill> : null}</td>
              <td class="g-small d-q">{p.note ?? (p.wanted && p.wanted !== p.latest ? "wanted " + p.wanted : "")}</td>
            </tr>
          ))}</tbody></table></div>
        </section>
      ))}
    </div>
  );
}
