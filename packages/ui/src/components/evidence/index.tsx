// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/Acceptance.tsx,
// Compare.tsx, Transcript.tsx and Provenance.tsx as Preact on the dev kit. Compare's pixel
// diff and Transcript's waveform timeline are left out: images show side by side or blended,
// and a transcript shows its aligned columns with the error regions listed.
import { useMemo, useState } from "preact/hooks";
import { useHost } from "../../host";
import { Markdown } from "../../markdown";
import { ErrorLine } from "../../render";
import { cn, optionalText, type Props } from "../../values";
import { acceptanceVerdict, checkLabel, isCellGap, readAcceptance, STATUS_LABEL, verdictLine, type AcceptanceStatus, type Check, type Evidence as AEvidence } from "../../parsers/acceptance";
import { conditionDifferences, conditionsWarning, readCompare } from "../../parsers/compare";
import { analyse, columns, countsText, describeRegion, formatClock, formatWer, readTracks } from "../../parsers/transcript";
import { readProvenance, RECEIPT_LABEL, STAGE_STATUS_LABEL, type StageStatus, type Evidence as PEvidence } from "../../parsers/provenance";
import { formatMs } from "../../parsers/perf-units";
import { Dot, FileRef, Head, Pill, Seg, Style, UrlLink, type DevTone } from "../dev/kit";

const A_TONE: Readonly<Record<AcceptanceStatus, DevTone>> = { passed: "good", failed: "bad", blocked: "bad", untested: "warn", claimed: "info", skipped: "neutral" };

function EvidenceList({ items }: { items: readonly (AEvidence | PEvidence)[] }) {
  const host = useHost();
  if (items.length === 0) return null;
  return (
    <div class="d-col" style={{ gap: "6px" }}>
      {items.map((e, i) => {
        switch (e.kind) {
          case "url": return <div key={i} class="g-small"><UrlLink url={e.url}>{e.label ?? e.url}</UrlLink></div>;
          case "file": return <div key={i}><FileRef path={e.path} line={e.line} text={e.label ?? undefined} /></div>;
          case "text": return <div key={i}>{e.label ? <div class="d-sub">{e.label}</div> : null}<pre class="d-pre">{e.text}</pre></div>;
          case "image": {
            const url = host.imageUrl(e.src);
            return <figure key={i} style={{ margin: 0 }}>{url ? <img class="g-img" src={url} alt={e.label ?? e.src} loading="lazy" style={{ maxHeight: "260px", width: "auto" }} /> : <span class="g-mono g-small d-q">{e.src}</span>}{e.label ? <figcaption class="d-sub">{e.label}</figcaption> : null}</figure>;
          }
        }
      })}
    </div>
  );
}

function CheckBody({ check }: { check: Check }) {
  const facts = [check.by ? "by " + check.by : null, check.method, check.run, check.at].filter(Boolean).join(" · ");
  return (
    <div class="d-col" style={{ gap: "6px" }}>
      {facts ? <div class="d-sub">{facts}</div> : null}
      {check.needs ? <div class="g-small"><strong class="c-warn">Needs you: </strong>{check.needs}</div> : null}
      {check.note ? <Markdown text={check.note} /> : null}
      <EvidenceList items={check.evidence} />
    </div>
  );
}

export function Acceptance({ props }: { props: Props }) {
  const read = useMemo(() => readAcceptance(props.criteria, props.columns), [props.criteria, props.columns]);
  const [open, setOpen] = useState<string | null>(null);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const r = read.report;
  const v = acceptanceVerdict(r);
  const toggle = (key: string) => setOpen(open === key ? null : key);
  return (
    <div class="d-col">
      <Style />
      <Head title={r.title ?? "Acceptance"} sub={verdictLine(v)} actions={<Pill tone={v.tone}>{v.headline}</Pill>} />
      {v.needsYou.length > 0 ? <div class="d-box"><strong class="g-small">Needs you</strong><ul class="d-rows">{v.needsYou.map((n, i) => <li key={i} class="g-small">{n.what}</li>)}</ul></div> : null}
      {r.columns.length > 0 ? (
        <div class="d-tablewrap"><table class="d-table">
          <thead><tr><th>Criterion</th>{r.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{r.criteria.map((c) => (
            <tr key={c.index}>
              <td>{c.name}{c.required ? null : <span class="d-q"> · optional</span>}</td>
              {(c.cells ?? []).map((cell, k) => {
                const key = c.index + ":" + k;
                return <td key={k}><button type="button" class="g-quiet" aria-expanded={open === key} aria-label={c.name + " · " + r.columns[k] + ": " + checkLabel(cell)} onClick={() => toggle(key)}><Dot tone={A_TONE[cell.status]} />{checkLabel(cell)}</button>{open === key ? <CheckBody check={cell} /> : null}</td>;
              })}
            </tr>
          ))}</tbody>
        </table></div>
      ) : (
        <ul class="d-rows d-gap">{r.criteria.map((c) => {
          const key = String(c.index);
          return (
            <li key={key} class={cn("d-box", isCellGap(c.own) && c.required && c.own.status !== "claimed" && c.own.status !== "untested" && "bad")}>
              <button type="button" class="d-row" style={{ border: 0, background: "none", padding: 0, cursor: "pointer", textAlign: "left", color: "inherit", width: "100%" }} aria-expanded={open === key} onClick={() => toggle(key)}>
                <Dot tone={A_TONE[c.own.status]} /><span class="d-grow">{c.name}{c.required ? null : <span class="d-q"> · optional</span>}</span><Pill tone={A_TONE[c.own.status]}>{c.own.given ?? STATUS_LABEL[c.own.status]}</Pill>
              </button>
              {open === key || c.own.needs ? <CheckBody check={c.own} /> : null}
            </li>
          );
        })}</ul>
      )}
    </div>
  );
}

export function Compare({ props }: { props: Props }) {
  const host = useHost();
  const read = useMemo(() => readCompare(props.images), [props.images]);
  const [mode, setMode] = useState<"side" | "blend">("side");
  const [mix, setMix] = useState(50);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const [ref, ...rest] = read.images;
  if (ref === undefined) return <ErrorLine message="Compare needs at least one image" />;
  const warnings = rest.map((c) => conditionsWarning(conditionDifferences(ref, c), ref.label, c.label)).filter((w): w is string => w !== null);
  const pane = (img: typeof ref, style?: Record<string, string | number>) => {
    const url = host.imageUrl(img.src);
    return url ? <img class="g-img" src={url} alt={img.label} style={{ width: "100%", ...style }} /> : <div class="d-box g-mono g-small d-q" style={style}>{img.src}</div>;
  };
  const second = rest[0];
  return (
    <div class="d-col">
      <Style />
      <Head title="Compare" sub={read.images.map((i) => i.label).join(" vs ")} actions={second && rest.length === 1 ? <Seg<"side" | "blend"> label="View" value={mode} onChange={(m) => setMode(m)} options={[["side", "Side by side"], ["blend", "Blend"]]} /> : null} />
      {warnings.map((w, i) => <div key={i} class="d-box g-small c-warn">{w}</div>)}
      {mode === "blend" && second ? (
        <div class="d-col">
          <div style={{ position: "relative" }}>{pane(ref)}<div style={{ position: "absolute", inset: 0, opacity: mix / 100 }}>{pane(second)}</div></div>
          <label class="d-row d-sub">{ref.label}<input type="range" min={0} max={100} value={mix} class="d-grow" aria-label="Blend" onInput={(e) => setMix(Number((e.currentTarget as HTMLInputElement).value))} />{second.label}</label>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${read.images.length}, minmax(0,1fr))`, gap: "10px" }}>
          {read.images.map((img, i) => (
            <figure key={i} class="d-col" style={{ margin: 0, gap: "4px" }}>
              {pane(img)}
              <figcaption class="d-col" style={{ gap: "2px" }}><strong class="g-small">{img.label}</strong>{img.note ? <span class="d-sub">{img.note}</span> : null}{img.meta.length > 0 ? <span class="d-sub">{img.meta.map(([k, v]) => k + ": " + v).join(" · ")}</span> : null}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

export function Transcript({ props }: { props: Props }) {
  const host = useHost();
  const read = useMemo(() => readTracks(props.tracks), [props.tracks]);
  const analysis = useMemo(() => (read.ok ? analyse(read.tracks) : null), [read]);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const audio = optionalText(props.audio);
  const audioUrl = audio === null ? null : host.imageUrl(audio);
  const ref = read.tracks[0]!;
  return (
    <div class="d-col">
      <Style />
      <Head title="Transcript" sub={read.tracks.map((t) => t.name).join(" vs ")} actions={analysis?.comparisons.map((c) => <Pill key={c.track} tone={c.wer === null ? "neutral" : c.wer === 0 ? "good" : c.wer < 0.15 ? "warn" : "bad"}>{read.tracks[c.track]?.name}: WER {c.wer === null ? "–" : formatWer(c.wer)}</Pill>)} />
      {audioUrl ? <audio controls src={audioUrl} style={{ width: "100%" }} /> : null}
      {analysis === null ? (
        <p class="g-small" style={{ margin: 0 }}>{ref.words.map((w) => w.text).join(" ")}</p>
      ) : (
        <>
          {analysis.comparisons.map((c) => <div key={c.track} class="d-sub">{read.tracks[c.track]?.name}: {countsText(c.counts)}</div>)}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 4px" }}>
            {columns(analysis).map((col, i) => {
              const refWord = col.ref === null ? null : analysis.refTokens[col.ref];
              return (
                <div key={i} class="d-col" style={{ gap: "2px", padding: "2px 4px", borderRadius: "4px", background: col.ref === null || analysis.comparisons.some((c) => col.ref !== null && c.refStatus[col.ref] !== "ok") ? "var(--g-elev)" : undefined }}>
                  <span class={col.ref === null ? "d-q" : analysis.comparisons.some((c) => c.refStatus[col.ref!] === "del") ? "c-bad" : undefined}>{refWord ? analysis.reference.words.slice(refWord.from, refWord.to + 1).map((w) => w.text).join(" ") : "·"}</span>
                  {col.hyp.map((ws, h) => {
                    const cmp = analysis.comparisons[h]!;
                    const words = read.tracks[cmp.track]!.words;
                    return <span key={h} class={cn("g-small", ws.some((w) => cmp.hypStatus[w] === "ins") ? "c-warn" : ws.some((w) => cmp.hypStatus[w] === "sub") ? "c-bad" : "d-q")}>{ws.length === 0 ? "–" : ws.map((w) => words[w]?.text).join(" ")}</span>;
                  })}
                </div>
              );
            })}
          </div>
          {analysis.regions.length > 0 ? <ul class="d-rows">{analysis.regions.map((g, i) => <li key={i} class="g-small">{g.start === null ? null : <span class="d-num">{formatClock(g.start)} </span>}{describeRegion(g)}</li>)}</ul> : null}
        </>
      )}
    </div>
  );
}

const S_TONE: Readonly<Record<StageStatus, DevTone>> = { done: "good", failed: "bad", running: "info", pending: "neutral", skipped: "neutral", unknown: "warn" };

export function Provenance({ props }: { props: Props }) {
  const read = useMemo(() => readProvenance(props.stages, props.expected), [props.stages, props.expected]);
  if (!read.ok) return <ErrorLine message={read.error} />;
  const p = read.provenance;
  return (
    <div class="d-col">
      <Style />
      <Head title="Provenance" sub={p.stages.length + " stages" + (p.totalMs === null ? "" : " · " + formatMs(p.totalMs))} actions={<Pill tone={p.verdict.tone}>{p.verdict.title}</Pill>} />
      {p.verdict.lines.length > 0 ? <ul class="d-rows">{p.verdict.lines.map((l, i) => <li key={i} class={cn("g-small", l.tone === "bad" ? "c-bad" : l.tone === "warn" ? "c-warn" : undefined)}>{l.text}</li>)}</ul> : null}
      {p.expected.length > 0 ? <div class="d-sub">Expected: {p.expected.map((f) => f.label + " " + f.short).join(" · ")}</div> : null}
      <ol class="d-rows d-gap">{p.stages.map((s, i) => (
        <li key={i} class={cn("d-box", s.status === "failed" && "bad")}>
          <div class="d-row"><Dot tone={S_TONE[s.status]} /><strong class="d-grow">{s.name}</strong>
            <span class="d-num">{[s.at === null ? s.timeText : new Date(s.at).toISOString().replace("T", " ").slice(0, 16) + "Z", s.ms === null ? null : formatMs(s.ms)].filter(Boolean).join(" · ")}</span>
            <Pill tone={S_TONE[s.status]}>{s.receipt === "receipt" ? STAGE_STATUS_LABEL[s.status] : RECEIPT_LABEL[s.receipt]}</Pill></div>
          {s.facts.length > 0 ? <div class="d-row">{s.facts.map((f) => <span key={f.key} class={cn("g-pill", f.check ? "p-bad" : f.confirmed ? "p-good" : undefined)} title={f.value}>{f.label} {f.short}</span>)}</div> : null}
          {s.note ? <div class="d-sub">{s.note}</div> : null}
          {s.detail ? <Markdown text={s.detail} /> : null}
          <EvidenceList items={s.evidence} />
        </li>
      ))}</ol>
    </div>
  );
}