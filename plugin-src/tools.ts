// The agent tools (spec 06): ui_check and ui_examples. Pure functions over a
// BridgeHost and the gallery, so tests drive them with fakes.
import { COMPONENTS, componentSignature, type ComponentName } from "@genui/catalog";
import { compile } from "@genui/catalog/strict";
import { checkApp, looksLikeApp } from "./app-lint";
import { assertCardTool, cap, isReadOnly, readFor, resultLimit, runTool, type BridgeHost } from "@genui/bridge/server";
import { errorText } from "@genui/bridge";
import {
  collectLoads, dataKey, didYouMean, evaluate, formatDiagnostics, initialState, probeInteractions, sourceArgs,
  type Diagnostic, type LoadedData, type SourceSnapshot, type UiNode, type Value,
} from "@genui/lang";

export interface ToolResult { readonly text: string; readonly isError: boolean }

const MAX_OUTLINE = 40;

/** Compiles, reads Loads, runs read-only Queries, probes, and outlines what renders. */
export async function checkSpec(host: BridgeHost, spec: string): Promise<ToolResult> {
  if (looksLikeApp(spec)) return checkApp(spec);
  const source = spec.replace(/^\s*```ui\s*\n/, "").replace(/\n```\s*$/, "");
  const { program, diagnostics } = compile(source);
  if (program === null) return { isError: true, text: "✗ does not compile\n" + formatDiagnostics(diagnostics) };
  const lines: string[] = [];
  const problems: string[] = [];
  const warnings = diagnostics.filter((d) => d.severity !== "error");
  if (warnings.length > 0) lines.push("Warnings:\n" + formatDiagnostics(warnings));

  const data = new Map<string, LoadedData>();
  for (const request of collectLoads(program)) {
    try {
      data.set(dataKey(request), { ok: true, value: (await readFor(host, request.path, request.raw)) as Value });
    } catch (error) {
      data.set(dataKey(request), { ok: false, error: errorText(error) });
      problems.push(`Load("${request.path}"): ${errorText(error)}`);
    }
  }

  const state = initialState(program, data);
  const sources: Record<string, SourceSnapshot> = {};
  // Chained Queries read earlier results, so settle in passes.
  for (let pass = 0; pass < 4; pass++) {
    let progressed = false;
    for (const s of program.sources.values()) {
      if (s.kind !== "query" || s.name in sources) continue;
      const args = sourceArgs(program, s.name, state, data, sources);
      if (!args.ok) {
        if (args.pending) continue;
        sources[s.name] = { status: "error", error: args.error };
        problems.push(`Query ${s.name}: args fail: ${args.error}`);
        progressed = true;
        continue;
      }
      const plain = typeof args.value === "object" && args.value !== null && !Array.isArray(args.value) ? (args.value as Record<string, unknown>) : {};
      progressed = true;
      try {
        assertCardTool(host, s.tool, plain);
      } catch (error) {
        sources[s.name] = { status: "error", error: errorText(error) };
        problems.push(`Query ${s.name} (${s.tool}): ${errorText(error)}`);
        continue;
      }
      if (!isReadOnly(s.tool, plain)) {
        sources[s.name] = { status: "idle", error: null };
        lines.push(`Query ${s.name}: ${s.tool} has side effects, not run here; its default was used`);
        continue;
      }
      try {
        const result = cap(await runTool(host, s.tool, plain), resultLimit(host));
        sources[s.name] = result.ok ? { status: "success", data: result.data as Value, error: null } : { status: "error", error: result.error };
        if (!result.ok) problems.push(`Query ${s.name} (${s.tool}): ${result.error}`);
        else lines.push(`Query ${s.name} (${s.tool}): ok, ${preview(result.data)}`);
      } catch (error) {
        sources[s.name] = { status: "error", error: errorText(error) };
        problems.push(`Query ${s.name} (${s.tool}): ${errorText(error)}`);
      }
    }
    if (!progressed) break;
  }
  const mutations = [...program.sources.values()].filter((s) => s.kind === "mutation").map((s) => s.name);
  if (mutations.length > 0) lines.push(`Mutations not executed (probed with fake success/failure): ${mutations.join(", ")}`);

  const initial = evaluate(program, state, data, sources);
  const errors = initial.diagnostics.filter((d: Diagnostic) => d.severity === "error");
  const fixes = initial.diagnostics.filter((d: Diagnostic) => d.severity === "warning");
  if (fixes.length > 0) lines.push("Auto-fixed when rendered (write it this way next time):\n" + formatDiagnostics(fixes));
  if (errors.length > 0) problems.push("Renders with errors:\n" + formatDiagnostics(errors));
  const probes = probeInteractions(program, state, initial, data, sources);
  for (const f of probes.failures) problems.push(`${f.probe.describe}: ${formatDiagnostics(f.diagnostics)}`);

  const head = problems.length === 0 ? `✓ ok · ${probes.tried} interactions tried` : `✗ ${problems.length} problem(s) · ${probes.tried} interactions tried`;
  return {
    isError: problems.length > 0,
    text: [head, ...problems, ...lines, "Renders:", ...outline(initial.roots)].join("\n"),
  };
}

function preview(value: unknown): string {
  if (Array.isArray(value)) return `${value.length} items`;
  if (typeof value === "string") return `${value.length} chars`;
  const json = JSON.stringify(value) ?? "null";
  return json.length > 80 ? json.slice(0, 80) + "…" : json;
}

function isNode(value: unknown): value is UiNode {
  return typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === "node";
}

/** An indented outline: type plus its first text and list sizes. */
export function outline(roots: readonly UiNode[]): string[] {
  const out: string[] = [];
  const walk = (node: UiNode, depth: number) => {
    if (out.length >= MAX_OUTLINE) return;
    const bits: string[] = [];
    const children: UiNode[] = [];
    for (const [key, value] of Object.entries(node.props)) {
      if (isNode(value)) children.push(value);
      else if (Array.isArray(value)) {
        const nodes = value.filter(isNode);
        if (nodes.length > 0) children.push(...nodes);
        else bits.push(`${key}[${value.length}]`);
      } else if (typeof value === "string" && bits.length < 3) bits.push(JSON.stringify(value.length > 60 ? value.slice(0, 60) + "…" : value));
      else if (typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === "binding") bits.push("$" + String((value as { name?: unknown }).name));
    }
    out.push("  ".repeat(depth) + node.type + (bits.length > 0 ? " " + bits.join(" ") : ""));
    for (const child of children) walk(child, depth + 1);
  };
  for (const root of roots) walk(root, 0);
  if (out.length >= MAX_OUTLINE) out.push("…");
  return out;
}

/** Signatures plus up to three gallery examples per requested component or group. */
export function examples(names: readonly string[], gallery: Readonly<Record<string, string>>): ToolResult {
  const all = Object.keys(COMPONENTS) as ComponentName[];
  const sections: string[] = [];
  let missing = 0;
  for (const raw of names.slice(0, 12)) {
    const name = raw.trim();
    const group = all.filter((c) => COMPONENTS[c].group.toLowerCase() === name.toLowerCase());
    const component = all.find((c) => c.toLowerCase() === name.toLowerCase());
    const files = Object.keys(gallery).sort();
    if (group.length > 0) {
      sections.push(`## ${name}\n` + group.map((c) => componentSignature(c)).join("\n"));
      continue;
    }
    const hits = component ? files.filter((f) => f === component || f.startsWith(component + "-")).slice(0, 3) : files.filter((f) => f.toLowerCase() === name.toLowerCase());
    if (!component && hits.length === 0) {
      missing++;
      const hint = didYouMean(name, [...all, ...new Set(all.map((c) => COMPONENTS[c].group))]);
      sections.push(`## ${name}\nUnknown component or group.${hint}`);
      continue;
    }
    const sig = component ? componentSignature(component) : "";
    sections.push([`## ${component ?? name}`, sig, ...hits.map((f) => "```ui\n" + gallery[f]!.trim() + "\n```")].filter(Boolean).join("\n"));
  }
  if (sections.length === 0) return { isError: true, text: "Pass component or group names, e.g. [\"Decision\", \"Dev\"]" };
  return { isError: missing === names.length, text: sections.join("\n\n") };
}
