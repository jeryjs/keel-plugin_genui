// Golden corpus + probe sweep over gallery/**/*.ui: every example must compile,
// evaluate at its initial state and survive the probe sweep with no diagnostics.
// The TS catalog is bundled in memory with esbuild, so no extra deps or build step.
import { build } from "esbuild";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "gallery";
const out = await build({
  stdin: {
    contents: 'export { compile } from "@genui/catalog"; export { evaluate, initialState, probeInteractions, formatDiagnostics } from "@genui/lang";',
    resolveDir: process.cwd(),
    loader: "ts",
  },
  bundle: true, format: "esm", platform: "neutral", write: false, logLevel: "silent",
});
const { compile, evaluate, initialState, probeInteractions, formatDiagnostics } = await import(
  "data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64")
);

const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".ui")).sort();
let failed = 0;
for (const file of files) {
  const problems = check(readFileSync(join(dir, file), "utf8"));
  if (problems) { failed++; console.error(`✗ ${file}\n${problems.replace(/^/gm, "    ")}`); }
}
console.log(`verify: ${files.length - failed}/${files.length} gallery examples clean`);
process.exit(failed === 0 && files.length > 0 ? 0 : 1);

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
