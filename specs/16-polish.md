# 16 · Final polish

Status
- [x] Usage mining (Part 1.1): findings below
- [x] Recurring classes fixed (Part 1.2): fixes.ts + repairs-corpus tests
- [x] Error callout (Part 1.3)
- [x] CSS polish (Part 2)
- [x] Live check, both themes
- [x] Release v0.2.0

## Usage findings

Scanned ~/.pi/agent/sessions, ~/.keel/keel-sessions, ~/.keel/subagent-runs and ~/.keel/universal-sessions (the universal-session files hold no messages): 529 files, **95 unique reply blocks** (94 ui, 1 app). Only assistant text was mined; fences quoted in system prompts, tool results and reasoning are excluded. Script: .scratch/p16/mine.mjs.

| Class | Blocks | Before | Now |
|---|---|---|---|
| String literal broken across lines (long Table cell) | 1 | compile error | auto-fixed: joined as \n |
| `${x}` outside backticks (`Metric("n", ${$n})`) | 1 | compile error | auto-fixed: read as a template |
| Block-bodied arrow with const/return | 1 | misleading "expected `:` after the object key" | still fails, but the first error now names the cause |
| `.sort()` / `localeCompare` | 1 | precise message | unchanged: no sorting in the DSL |
| Input with no $state (Radio) | 1 | compile error | already auto-fixed |
| Math.x / .replaceAll / String(x) | 2 | compile error | already auto-fixed |
| Tabs label/panel count mismatch | 1 | rendered short | already auto-fixed |
| Unknown components or methods | 0 | n/a | n/a |
| Malformed fences (bare \`\`\` + ui, \`\`\`UI, trailing text, nested) | 0 | n/a | every hit was prose about fences, not a reply block |

Before phase 16, 7 blocks failed the eager compile. 5 now render via render-time fixes, and 2 still fail, each with a precise first error.

The raw-source List card is not in any stored history (likely a deleted chat or an unsaved stream), so it could not be reproduced. The fence wording is tightened in the reference instead.

## Error display
Compile and eval errors show as a compact callout: an icon, the first error, and "+N more" in a collapsed details. The full source stays behind the `</>` toggle, and no error is ever dropped.

## Budget
Code highlighting and the rare-input CSS (Rating, Swatches, EditableTable cells) ship with their lazy chunks, which frees ~1 KB of eager load (150.2 → 149.2 KB).

## Live check (Keel, new agent-browser tab, plugin rescanned, Plugin page only)
- Dark (flow-ink): .scratch/e2e/phase16-{decision,metric,table,tabs,steps,button,form,callout,chart,map,followups,error}-dark.png; sheets phase16-sheet-dark.jpg, phase16-sheet2-dark.jpg.
- Light (flow-light CSS overlaid in that tab only, background verified #ffffff): phase16-*-light.png; sheet phase16-sheet-light.jpg.
- Error callout: first error + "+2 more" collapsed, full text via the source toggle, in both themes; Keel's composer untouched.
- Before: .scratch/e2e/phase15-01-cards.png, phase7-decision.png, phase8b-decision.jpg.
