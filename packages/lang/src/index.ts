// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// The UI spec language: compile once (server and client), then evaluate on
// every state change. Pure TypeScript, no eval, no host globals. Components
// come from a Catalog (see @genui/catalog), never from this package.
import type { Program, Statement } from "./ast";
import { DiagnosticList } from "./diagnostics";
import { tokenize } from "./lexer";
import { parse } from "./parser";
import { LIMITS, type Catalog } from "./spec";
import type { Diagnostic } from "./types";
import { validate } from "./validate";

/** The fence tag Keel routes to this plugin. */
export const LANG = "ui";

export type { ArrowExpr, BinaryOperator, CallExpr, DataSource, Decl, Expr, NamedArg, Program, Statement } from "./ast";
export { DiagnosticList, type Pos } from "./diagnostics";
export * from "./spec";
export * from "./types";
export { collectLoads, dataKey, languageOf, loadPath, loadsReached, MAX_SNIPPET_LINES, parseDataFile, snippetLines, snippetRangeError, type DataLookup, type DataRequest, type LoadedData, type SnippetLines } from "./load";
export { JUnitError, parseXml, readJUnit } from "./junit";
export { evaluate, initialState, isPlainObject, sourceArgs } from "./evaluate";
export { MAX_PROBES, PROBE_ERROR, probeInteractions, sourceProbes, type Probe, type ProbeFailure, type ProbeReport } from "./probe";
export { DataRuntime, stableKey, type AbortControllerLike, type AbortSignalLike, type DataHost, type DataRuntimeOptions, type DataTimers, type ForwardAction } from "./runtime";
export { compileStreaming } from "./streaming";
export { tokenize, type Token } from "./lexer";
export { parse } from "./parser";
export { didYouMean } from "./validate";

/** Parses and validates a spec against `catalog`. `program` is null iff there is at least one error. */
/** `rewrite` (optional) may repair the parsed statements before validation, reporting `auto-fixed:` warnings. */
export function compile(source: string, catalog: Catalog, rewrite?: (statements: readonly Statement[], diagnostics: DiagnosticList) => readonly Statement[]): { program: Program | null; diagnostics: Diagnostic[] } {
  const diagnostics = new DiagnosticList();
  if (source.length > LIMITS.sourceChars) {
    diagnostics.report(
      { line: 1, column: 1 },
      `the spec has ${source.length} characters; the limit is ${LIMITS.sourceChars}`,
    );
    return { program: null, diagnostics: diagnostics.items };
  }
  let statements: readonly Statement[] = parse(tokenize(source, diagnostics), diagnostics);
  if (rewrite !== undefined && !diagnostics.hasErrors) statements = rewrite(statements, diagnostics);
  // Validating after syntax errors would mostly report their fallout.
  const program = diagnostics.hasErrors ? null : validate(statements, diagnostics, catalog);
  const sorted = [...diagnostics.items].sort((a, b) => a.line - b.line || a.column - b.column);
  return { program: diagnostics.hasErrors ? null : program, diagnostics: sorted };
}

/** One diagnostic per line: `3:5 error: message`. */
export function formatDiagnostics(diagnostics: readonly Diagnostic[]): string {
  return diagnostics.map((d) => `${d.line}:${d.column} ${d.severity}: ${d.message}`).join("\n");
}
