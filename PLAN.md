# keel-genui — implementation plan

## Goal
Agents in Keel reply with ````kui```` blocks (genui-family DSL). Cards render inline while streaming, react locally (`$state`), and **buttons do real work**: send answers back, and run allow-listed tools via `Query`/`Mutation`/`Run`, without a model round-trip.

## Verified host facts (Keel 0.138.0)
| Need | Keel mechanism | Consequence |
|---|---|---|
| Render fences | manifest `renderers:["kui"]` + `client/entry.mjs` `default.renderers.kui(code, ctx)` → HTMLElement | Lazy-loaded; renderer re-invoked on every code change (streaming) |
| Identity | ctx = `{pluginId, send, onData}` only; element mounts inside `[data-msg-id]` | Key state by `msgId + fenceIndex` read after mount; module-level store survives re-invocations |
| Browser→server | `ctx.send(payload)` → `plugin_message` → server `host.onMessage/onClientMessage(reply)` | RPC for Query/Mutation and file reads |
| Teach the model | `host.registerAgentTool({promptSnippet, promptGuidelines})` | DSL reference rides on `kui_check` / `kui_examples` tools |
| Answer back | server `host.prompt(convId,text)` / `host.steer`; browser composer anchor `[data-pi-anchor="composer"]` | Send = prompt; Queue = insert into composer |
| Real tools | server `host.mcp.*`, `host.bash`, plugin's own registered tools | Bridge dispatches allow-listed names only |

## Language: kui (genui core + OpenUI data layer)
- Keep genui grammar verbatim: `$state`, named args, expressions, arrows, templates, `Send/Set/Copy/OpenUrl/Queue/Other`.
- Add:
  - `name = Query("tool", {args}, default, refresh?)` — reactive; re-runs when referenced `$state` changes; exposes `.status/.data/.error`.
  - `name = Mutation("tool", {args})` — inert until `Run(name)`.
  - Actions `Run(ref)`, `Reset($a,…)`, sequencing `Do([a, b, c])` (stop on first failed Mutation).
- Positional **and** named args (fixes OpenUI's #1 failure mode).

## Safety model
- Tools callable from a card = explicit allowlist in plugin settings (defaults: read-only git/fs/project tools).
- Query: allowed tools only, results size-capped, timeout.
- Mutation: allowed tools only **and** inline confirm on the card showing tool + resolved args; server re-validates (args came from the model).
- No `eval`; interpreter step limits; file reads confined to cwd + plugin data dir.

## Phases (each = spec in `specs/`, owned by one subagent, own worktree)
| # | Phase | Owner | Depends | Exit gate |
|---|---|---|---|---|
| 0 | Scaffold: npm workspaces, TS, vitest, esbuild, Keel manifest, hello-world `kui` renderer installed in Keel | integrator | — | block renders in live Keel |
| 1 | Port `core/` → `packages/lang` (lexer/parser/validate/evaluate/streaming/probe) + its tests | lang | 0 | ported tests green |
| 2 | Grammar ext: Query/Mutation/Run/Reset/Do + tests | lang | 1 | new tests + old green |
| 3 | Catalog tier A (Layout, Content, Data, Inputs, Button/Form/FollowUps) + React renderers + theme vars from Keel | ui | 1 | gallery tier A renders; screenshots |
| 4 | Bridge: server RPC, allowlist, confirm UX, Query cache/refetch | bridge | 2 | fake-tool probe suite green |
| 5 | Answers: Send (prompt) / Queue (composer) / answer sheet keyed by msgId | ui | 3 | manual + unit |
| 6 | Agent tools: `kui_check` (compile+probe+run-path probes), `kui_examples`; prompt budget ≤4k tokens | integrator | 2,3 | token count measured |
| 7 | Catalog tier B (Dev/Project/Manage/Evidence: Changes, Commits, Tests, Findings, Logs, Plan, Decision…) | ui ×2 parallel | 3,4 | gallery tier B |
| 8 | E2E in live Keel via agent-browser: 10 scripted prompts, screenshots, fix loop | reviewer | all | report |

Out of v1: 3D Scene/Shader, `app` HTML sandbox, Map/ImageSearch web lookups (tier C, later).

## Orchestration
- Orchestrator (me) writes specs, spawns subagents per phase with a brief, merges one branch at a time, re-runs all gates after each merge.
- Independent **reviewer** subagent per phase tries to prove the spec is NOT met (commands, not opinions); cannot edit.
- Parallelism: phases 2 ∥ 3 after 1; 7 split across two workers by component group.
