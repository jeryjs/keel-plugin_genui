# 10-repair-and-tools

Status: [x] spec  [x] plan  [x] code  [x] verify  [x] close

Owner requests after the phase 9 e2e: lighter tool surface by default, cards that survive common model slips, and no silently dropped errors.

## 1. Optional ui_check (setting)
| Key | Type | Default | Effect |
|---|---|---|---|
| `checkTool` | boolean | `false` | On: `ui_check` is registered. |

- `ui_examples` is always registered (no setting) and carries the always-on reference (`promptGuidelines`, `instructions=always`).
- `instructions=off` still removes every tool. `/genui` works in every combination.
- Tests cover checkTool on/off × instructions always/command/off.

## 2. Eager repairs at render time (packages/lang, no model call)
Deterministic, safe fixes, each reported as a `warning` diagnostic starting `auto-fixed:`:
1. object where a list is expected → wrapped in a list;
2. single item where a list is expected → wrapped;
3. missing required list param with an obvious alias (Decision `criteria` from the options' score keys);
4. string number where a number is expected → coerced;
5. unknown named arg matching a param case-insensitively → mapped.

Nothing beyond these. One test per repair. Cards show a subtle, collapsed "auto-fixed" footnote listing the warnings.

## 3. Auto-repair (pattern ported from paseo-plugin-genui)
Setting `autoRepair`: boolean, default `true`. A finished block (fence complete, reply done) that still has errors after the eager fixes asks the model once to resend a corrected block, with the exact diagnostics. Same path as /genui: host.prompt, falling back to the compose push. Never while streaming, never twice per block, never for blocks in reasoning or older replies. Attempts are recorded in the block store. Covered by unit tests with a fake host.

## 4. No silent drops
packages/ui/src/block.tsx shows evaluation errors not tied to a node inline under the rendered roots (compact), not only when nothing rendered. Test: one good part + one broken part shows both.

## Gates
typecheck, test, build, verify; first load ≤ 150 KB (budget never raised; rare code goes to lazy chunks). Live (new agent-browser tab, Plugin page): playground Decision with object options and no criteria auto-fixes and renders; toggling checkTool updates Keel's tool list. Screenshots in .scratch/e2e/phase10-*.png.

## Live results (Keel 0.138, KEEL engine)
- `checkTool` on: Keel lists `ui_check` and `ui_examples`. Off: only `ui_examples`, which always carries the reference.
- Auto-repair: a Pomodoro card with two errors got exactly one repair request and came back clean.
- KEEL emits `run_end` before saving the final message, so repair reads the run's own `message_delta` text.
- Render-time fixes cover the owner's real Decision slip (object options keyed by name, no criteria) and report each fix as an `auto-fixed:` warning. Nothing is dropped silently: unknown components, failed renders and leftover errors all show in the card.
