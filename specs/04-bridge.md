# 04-bridge

Status: [x] spec  [x] plan  [x] code  [x] verify  [ ] close

Server `host.onClientMessage` RPC `{op: "query"|"mutate", tool, args, blockKey}` dispatching to a fixed, host-native tool set:
- `shell` → `host.bash` (workspace-confined), `files.read/list/glob/write` → `host.fs`, `git.*` → `host.scm`, `http` → `host.fetch`.
- Timeout 30s, result size cap, errors returned as `{status:"error", error}`.

Client implements `DataHost` over `ctx.send/onData` with request ids; Query cache and refetch come from lang's `DataRuntime`.

Out of scope (see PLAN.md "Open items"): MCP servers and Keel agent tools. No spawning of extra MCP processes, no Keel patches.

## As built
- Protocol `@genui/bridge` v1: `{ns:"genui", v:1, id, op:"query"|"mutate"|"read"|"send", …}` → `{ns, v, id, ok, data|error, truncated?}`. Served via `host.onMessage` (needs the client id), replies with `host.sendTo`.
- Tools: `shell {cmd, cwd?}`, `files.read {path}`, `files.list {dir?}`, `files.glob {pattern, dir?}`, `files.stat {path}`, `files.write {path, content}`, `git.status`, `git.log {path?, limit?}`, `git.diff {path?, staged?}`, `git.branch`, `http {url, method?, headers?, body?}`. Result cap 512 KB (strings cut, lists trimmed, noted in `truncated`).
- Manifest needs `fs` (host.fs/scm) and `tools` (host.bash).
- Load parsers: JSON and JSON Lines only; CSV/TSV, YAML, JUnit/TRX, lcov/Cobertura, lint/tsc, HAR, hyperfine, npm/pip, gh runs still missing.
