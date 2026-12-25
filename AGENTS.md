# keel-genui — agent guide

Generative UI plugin for **Keel** (keel-agent ≥0.138, plugin apiVersion 2). Agents answer with ````kui```` fenced blocks written in a compact DSL; Keel renders them inline as live, interactive cards whose buttons can run real tools.

## Commands (run before every commit; all must exit 0)
1. `npm run typecheck`
2. `npm test`            (vitest; single package: `npm test -- packages/lang`)
3. `npm run build`       (esbuild → `plugin/client/entry.mjs`, `plugin/index.mjs`)
4. `npm run verify`      (golden corpus + probe sweep over `gallery/**/*.kui`)

## Layout
| Path | Owner | Notes |
|---|---|---|
| `packages/lang/` | lang agent | lexer, parser, validate, evaluate, streaming, probe. Pure TS, **no DOM, no Node APIs** |
| `packages/catalog/` | catalog agent | component signatures (single source → prompt + validator) |
| `packages/react/` | ui agent | React renderers per component + runtime contexts |
| `packages/bridge/` | bridge agent | Query/Mutation runtime, tool allowlist, confirmations |
| `plugin/` | integrator | Keel manifest, server `index.mjs`, client `entry.mjs` (build output + glue) |
| `gallery/` | everyone | one `.kui` example per component variant = tests + docs + prompt examples |
| `specs/` | orchestrator | one spec per feature; status checklist at top |
| `.references/` | read-only | upstream sources (git-ignored). Never import from here; copy + attribute |

## Rules
- ✅ Always: write/extend tests with the change; keep `gallery/` examples compiling; attribute ported code (`// Ported from ComicBit/bb-plugin-genui (Apache-2.0)`).
- ⚠️ Ask first (via orchestrator): new runtime dependency, grammar changes, anything touching the tool allowlist or confirmation policy.
- 🚫 Never: `eval`/`new Function` in the interpreter; network calls from `packages/lang`; edit files outside your owned paths; edit `.references/`; weaken a failing test to pass.

## Done means
Spec checklist ticked, commands 1–4 green in your worktree, one focused commit, short report: what changed, commands run with results, anything skipped and why.
