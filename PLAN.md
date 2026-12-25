# keel-genui — implementation plan

## Goal
Agents in Keel reply with ````ui```` blocks written in the genui DSL. Cards render inline while the reply streams, react locally through `$state`, and **buttons do real work**: they send answers back and call Keel/MCP tools through `Query` / `Mutation` / `Run` with no model round-trip.

## Decisions (2026-12-25)
| Topic | Decision | Why |
|---|---|---|
| Fence tag | `ui` | Same as genui: upstream prompts, gallery and agent habits carry over |
| Scope | Full genui catalog: tiers A + B + C (3D Scene/Shader, Map, ImageSearch, sandboxed `app` blocks) | Feature-rich v1 |
| Tool calls | Host-native tools only (shell, files, git, HTTP via `host.bash/fs/scm/fetch`), no confirm step | Plugin API cannot call MCP/Keel agent tools; no duplicate MCP processes, no Keel patches (must stay publishable) |
| Arguments | Positional **and** named | Avoids OpenUI's whole-block failure on named args |
| UI runtime | Preact via `preact/compat` alias, React-compatible components | ~10 KB vs ~140 KB for react-dom; fall back to React only if a real incompatibility shows up |
| Heavy deps | three.js, Leaflet-class map, GLSL parser loaded as **lazy chunks** | Base bundle stays small; cost paid only when a block uses them |
| Instructions | Short always-on reference on the `ui_check` tool; full signatures/examples behind `ui_examples` | Keep the per-session prompt budget ≤ 4k tokens |

## Verified host facts (Keel 0.138.0)
| Need | Keel mechanism | Consequence |
|---|---|---|
| Render fences | manifest `renderers:["ui"]` + `client/entry.mjs` `default.renderers.ui(code, ctx)` → HTMLElement | Lazy-loaded; renderer re-invoked on every code change while streaming |
| Identity | ctx = `{pluginId, send, onData}`; element mounts inside `[data-msg-id]` | State lives in a module-level store keyed by `msgId:fenceIndex`, resolved after mount |
| Browser ↔ server | `ctx.send` → `plugin_message` → server `host.onClientMessage(msg, reply)` | One typed RPC channel for queries, mutations, files, git, web lookups |
| Teach the model | `host.registerAgentTool({promptSnippet, promptGuidelines})` | DSL reference rides on `ui_check` / `ui_examples` |
| Answer back | server `host.prompt` / `host.steer`; browser composer anchor `[data-pi-anchor="composer"]` | Send = prompt; Queue = draft into composer |
| Real tools | `host.bash`, `host.fs`, `host.scm`, `host.fetch` | `host.mcp` only lists/installs servers; no tool-call API exists for MCP or Keel agent tools |

## Language: genui core + data layer
- Keep genui grammar: `$state`, named args, expressions, arrows, templates, `Send/Set/Copy/OpenUrl/Queue/Other`.
- Add, as statements only:
  - `x = Query("tool", {args}, default, refresh?)`: reactive, re-runs when a `$state` it reads changes, exposes `.status` / `.data` / `.error`.
  - `x = Mutation("tool", {args})`: inert until `Run(x)`.
- Add actions `Run(ref)`, `Reset($a, …)`, `Do([a, b, …])` (sequential, stops on the first failed Mutation).
- The language package stays pure: no DOM, no Node, no network. It produces data-source descriptors; a `DataHost` interface executes them.

## Architecture
```
packages/lang     lexer · parser · validate · evaluate · streaming · probe   (pure TS)
packages/catalog  component signatures → validator + prompt text            (pure TS)
packages/ui       Preact renderers, runtime contexts, block store, theme   (browser)
packages/bridge   DataHost client (browser) + RPC handlers (server)
plugin/           manifest, server entry, client entry (build output + glue)
gallery/          one .ui example per component variant = tests + docs + prompt examples
```
Dependency direction: `lang ← catalog ← ui`, `lang ← bridge`; `plugin` wires them. Nothing imports upward.

## Phases (each has a spec in `specs/`)
| # | Phase | Depends | Exit gate |
|---|---|---|---|
| 0 | Scaffold: workspaces, TS, vitest, esbuild, manifest, install script, hello block in live Keel | — | block renders in Keel |
| 1 | Port genui `core/` → `packages/lang` + tests | 0 | ported tests green |
| 2 | Data layer: Query / Mutation / Run / Reset / Do | 1 | new + ported tests green |
| 3 | Catalog tier A (Layout, Content, Data, Inputs, actions) + block store + theme | 1 | gallery tier A renders |
| 4 | Bridge: RPC + host-native tool set (shell, files, git, http), Query cache/refetch | 2 | fake-tool suite green, live call works |
| 5 | Answers: Send / Queue / Other, answer sheet, supersession | 3 | unit + live |
| 6 | Agent tools `ui_check` / `ui_examples`, prompt budget measured | 2, 3 | ≤ 4k tokens, probes run |
| 7 | Catalog tier B (Dev, Project, Manage, Evidence) | 3, 4 | gallery tier B |
| 8 | Catalog tier C (3D Scene/Shader, Map, ImageSearch, `app` sandbox) as lazy chunks | 3, 4 | gallery tier C, base bundle size budget held |
| 9 | E2E in live Keel via agent-browser: scripted prompts, screenshots, fix loop | all | reviewer report |

Parallelism after phase 1: 2 ∥ 3; then 4 ∥ 5; 7 and 8 split by component group.

## Orchestration
- The orchestrator writes specs, briefs one subagent per phase in its own worktree, merges one branch at a time and re-runs every gate after each merge.
- A separate reviewer pass tries to prove each spec is **not** met, using commands rather than opinions.
- Commits follow the repo owner's style: `feat:` / `fix:` / `refactor:` / `docs:` / `chore:` prefix, a plain descriptive subject, and a short bulleted body for larger changes.

## Open items (deliberately deferred)
- **MCP / Keel agent tools from cards.** Keel 0.138's plugin API has no way to invoke them (`host.mcp` only lists, checks and installs). Rejected: spawning our own MCP clients (duplicate processes) and patching Keel (not publishable). Revisit after the plugin is published, ideally via an upstream `host.tools.call`. The `DataHost` interface already isolates this, so adding it later is a new dispatcher, not a redesign.
