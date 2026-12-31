// Golden corpus + probe sweep over gallery/**/*.ui: every example must compile,
// evaluate at its initial state and survive the probe sweep with no diagnostics.
// The TS catalog is bundled in memory with esbuild, so no extra deps or build step.
import { build } from "esbuild";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";

// package.json, plugin/manifest.json and the newest CHANGELOG.md entry must share one version.
{
  const { readFileSync: read } = await import("node:fs");
  const version = JSON.parse(read("package.json", "utf8")).version;
  const manifest = JSON.parse(read("plugin/manifest.json", "utf8")).version;
  const newest = /^## \[(\d+\.\d+\.\d+)\]/m.exec(read("CHANGELOG.md", "utf8"))?.[1];
  if (manifest !== version || newest !== version) {
    console.error(`version: package ${version}, manifest ${manifest}, changelog ${newest} must match`);
    process.exitCode = 1;
  } else console.log(`version: ${version} (package, manifest, changelog)`);
}


const dir = process.argv[2] ?? "gallery";
const out = await build({
  stdin: {
    contents: 'export { alwaysOnText } from "@genui/catalog"; export { compile } from "@genui/catalog/strict"; export { evaluate, initialState, probeInteractions, formatDiagnostics } from "@genui/lang";',
    resolveDir: process.cwd(),
    loader: "ts",
  },
  bundle: true, format: "esm", platform: "neutral", write: false, logLevel: "silent",
});
const { compile, alwaysOnText, evaluate, initialState, probeInteractions, formatDiagnostics } = await import(
  "data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64")
);

const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".ui")).sort();
let failed = 0;
for (const file of files) {
  const problems = check(readFileSync(join(dir, file), "utf8"));
  if (problems) { failed++; console.error(`✗ ${file}\n${problems.replace(/^/gm, "    ")}`); }
}
console.log(`verify: ${files.length - failed}/${files.length} gallery examples clean`);
const appFailed = await lintApps();
const overBudget = checkBundle();
const overPrompt = checkPrompt();
process.exit(failed === 0 && files.length > 0 && !overBudget && !overPrompt && !appFailed ? 0 : 1);

/** Always-on agent text ≤ 4,000 o200k tokens (python tiktoken; else chars/3.6). True when over. */
function checkPrompt() {
  const BUDGET = 4000;
  const text = alwaysOnText();
  const py = spawnSync("python", ["-c", "import sys,tiktoken;print(len(tiktoken.get_encoding('o200k_base').encode(sys.stdin.read())))"], { input: text, encoding: "utf8" });
  const exact = py.status === 0 && /^\d+\s*$/.test(py.stdout);
  const tokens = exact ? Number(py.stdout) : Math.ceil(text.length / 3.6);
  console.log(`prompt: always-on ${tokens} tokens (${exact ? "o200k" : "chars/3.6 estimate"}), ${text.length} chars, budget ${BUDGET}`);
  if (tokens > BUDGET) { console.error(`prompt: always-on text exceeds ${BUDGET} tokens`); return true; }
  return false;
}

/** Everything loaded on first render (entry + its static chunks) ≤ 150 KB minified. True when over budget. */
function checkBundle() {
  const BUDGET = 150 * 1024;
  const root = "plugin/client";
  if (!existsSync(join(root, "entry.mjs"))) { console.error("bundle: plugin/client/entry.mjs missing (run npm run build)"); return true; }
  const kb = (n) => (n / 1024).toFixed(1) + " KB";
  for (const file of readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith(".mjs")).sort()) {
    console.log(`bundle: ${file.replace(/\\/g, "/").padEnd(32)} ${kb(statSync(join(root, file)).size)}`);
  }
  // What a page loads before any lazy part: entry plus every chunk reachable by static
  // imports, transitively (chunks import other chunks; import("…") is lazy and not followed).
  const seen = new Map();
  const walk = (rel) => {
    if (seen.has(rel)) return;
    seen.set(rel, statSync(join(root, rel)).size);
    for (const m of readFileSync(join(root, rel), "utf8").matchAll(/(?:from|import)\s*"(\.{1,2}\/[^"]+)"/g)) walk(join(dirname(rel), m[1]).replace(/\\/g, "/"));
  };
  walk("entry.mjs");
  const eager = [...seen.values()].reduce((a, b) => a + b, 0);
  console.log(`bundle: eager total (entry + ${seen.size - 1} static chunks)  ${kb(eager)}`);
  if (eager > BUDGET) { console.error(`bundle: first load ${kb(eager)} exceeds ${kb(BUDGET)}`); return true; }
  return false;
}

function check(source) {
  const { program, diagnostics } = compile(source);
  if (diagnostics.length > 0 || !program) return formatDiagnostics(diagnostics) || "no program";
  const state = initialState(program);
  const initial = evaluate(program, state);
  if (initial.diagnostics.length > 0) return formatDiagnostics(initial.diagnostics);
  // Gallery examples must be self-contained: a Loading node means it reads files.
  if (JSON.stringify(initial.roots).includes('"type":"Loading"')) return "reads files with Load/Snippet; gallery examples must be self-contained";
  const probes = probeInteractions(program, state, initial);
  return probes.failures.map((f) => `${f.probe.describe}: ${formatDiagnostics(f.diagnostics)}`).join("\n");
}

/** gallery/apps/*.html: every app example passes the ui_check app lint. True when one fails. */
async function lintApps() {
  const appDir = join(dir, "apps");
  if (!existsSync(appDir)) return false;
  const lint = await build({ entryPoints: ["plugin-src/app-lint.ts"], bundle: true, format: "esm", platform: "node", write: false });
  const { lintApp } = await import("data:text/javascript;base64," + Buffer.from(lint.outputFiles[0].text).toString("base64"));
  const pages = readdirSync(appDir).filter((f) => f.endsWith(".html"));
  let bad = 0;
  for (const f of pages) {
    const errors = lintApp(readFileSync(join(appDir, f), "utf8")).filter((p) => p.level === "error");
    if (errors.length > 0) { bad++; console.error(`✗ apps/${f}: ${errors.map((e) => "line " + e.line + ": " + e.message).join("; ")}`); }
  }
  console.log(`verify: ${pages.length - bad}/${pages.length} app examples clean`);
  return bad > 0;
}
