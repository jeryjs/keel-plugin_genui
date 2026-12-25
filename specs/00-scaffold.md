# 00-scaffold

Status: [ ] spec  [ ] plan  [ ] code  [ ] verify  [ ] close

npm workspaces (packages/*), strict tsconfig with project references, vitest, esbuild (browser ESM client bundle with preact/compat alias; node ESM server bundle). Manifest: {id:'genui', apiVersion:2, view:false, renderers:['ui'], permissions:['ui','chat','tools','storage','net'], agentToolsDefaultOn:true}. `npm run install:keel` links plugin/ into ~/.keel/plugins/genui. Gate: a ```ui block renders 'hello' in live Keel.
