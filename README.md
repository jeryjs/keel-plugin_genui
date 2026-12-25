# keel-genui

Generative UI plugin for **Keel** (keel-agent ≥0.138, plugin apiVersion 2). Agents answer with ````ui```` fenced blocks written in a compact DSL; Keel renders them inline as live, interactive cards whose buttons can run real tools.

## Layout
| Path | Notes |
|---|---|
| `packages/lang/` | lexer, parser, validate, evaluate, streaming, probe (pure TS) |
| `packages/catalog/` | component signatures (single source → prompt + validator) |
| `packages/ui/` | Preact renderers per component, runtime contexts, block store |
| `packages/bridge/` | Query/Mutation runtime, tool allowlist, confirmations |
| `plugin/` | Keel manifest, server `index.mjs`, client `entry.mjs` |
| `gallery/` | one `.ui` example per component variant |
| `specs/` | one spec per feature |

See `AGENTS.md` for contribution rules and `PLAN.md` for architecture and phase history.

## Development
```sh
npm run typecheck
npm test
npm run build
npm run verify
```

## Attribution
Copyright 2026 jeryjs

This product includes software ported from bb-plugin-genui
(https://github.com/ComicBit/bb-plugin-genui), licensed under the
Apache License, Version 2.0. Ported files carry the header
"// Ported from ComicBit/bb-plugin-genui (Apache-2.0)", with ", modified"
where the logic was changed.
