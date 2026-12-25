import { build } from "esbuild";

const common = { bundle: true, format: "esm", target: "es2023", logLevel: "info", legalComments: "none" };

await Promise.all([
  build({
    ...common,
    entryPoints: { "client/entry": "plugin-src/client.ts" },
    outdir: "plugin",
    platform: "browser",
    minify: true,
    jsx: "automatic",
    jsxImportSource: "preact",
    alias: { react: "preact/compat", "react-dom": "preact/compat" },
    metafile: true,
    outExtension: { ".js": ".mjs" },
  }),
  build({ ...common, entryPoints: { index: "plugin-src/server.ts" }, outdir: "plugin", platform: "node", outExtension: { ".js": ".mjs" } }),
]);
