// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/changes.tsx,
// commits.tsx, pullRequest.tsx, environments.tsx and threads.tsx. BB answered these from its
// own RPCs; here they read git through the bridge's read-only git.* ops (fixed argv), and
// Environments lists the repo's worktrees. Threads is BB-only and says so quietly.
import { useEffect, useState } from "preact/hooks";
import type { Value } from "@genui/lang";
import { useHost } from "../../host";
import { finiteNumber, list, optionalText, text, type Props } from "../../values";
import { Dot, FileRef, Head, Pill, plural, Style, UrlLink, type DevTone } from "../dev/kit";

type Load<T> = { state: "loading" } | { state: "error"; error: string } | { state: "ready"; data: T } | { state: "offline" };

/** One bridge query, re-run by refresh(). */
function useGit<T>(tool: string, args: Value): [Load<T>, () => void] {
  const host = useHost();
  const [load, setLoad] = useState<Load<T>>(host.data === null ? { state: "offline" } : { state: "loading" });
  const [tick, setTick] = useState(0);
  const key = JSON.stringify(args);
  useEffect(() => {
    const data = host.data;
    if (data === null) return;
    let live = true;
    setLoad({ state: "loading" });
    data.query(tool, args).then((d) => live && setLoad({ state: "ready", data: d as T }), (e: unknown) => live && setLoad({ state: "error", error: e instanceof Error ? e.message : String(e) }));
    return () => void (live = false);
  }, [tool, key, tick]);
  return [load, () => setTick((n) => n + 1)];
}

function Gate<T>({ load, title, children }: { load: Load<T>; title: string; children: (data: T) => preact.ComponentChildren }) {
  if (load.state === "ready") return <>{children(load.data)}</>;
  return (
    <div class="d-col">
      <Style />
      <Head title={title} />
      {load.state === "loading" ? <div class="g-pending" role="status" aria-label={"Loading " + title} />
        : <p class="g-small d-q" style={{ margin: 0 }}>{load.state === "offline" ? title + " reads git through Keel; it isn't available in this preview." : load.error}</p>}
    </div>
  );
}

const Refresh = ({ onClick }: { onClick(): void }) => <button type="button" class="g-quiet" onClick={onClick}>Refresh</button>;

interface ChangedFile { path: string; status: string; additions: number | null; deletions: number | null }
const STATUS_WORD: Readonly<Record<string, [string, DevTone]>> = { A: ["added", "good"], M: ["modified", "info"], D: ["deleted", "bad"], R: ["renamed", "info"], C: ["copied", "info"], "?": ["untracked", "warn"] };

export function Changes({ props }: { props: Props }) {
  const target = optionalText(props.target) ?? "uncommitted";
  const paths = list(props.paths).map(text).filter(Boolean);
  const [load, refresh] = useGit<{ files: ChangedFile[] }>("git.changes", { target, ...(paths.length > 0 ? { paths } : {}) });
  return (
    <Gate load={load} title="Changes">{({ files }) => {
      const add = files.reduce((n, f) => n + (f.additions ?? 0), 0);
      const del = files.reduce((n, f) => n + (f.deletions ?? 0), 0);
      return (
        <div class="d-col">
          <Style />
          <Head title="Changes" sub={[target === "uncommitted" ? "uncommitted" : target + "…HEAD", plural(files.length, "file"), "+" + add + " −" + del, paths.length > 0 ? "in " + paths.join(", ") : null].filter(Boolean).join(" · ")} actions={<Refresh onClick={refresh} />} />
          {files.length === 0 ? <p class="g-small d-q" style={{ margin: 0 }}>No changes.</p> : (
            <div class="d-tablewrap"><table class="d-table"><tbody>{files.map((f) => {
              const [word, tone] = STATUS_WORD[f.status] ?? ["changed", "neutral"];
              return (
                <tr key={f.path}>
                  <td><Dot tone={tone} /></td>
                  <td>{f.status === "D" ? <span class="g-mono g-small d-q">{f.path}</span> : <FileRef path={f.path} />}</td>
                  <td class="d-sub">{word}</td>
                  <td class="r">{f.additions === null ? (f.status === "?" ? "new" : "binary") : <><span class="c-good">+{f.additions}</span> <span class="c-bad">−{f.deletions}</span></>}</td>
                </tr>
              );
            })}</tbody></table></div>
          )}
        </div>
      );
    }}</Gate>
  );
}

interface Commit { sha: string; author: string; date: string; subject: string }

export function Commits({ props }: { props: Props }) {
  const limit = finiteNumber(props.limit) ?? 20;
  const [load, refresh] = useGit<Commit[]>("git.commits", { limit });
  return (
    <Gate load={load} title="Commits">{(commits) => (
      <div class="d-col">
        <Style />
        <Head title="Commits" sub={plural(commits.length, "commit")} actions={<Refresh onClick={refresh} />} />
        <ul class="d-rows d-gap">{commits.map((c) => (
          <li key={c.sha} class="d-row"><span class="g-mono g-small d-q">{c.sha.slice(0, 7)}</span><span class="d-grow">{c.subject}</span><span class="d-num">{c.author} · {c.date.slice(0, 10)}</span></li>
        ))}</ul>
      </div>
    )}</Gate>
  );
}

interface Pr { number: number; title: string; state: string; url: string; isDraft: boolean; headRefName: string; baseRefName: string; additions: number; deletions: number; changedFiles: number; reviewDecision: string | null; author?: { login?: string }; statusCheckRollup?: { name?: string; context?: string; conclusion?: string | null; status?: string; state?: string }[] }

export function PullRequest() {
  const [load, refresh] = useGit<{ available: true; pr: Pr } | { available: false; reason: string }>("git.pr", {});
  return (
    <Gate load={load} title="Pull request">{(answer) => {
      if (!answer.available) return <div class="d-col"><Style /><Head title="Pull request" actions={<Refresh onClick={refresh} />} /><p class="g-small d-q" style={{ margin: 0 }}>No pull request for this branch ({answer.reason}). PullRequest needs the GitHub CLI (gh) signed in.</p></div>;
      const pr = answer.pr;
      const checks = pr.statusCheckRollup ?? [];
      const verdict = (c: NonNullable<Pr["statusCheckRollup"]>[number]) => (c.conclusion ?? c.state ?? c.status ?? "").toLowerCase();
      const failed = checks.filter((c) => ["failure", "error", "timed_out", "cancelled"].includes(verdict(c))).length;
      const pending = checks.filter((c) => ["", "pending", "in_progress", "queued", "expected"].includes(verdict(c))).length;
      const stateTone: DevTone = pr.state === "MERGED" ? "info" : pr.state === "CLOSED" ? "bad" : pr.isDraft ? "neutral" : "good";
      return (
        <div class="d-col">
          <Style />
          <Head title={<UrlLink url={pr.url}>#{pr.number} {pr.title}</UrlLink>} sub={[pr.author?.login, pr.headRefName + " → " + pr.baseRefName, plural(pr.changedFiles, "file") + " +" + pr.additions + " −" + pr.deletions].filter(Boolean).join(" · ")}
            actions={<><Pill tone={stateTone}>{pr.isDraft && pr.state === "OPEN" ? "draft" : pr.state.toLowerCase()}</Pill>{pr.reviewDecision ? <Pill tone={pr.reviewDecision === "APPROVED" ? "good" : pr.reviewDecision === "CHANGES_REQUESTED" ? "bad" : "warn"}>{pr.reviewDecision.toLowerCase().replace(/_/g, " ")}</Pill> : null}<Refresh onClick={refresh} /></>} />
          {checks.length > 0 ? <div class="d-sub">{plural(checks.length, "check")}{failed > 0 ? " · " + failed + " failed" : ""}{pending > 0 ? " · " + pending + " pending" : ""}</div> : null}
          {checks.length > 0 ? <ul class="d-rows">{checks.map((c, i) => { const v = verdict(c); return <li key={i} class="d-row g-small"><Dot tone={v === "success" ? "good" : ["failure", "error", "timed_out", "cancelled"].includes(v) ? "bad" : v === "skipped" || v === "neutral" ? "neutral" : "warn"} /><span class="d-grow">{c.name ?? c.context}</span><span class="d-num">{v || "pending"}</span></li>; })}</ul> : null}
        </div>
      );
    }}</Gate>
  );
}

interface Worktree { path: string; head: string | null; branch: string | null; detached: boolean; bare: boolean }

export function Environments() {
  const [load, refresh] = useGit<Worktree[]>("git.environments", {});
  return (
    <Gate load={load} title="Environments">{(trees) => (
      <div class="d-col">
        <Style />
        <Head title="Environments" sub={plural(trees.length, "worktree")} actions={<Refresh onClick={refresh} />} />
        <ul class="d-rows d-gap">{trees.map((t, i) => (
          <li key={t.path} class="d-box">
            <div class="d-row"><Dot tone={i === 0 ? "good" : "info"} /><strong class="d-grow">{t.branch ?? (t.detached ? "detached HEAD" : t.bare ? "bare" : "?")}</strong>{i === 0 ? <Pill>main worktree</Pill> : null}</div>
            <div class="d-row d-sub"><span class="g-mono">{t.path}</span>{t.head ? <span class="g-mono">{t.head.slice(0, 7)}</span> : null}</div>
          </li>
        ))}</ul>
      </div>
    )}</Gate>
  );
}

export function Threads() {
  return <p class="g-small g-dim" style={{ margin: 0 }}>Threads lists BB's conversation threads; it isn't available in Keel.</p>;
}
