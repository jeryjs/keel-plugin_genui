# 08b-settings-and-gallery

Status: [x] spec  [ ] plan  [ ] code  [ ] verify  [ ] close

Starts after phase 8 merges (it touches the same manifest and server entry).

## Settings (manifest `settings`, read via host.getSettings / onSettingsChanged; live, no restart)
| Key | Type | Default | Effect |
|---|---|---|---|
| `instructions` | select: `always` / `command` / `off` | `always` | **always**: the reference rides on ui_check's promptGuidelines (today's behaviour). **command**: tools stay registered but carry no guidelines; `/genui [prompt]` sends the reference into the current chat once (host.prompt/steer) so that conversation learns it. **off**: tools unregistered, ```ui blocks still render. Switching re-registers the tools (registerAgentTool returns an unregister fn). |
| `appNetwork` | boolean | `false` | ```app iframes: CSP `connect-src`/`img-src` opened to https when on; otherwise no network. Client-side only, so no server netAllowlist change. |
| `webLookups` | boolean | `true` | (from phase 8) server-side Map/ImageSearch lookups. |
| `cardTools` | select: `read` / `all` / `off` | `all` | Which bridge tools Query/Mutation may call: `read` blocks shell, files.write and http non-GET; `off` disables the bridge. Enforced server-side. |
| `animations` | boolean | `true` | Off: no entrance/motion, Scene/Shader show a still frame (on top of prefers-reduced-motion). |
| `maxResultKb` | number 64–4096 | `512` | Bridge result size cap. |
| `liveContexts` | number 1–12 | `6` | Max live WebGL contexts. |

Rules: one settings module on the server (single source); the client receives the effective values over the existing bridge channel (`op:"settings"` + push on change), never by reading Keel internals. Every setting has a test.

## Commands
- `/genui [prompt]`: teaches the current chat the language (needed in `command` mode; harmless otherwise), then forwards `prompt` if given.
- `/genui-gallery`: opens the Plugin page (via host.ui / navigation API if available; else a notice telling the user where it is).

## Plugin page (client `default.mount(el, ctx)`)
Gallery + playground, built from the same `virtual:gallery` data the server already embeds (served to the page over the bridge, `op:"gallery"`, so the client bundle doesn't carry 139 examples).
- Left: search box and group filter (Layout, Content, Data, Inputs, Widgets, Dev, Manage, Evidence, Project, Media, 3D, App) with counts; component list showing its signature and summary.
- Right: live renders of each example for the picked component (real renderer, real bridge for Query examples), with Source toggle and Copy.
- Playground tab: editor (plain textarea, no editor dependency) with live streaming render, diagnostics from ui_check, Copy as fenced block, "Insert into chat" (compose).
- Settings summary strip showing the effective instruction mode and toggles, linking to the Settings tab.
- Lazy chunk: page code must not count toward the renderer's first-load budget.
- Fully keyboard-navigable; uses Keel theme vars.

## Live testing surface
From this phase on, live checks render cards on the Plugin page (Keel mounts it with the real theme and bridge), never by injecting elements into the chat page. The page gets a test hook: `#ui-gallery/<Component>` and `#ui-playground` deep links so agent-browser can open a specific example directly.

## Gates
typecheck, test, build, verify (first load ≤ 150 KB, prompt ≤ 4k). Live: toggle each setting in Keel's Settings tab and observe the effect; open the Plugin page; screenshots reviewed.
## Top bar
A `topbar.primary` manifest entry (`kind: "view"`, `view: "plugin:genui"`) puts a grid button in Keel's top bar that opens this page; Keel draws and routes it, no client code.
