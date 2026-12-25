# 10-repair-and-tools

Status: [x] spec  [ ] plan  [ ] code  [ ] verify  [ ] close

Owner requests after the phase 9 e2e: lighter tool surface by default, cards that survive common model slips, and no silently dropped errors.

## 1. Optional agent tools (settings)
| Key | Type | Default | Effect |
|---|---|---|---|
| `checkTool` | boolean | `false` | On: `ui_check` is registered. |
| `examplesTool` | boolean | `true` | On: `ui_examples` is registered. |

- The always-on reference (`promptGuidelines`, `instructions=always`) rides on whichever tool is registered, `ui_examples` preferred.
- Both off + `instructions=always`: a minimal `ui_examples` is registered anyway so the reference still reaches the model (stated in the setting hint).
- `instructions=off` still removes every tool. `/genui` works in every combination.
- Tests cover every combination (instructions × checkTool × examplesTool).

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
typecheck, test, build, verify; first load ≤ 150 KB (budget never raised; rare code goes to lazy chunks). Live (new agent-browser tab, Plugin page): playground Decision with object options and no criteria auto-fixes and renders; toggling checkTool/examplesTool updates Keel's tool list. Screenshots in .scratch/e2e/phase10-*.png.
