# 06-agent-tools

Status: [x] spec  [x] plan  [x] code  [ ] verify  [ ] close

ui_check(spec) → diagnostics + text rendering + probe errors; ui_examples(names[]) → gallery snippets. Reference text generated from packages/catalog. Measure o200k tokens; budget ≤ 4k always-on.

## As built
- `plugin-src/tools.ts` `checkSpec`: compile → server-side Load/Snippet reads → read-only Queries for real (files.* except write, git.*, http GET/HEAD) through the bridge's `runTool`, settled in passes so chained Queries work; shell / files.write / non-GET http Queries and all Mutations never run (default used; probes fake success/failure) → evaluate → `probeInteractions` → outline. `isError` on any problem. A fenced spec is accepted.
- `examples(names, gallery)`: per component its signature + up to 3 gallery snippets; a group name lists the group's signatures; unknown names get a did-you-mean. The gallery is embedded via esbuild `virtual:gallery`.
- `packages/catalog/src/reference.ts` `referenceText()`: one `promptGuidelines` entry on ui_check (Keel joins entries with spaces and drops `promptSnippet`). Syntax, Layout/Content/Data/Inputs signatures, actions, Query/Mutation incl. bare-name → `.data`, host tools with arg shapes, when-to-write guidance adapted from bb-plugin-genui. Other groups are named and sit behind ui_examples.
- Budget: `npm run verify` measures o200k via python tiktoken (fallback chars/3.6) over both descriptions + the reference; fails above 4,000. `reference.test.ts` compiles, renders and probes every embedded example.
