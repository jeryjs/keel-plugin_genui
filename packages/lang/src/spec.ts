// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
import type { DataLookup } from "./load";
import type { Value } from "./types";

// Language-level vocabulary split from upstream catalog.ts: param kinds, actions,
// functions, methods, limits. Component signatures live in @genui/catalog and
// reach the compiler through the Catalog interface at the end of this file.
//
// The component catalog: the only components, actions and functions a UI
// spec may use. The validator checks specs against it, the renderer draws it,
// and the agent instructions are generated from it, so all three stay in
// lockstep.

export type ParamKind =
  /** Any scalar; numbers and booleans are converted with String(). */
  | "string"
  /** Markdown text. */
  | "text"
  | "number"
  | "boolean"
  /** One of `values`. */
  | "enum"
  /** Children: a node, string, number, null/false (dropped), or a nested list of those. Normalized to UiNode[]. */
  | "nodes"
  /** Any list. */
  | "list"
  /** `number[]`, or an object of series name → `number[]`. */
  | "series"
  /** A `$state` reference (two-way binding). Must be written literally as `$name`. */
  | "binding"
  /** An action call or a list of action calls. Normalized to Action[]. */
  | "actions"
  /**
   * A value, or a function the renderer calls for it (an arrow `t => ...`,
   * or a named function passed by name). Arrives as the value, or as a
   * FunctionValue.
   */
  | "function"
  /** Any value. */
  | "any";

/** What a bound `$state` must hold. `null` always fits: it means "empty". */
export type StateKind = "text" | "number" | "boolean" | "scalar" | "list";

export interface ParamSpec {
  readonly name: string;
  readonly kind: ParamKind;
  /** Optional params may be omitted or passed as `null`. */
  readonly optional?: boolean;
  /** Required param that may also be `null`. */
  readonly nullable?: boolean;
  /** Allowed literals for `enum`. */
  readonly values?: readonly string[];
  /** For `binding`: the state's required type, checked at compile and evaluation time. */
  readonly holds?: StateKind;
  /**
   * Accepted so replies written before it was retired still render, and
   * ignored: left out of every signature, so no prompt teaches it.
   */
  readonly legacy?: true;
  /**
   * Left out of the signatures because the reference states it once, in a
   * line, for every component that takes it (`source:`).
   */
  readonly unlisted?: true;
  /** Required, but the catalog's repairProps may supply it from an obvious alias when it is left out. */
  readonly inferred?: true;
}

export interface ComponentSpec {
  readonly params: readonly ParamSpec[];
  /** Guidance for the agent instructions, only where the signature alone would mislead. */
  readonly summary?: string;
}

/** `Name(a, b?, $state, kind:x|y?)`: how the reference and the gallery write a component's or action's call. */
export function callSignature(name: string, spec: ComponentSpec): string {
  const params = spec.params.filter((param) => param.legacy !== true && param.unlisted !== true).map((param) => {
    let base = param.kind === "binding" ? `$${param.name}` : param.name;
    // Tones are listed once in the reference header; other enums inline their values.
    if (param.kind === "enum" && param.name !== "tone") {
      base += `:${param.values?.join("|")}`;
    }
    return param.optional ? `${base}?` : base;
  });
  return `${name}(${params.join(", ")})`;
}

export const ACTIONS = {
  Send: {
    params: [{ name: "text", kind: "string" }],
    summary: "the answer a picked Button or List row puts in the user's message",
  },
  Set: {
    params: [
      { name: "state", kind: "binding" },
      { name: "value", kind: "any" },
    ],
    summary: "assign a state variable",
  },
  OpenUrl: {
    params: [{ name: "url", kind: "string" }],
    summary: "open an http(s) URL",
  },
  Copy: {
    params: [{ name: "text", kind: "string" }],
    summary: "copy text to the clipboard",
  },
  Queue: {
    params: [{ name: "text", kind: "string" }],
    summary: "add a line to the user's draft reply without sending",
  },
  Run: {
    params: [{ name: "ref", kind: "any" }],
    summary: "refetch a Query or execute a Mutation, by its name: Run(save)",
  },
  Reset: {
    params: [{ name: "state", kind: "binding" }],
    summary: "restore state variables to their declared values: Reset($a, $b, …)",
  },
  Do: {
    params: [{ name: "actions", kind: "actions" }],
    summary: "run actions in order; stops at the first Run that fails",
  },
} as const satisfies Record<string, ComponentSpec>;

/**
 * Data sources: statement-only calls (`name = Query(...)`) that a DataHost
 * executes outside the language. Reading `name` gives `{status, data, error}`.
 */
export const DATA_SOURCES = {
  Query: {
    signature: 'name = Query("tool", {args}?, default?, refresh?)',
    summary: "calls a tool on mount and again whenever the state its args read changes; refresh polls every N seconds",
    maxArgs: 4,
  },
  Mutation: {
    signature: 'name = Mutation("tool", {args}?)',
    summary: "calls a tool only when an action runs it: Run(name)",
    maxArgs: 2,
  },
} as const;

export type DataSourceName = keyof typeof DATA_SOURCES;

export type ActionName = keyof typeof ACTIONS;

/** Global pure functions. */
export const FUNCTIONS = {
  round: "round(x, digits?)",
  fmt: "fmt(x, digits?) → grouped string, e.g. 1,234.5",
  sum: "sum(list)",
  min: "min(list | ...numbers)",
  max: "max(list | ...numbers)",
  abs: "abs(x)",
  floor: "floor(x)",
  ceil: "ceil(x)",
  sqrt: "sqrt(x)",
  pow: "pow(x, y)",
  sin: "sin(radians)",
  cos: "cos(radians)",
  tan: "tan(radians)",
  asin: "asin(x) → radians",
  acos: "acos(x) → radians",
  atan: "atan(x) → radians",
  atan2: "atan2(y, x) → radians",
  clamp: "clamp(x, lo, hi)",
  lerp: "lerp(a, b, t) → a + (b - a) * t",
  range: "range(a, b, step?) → [a, a + step, …] up to b, exclusive",
  random: "random(i) → 0–1, the same for the same i on every render",
  keys: "keys(object) → list of keys",
  values: "values(object) → list of values",
  entries: "entries(object) → list of [key, value]",
  Load: "Load(path): JSON/CSV/TSV/JSONL/text file, workspace-relative or in thread storage",
} as const;

export type FunctionName = keyof typeof FUNCTIONS;

/** Built-in names that read as numbers, for angles in 3D. */
export const CONSTANTS: Readonly<Record<string, number>> = { PI: Math.PI, TAU: 2 * Math.PI };

/** Whitelisted methods by receiver type. Anything else is an error. */
export const METHODS = {
  list: [
    "map",
    "filter",
    "find",
    "some",
    "every",
    "join",
    "slice",
    "includes",
    "indexOf",
  ],
  string: [
    "includes",
    "slice",
    "split",
    "trim",
    "toUpperCase",
    "toLowerCase",
    "startsWith",
    "endsWith",
  ],
  number: ["toFixed"],
} as const;

/** Read-only properties allowed on lists and strings (plain objects allow any own key). */
export const PROPERTIES = { list: ["length"], string: ["length"] } as const;

/** Property names that are always rejected, on every receiver. */
export const FORBIDDEN_PROPERTIES = [
  "__proto__",
  "prototype",
  "constructor",
] as const;

/** Resource limits enforced by compile/evaluate. */
export const LIMITS = {
  sourceChars: 20_000,
  /** Interpreter steps per evaluate() call. */
  steps: 200_000,
  /**
   * Steps per call of a function a renderer calls (a Scene's `t => ...`, a
   * surface's `f`): each call starts afresh, since a scene calls it every frame
   * and a surface once per grid point.
   */
  functionSteps: 50_000,
  /** UiNodes produced per evaluate() call. */
  nodes: 2_000,
  /** Elements in any list produced or iterated. */
  listLength: 1_000,
  /**
   * Elements in any list of a loaded file. Reports (SARIF results, Ruff, a HAR)
   * pass 1,000 often and go to a component whole; iterating one in the spec
   * (`.map`, `.filter`, …) is still capped at listLength.
   */
  loadedListLength: 20_000,
  /** Smallest Query `refresh` interval, in seconds. */
  minRefreshSeconds: 1,
} as const;

/**
 * The components a program may call, plus hooks for component-specific
 * behaviour. Lang owns the language; @genui/catalog implements this, so no
 * component data lives in lang.
 */
export interface Catalog {
  readonly components: ReadonlyMap<string, ComponentSpec>;
  /** Components whose strings may show half-written while streaming (upstream PROSE_CALLS). */
  readonly proseCalls?: ReadonlySet<string>;
  /** Components that get `loadedFrom` (the files their data came from) when no `source:` is given. */
  readonly sourced?: ReadonlySet<string>;
  /** Component → param that must be a literal file path the host reads before evaluation (upstream: Snippet path). */
  readonly literalPaths?: ReadonlyMap<string, string>;
  /** Problems with evaluated props the params cannot express (upstream: Scene, Shader); they become an Error node. */
  readonly checkProps?: (type: string, props: Readonly<Record<string, Value>>) => readonly string[];
  /** Rewrites evaluated props, e.g. with loaded file contents (upstream: Snippet). Undefined keeps them. */
  readonly resolveProps?: (
    type: string,
    props: Readonly<Record<string, Value>>,
    data: DataLookup,
  ) => Record<string, Value> | undefined;
  /**
   * Deterministic fixes for props a model commonly leaves out where an obvious
   * alias exists (Decision criteria from the options' score keys). Each fix is
   * reported as an `auto-fixed:` warning. Undefined: nothing to fix.
   */
  readonly repairProps?: (
    type: string,
    props: Readonly<Record<string, Value>>,
  ) => { readonly props: Readonly<Record<string, Value>>; readonly fixes: readonly string[] } | undefined;
}
