# 04-bridge

Status: [ ] spec  [ ] plan  [ ] code  [ ] verify  [ ] close

Server `host.onClientMessage` RPC `{op: "query"|"mutate", tool, args, blockKey}` dispatching to a fixed, host-native tool set:
- `shell` → `host.bash` (workspace-confined), `files.read/list/glob/write` → `host.fs`, `git.*` → `host.scm`, `http` → `host.fetch`.
- Timeout 30s, result size cap, errors returned as `{status:"error", error}`.

Client implements `DataHost` over `ctx.send/onData` with request ids; Query cache and refetch come from lang's `DataRuntime`.

Out of scope (see PLAN.md "Open items"): MCP servers and Keel agent tools. No spawning of extra MCP processes, no Keel patches.
