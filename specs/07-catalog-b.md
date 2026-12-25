# 07-catalog-b

Status: [x] spec  [x] plan  [x] code  [x] verify  [x] close

Dev/Project/Manage/Evidence components plus their domain parsers (junit, coverage, findings, logs, stack traces, benchmarks…). Project components read git through bridge RPC using fixed argv.

## Done
- Parsers + Load formats (7def00e); widgets chunk (e5444a3).
- dev chunk (9bf0f7f): Tests Json Logs StackTrace Findings Coverage Dependencies Pipeline Benchmark Waterfall Treemap on a shared dev kit.
- manage chunk (020fa4a): Board Roadmap Status Plan Decision Estimate.
- evidence chunk (cf3398c): Acceptance Compare Transcript Provenance (Compare without pixel diff, Transcript without timeline).
- project chunk (1d9e43f): Changes Commits PullRequest Environments via read-only git.changes/commits/pr/environments; Threads shows "not available in Keel".
- Plan/Findings/Decision comments and edits go through useItemFeedback.
- Keel's host only offers bash, so git ops use constant argv and check operands against an allowlist (no execFile).

## Live check (2026-12-25, Keel at :8787, entry.mjs imported in a new tab)
- Changes (real bridge, clean tree: 0 files), Tests, Findings, Plan, Decision rendered with no error lines.
- .scratch/e2e/phase7-{changes,tests,findings,plan,decision}.png
