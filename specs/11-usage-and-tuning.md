# 11-usage-and-tuning

Status: [x] spec  [x] plan  [x] code  [x] verify  [x] close

No usage data exists yet (KEEL-engine test chats were ephemeral), so we can't tell how often agents reach for a card. This phase measures it, builds an eval, and tunes the always-on guidance against it.

## 1. Usage telemetry (server)
On every `run_end`, record one entry for the finished reply. The text comes from repair.ts's `message_delta` reconstruction (`run_end.text` is stale on KEEL), shared rather than duplicated.

| Field | Meaning |
|---|---|
| `t` | time (ms) |
| `conv` | hashed conversation id |
| `engine` | engine from the run event, else `unknown` |
| `chars` | reply length |
| `blocks` | `ui` / `app` block counts |
| `components` | component name → count across ui blocks |
| `perBlock` | per ui block: `clean` (compiles with no errors), `fixes` (auto-fix warnings), `repair` (a repair was asked) |
| `flag` | no block, and the reply has a markdown table, a numbered list of 4+ items, 3+ fences of tool output, or more than 1,500 chars |
| `preview` | first 120 chars, only on flagged replies |

- Plugin storage, last 2,000 replies kept.
- Setting `usageStats` (boolean, default true); off records nothing.
- Metrics only; no reply text except the flagged preview.

## 2. Usage tab
- A lazy chunk on the Plugin page next to Gallery and Playground, deep link `#ui-usage`.
- Data over the bridge with `op:"usage"` (`clear: true` clears it).
- Shows card rate (overall and last 7 days), top components, clean-compile rate, auto-fix and repair counts, flagged replies, and a Clear button.

## 3. Eval set
- `eval/prompts.json`: about 20 everyday prompts that never mention UI, each labelled `card` or `none`, grouped by class.
- `scripts/eval.mjs <usage.json> [--since <ms>] [--label <text>]` matches entries to prompts in order and reports card rate on `card` prompts and false-card rate on `none` prompts, per class.

## 4. Baseline run
"DeepSeek, pi, /genui": TokenHarbor DeepSeek on the pi engine in a fresh chat in this repo. Each prompt is sent once, ending "answer only, don't edit files". Afterwards `git status`, and revert anything the chat changed.

## 5. Tuning
- Revise packages/catalog/src/reference.ts so cards are the default for the shapes the baseline misses.
- Keep the "no card for short answers" rule.
- Add 1–2 compact code-work examples if the budget allows.
- Re-run in a fresh chat. Keep the change only if card coverage rises without more false cards.

## Gates
- typecheck, test, build, verify
- First load ≤ 150 KB (the Usage tab is a lazy chunk)
- Always-on prompt ≤ 4,000 tokens
- Neither budget raised
- Tests: recording, flag heuristic, 2,000 cap, setting, scorer
- Screenshots: .scratch/e2e/phase11-*.png

## Results
Runs: DeepSeek V4.1 Flash (TokenHarbor), pi engine, /genui, 22 prompts, each sent once. Both runs were split across two chats because the Keel tab crashed mid-run (heap ~20 MB, the renderer is not implicated). The scorer joins the chats with `--conv a,b`. The chats changed no files.

| Class | Expect | DeepSeek, pi, /genui (baseline) | DeepSeek, pi, /genui (tuned) |
|---|---|---|---|
| debugging | card | 2/2 | 2/2 |
| comparing libraries | card | 2/2 | 2/2 |
| explaining code | card | 2/2 | 2/2 |
| git | card | 2/2 | 2/2 |
| test results | card | 2/2 | 1/2 |
| planning a feature | card | 2/2 | 2/2 |
| config change | card | 2/2 | 2/2 |
| performance | card | 2/2 | 2/2 |
| dependencies | card | 2/2 | 2/2 |
| quick fact | none | 1/2 | 0/2 |
| yes/no | none | 0/2 | 0/2 |
| **card rate** (card prompts) | card | 100% (18/18) | 94% (17/18) |
| **false-card rate** (none prompts) | none | 25% (1/4) | 0% (0/4) |

- Tuned guidance: short-answer rule names one-fact questions, plus a live git.status example. False cards went 1/4 → 0/4, but coverage went 18/18 → 17/18 (tests-run answered "65 passed" in one sentence, which the existing passing-tests rule allows). The keep rule needs coverage to rise, so it was **reverted**; the diff is kept for review.
- The baseline was already at 18/18, so coverage could not rise on this set.
- Auto-repair on pi: `host.prompt` returned ok for deps-add's broken Decision, but no `[genui]` turn reached the session. The stale `answering` flag then marked the next real reply as a repair reply. Open.
- Bundle 149.5 KB first load (Usage tab: lazy 3.5 KB chunk); always-on prompt 2,221 tokens (unchanged).
