// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// Data by reference: `Load("path")` reads a file the host fetched before
// evaluation, so agents bind tool results instead of retyping their values;
// `Snippet("path", from, to)` shows lines of a file the same way.
import type { Expr, Program } from "./ast";
import type { Pos } from "./diagnostics";
import type { Value } from "./types";

export type LoadedData = { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly error: string };

/** One file the host fetches before evaluation: parsed by extension for Load, raw text for Snippet. */
export interface DataRequest {
  readonly path: string;
  readonly raw: boolean;
}

/** The data-map key of a request, so `Load("a.json")` and `Snippet("a.json")` never share an entry. */
export function dataKey(request: DataRequest): string {
  return `${request.raw ? "raw" : "load"}:${request.path}`;
}

/** Lines a Snippet shows at most; longer ranges are cut at `from + MAX_SNIPPET_LINES - 1`. */
export const MAX_SNIPPET_LINES = 400;

/** The path of a `Load` argument when it is a plain string (no `${}`), else null. */
export function loadPath(arg: Expr | undefined): string | null {
  if (arg?.type === "literal" && typeof arg.value === "string") return arg.value;
  if (arg?.type === "template" && arg.parts.length === 0) return arg.quasis[0];
  return null;
}

/** Files the spec reads: Load paths (parsed) and Snippet paths (raw), in source order, deduplicated. */
export function collectLoads(program: Program): DataRequest[] {
  const found: { readonly request: DataRequest; readonly pos: Pos }[] = [];
  const visit = (expr: Expr): void => {
    switch (expr.type) {
      case "literal":
      case "state":
      case "ident":
        return;
      case "template":
        expr.parts.forEach(visit);
        return;
      case "list":
        expr.items.forEach(visit);
        return;
      case "object":
        for (const entry of expr.entries) visit(entry.value);
        return;
      case "unary":
        visit(expr.operand);
        return;
      case "binary":
        visit(expr.left);
        visit(expr.right);
        return;
      case "conditional":
        visit(expr.test);
        visit(expr.then);
        visit(expr.else);
        return;
      case "member":
        visit(expr.object);
        return;
      case "index":
        visit(expr.object);
        visit(expr.index);
        return;
      case "arrow":
        visit(expr.body);
        return;
      case "method":
        visit(expr.object);
        expr.args.forEach(visit);
        for (const arg of expr.named) visit(arg.value);
        return;
      case "call": {
        if (expr.name === "Load") {
          const path = loadPath(expr.args[0]);
          if (path) found.push({ request: { path, raw: false }, pos: expr.pos });
        } else if (expr.name === "Snippet") {
          // The path is the first argument, or named `path:`.
          const path = loadPath(expr.args[0] ?? expr.named.find((arg) => arg.name === "path")?.value);
          if (path) found.push({ request: { path, raw: true }, pos: expr.pos });
        }
        expr.args.forEach(visit);
        for (const arg of expr.named) visit(arg.value);
        return;
      }
    }
  };
  for (const decl of program.states) visit(decl.value);
  for (const decl of program.named.values()) visit(decl.value);
  program.roots.forEach(visit);
  found.sort((a, b) => a.pos.line - b.pos.line || a.pos.column - b.pos.column);
  const requests = new Map<string, DataRequest>();
  for (const { request } of found) if (!requests.has(dataKey(request))) requests.set(dataKey(request), request);
  return [...requests.values()];
}

/**
 * The files the given expressions read their data from: every `Load` they
 * reach, following named values, `$state` initializers and named functions
 * to their definitions (each once, so a cycle ends), in the order reached.
 * An arrow's parameters shadow the top-level names they share. Only plain
 * string paths count, the only ones collectLoads has the host fetch.
 */
export function loadsReached(program: Program, exprs: readonly Expr[]): string[] {
  const paths = new Set<string>();
  const followed = new Set<string>();
  const follow = (key: string, decl: Expr | undefined): void => {
    if (decl === undefined || followed.has(key)) return;
    followed.add(key);
    // A named function sees only its parameters and the top-level names.
    if (decl.type === "arrow") visit(decl.body, new Set(decl.params));
    else visit(decl, new Set());
  };
  const visit = (expr: Expr, bound: ReadonlySet<string>): void => {
    switch (expr.type) {
      case "literal":
        return;
      case "state":
        follow(`$${expr.name}`, program.states.find((decl) => decl.name === expr.name)?.value);
        return;
      case "ident":
        if (!bound.has(expr.name)) follow(expr.name, program.named.get(expr.name)?.value);
        return;
      case "template":
        for (const part of expr.parts) visit(part, bound);
        return;
      case "list":
        for (const item of expr.items) visit(item, bound);
        return;
      case "object":
        for (const entry of expr.entries) visit(entry.value, bound);
        return;
      case "unary":
        visit(expr.operand, bound);
        return;
      case "binary":
        visit(expr.left, bound);
        visit(expr.right, bound);
        return;
      case "conditional":
        visit(expr.test, bound);
        visit(expr.then, bound);
        visit(expr.else, bound);
        return;
      case "member":
        visit(expr.object, bound);
        return;
      case "index":
        visit(expr.object, bound);
        visit(expr.index, bound);
        return;
      case "arrow":
        visit(expr.body, new Set([...bound, ...expr.params]));
        return;
      case "method":
        visit(expr.object, bound);
        for (const arg of expr.args) visit(arg, bound);
        for (const arg of expr.named) visit(arg.value, bound);
        return;
      case "call": {
        if (expr.name === "Load") {
          const path = loadPath(expr.args[0]);
          if (path) paths.add(path);
          return;
        }
        const own = bound.has(expr.name) ? undefined : program.named.get(expr.name)?.value;
        if (own?.type === "arrow") follow(expr.name, own);
        for (const arg of expr.args) visit(arg, bound);
        for (const arg of expr.named) visit(arg.value, bound);
        return;
      }
    }
  };
  for (const expr of exprs) visit(expr, new Set());
  return [...paths];
}

/** Reads one fetched file: parsed (`Load`) or raw text (`raw`); undefined while still loading. */
export type DataLookup = (path: string, raw: boolean) => LoadedData | undefined;
