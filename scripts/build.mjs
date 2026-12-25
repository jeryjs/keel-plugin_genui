import { build } from "esbuild";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

// Chunk names are content-hashed, so start from an empty client dir or stale chunks pile up.
rmSync("plugin/client", { recursive: true, force: true });

/** `virtual:gallery`: gallery/*.ui embedded in the server bundle for ui_examples. */
const galleryPlugin = {
  name: "gallery",
  setup(b) {
    b.onResolve({ filter: /^virtual:gallery$/ }, () => ({ path: "gallery", namespace: "gallery" }));
    b.onLoad({ filter: /.*/, namespace: "gallery" }, () => {
      const entries = readdirSync("gallery").filter((f) => f.endsWith(".ui")).sort().map((f) => [f.slice(0, -3), readFileSync("gallery/" + f, "utf8")]);
      // gallery/apps/*.html: the ```app examples, for the Plugin page's App group.
      const apps = readdirSync("gallery/apps").filter((f) => f.endsWith(".html")).sort().map((f) => [f.slice(0, -5), readFileSync("gallery/apps/" + f, "utf8")]);
      return { contents: "export default " + JSON.stringify(Object.fromEntries(entries)) + ";\nexport const apps = " + JSON.stringify(Object.fromEntries(apps)) + ";", loader: "js", watchFiles: [...entries.map(([n]) => "gallery/" + n + ".ui"), ...apps.map(([n]) => "gallery/apps/" + n + ".html")] };
    });
  },
};

const common = { bundle: true, format: "esm", target: "es2023", logLevel: "info", legalComments: "none" };

const [client] = await Promise.all([
  build({
    ...common,
    entryPoints: { entry: "plugin-src/client.ts" },
    // Lazy parts (dynamic import) become hashed chunks next to entry.mjs and load relative to it.
    outdir: "plugin/client",
    splitting: true,
    chunkNames: "chunks/[name]-[hash]",
    platform: "browser",
    minify: true,
    jsx: "automatic",
    jsxImportSource: "preact",
    alias: { react: "preact/compat", "react-dom": "preact/compat" },
    metafile: true,
    outExtension: { ".js": ".mjs" },
  }),
  build({ ...common, entryPoints: { index: "plugin-src/server.ts" }, outdir: "plugin", platform: "node", plugins: [galleryPlugin], outExtension: { ".js": ".mjs" } }),
]);

// Bundle composition for size work (git-ignored, never shipped).
mkdirSync(".tsbuild", { recursive: true });
writeFileSync(".tsbuild/client-meta.json", JSON.stringify(client.metafile));