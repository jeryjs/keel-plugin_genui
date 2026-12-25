# 00-scaffold

Status: [x] spec  [x] plan  [x] code  [x] verify  [x] close

npm workspaces (packages/*), strict tsconfig with project references, vitest, esbuild (browser ESM client bundle with preact/compat alias; node ESM server bundle). Manifest: {id:'genui', apiVersion:2, view:false, renderers:['ui'], permissions:['ui','chat','tools','storage','net'], agentToolsDefaultOn:true}. `npm run install:keel` links plugin/ into ~/.keel/plugins/genui. Gate: a ```ui block renders 'hello' in live Keel.

## Result
- typecheck, test, build, verify all exit 0.
- Linked into `~/.keel/plugins/genui`; Keel lists it and serves `/plugins/genui/client/entry.mjs` (200, text/javascript).
- In the live page, `renderers.ui(code, ctx)` returns a `.genui-block` element (placeholder `<pre>` until phase 3).
