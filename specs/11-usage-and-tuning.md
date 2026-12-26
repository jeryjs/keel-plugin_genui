# 11-usage-and-tuning

Status: [x] spec  [ ] plan  [ ] code  [ ] verify  [ ] close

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
(filled at close)
