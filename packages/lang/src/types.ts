// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// Shared contract between the language core (core/), the React renderer (ui/),
// and the server tool (server.ts). Pure data: no React, no DOM, no Node APIs.

/** A compile-time or evaluation-time problem, positioned in the UI source. */
export interface Diagnostic {
  severity: "error" | "warning";
  /** 1-based line in the UI source. */
  line: number;
  /** 1-based column in the UI source. */
  column: number;
  message: string;
}

export type Scalar = string | number | boolean | null;

/**
 * Every value the renderer can receive as a component prop. Lambdas passed to
 * `map`/`filter` never reach it; a function given where the catalog takes one
 * (a Scene's `t => ...`, a surface's `f`) arrives as a FunctionValue.
 */
export type Value =
  | Scalar
  | readonly Value[]
  | { readonly [key: string]: Value }
  | UiNode
  | Action
  | Binding
  | FunctionValue;

/**
 * A function the renderer calls (per frame, per surface point). It closes over
 * the state and named values of the evaluation that made it, so a call never
 * re-evaluates the program. Opaque to JSON, markdown and persistence.
 */
export interface FunctionValue {
  readonly kind: "function";
  readonly params: readonly string[];
  /** Runs the function with a fresh step budget (LIMITS.functionSteps). Never throws. */
  call(args: readonly Value[]): { readonly value: Value; readonly error: string | null };
}

export function isFunctionValue(value: unknown): value is FunctionValue {
  return typeof value === "object" && value !== null && "kind" in value && value.kind === "function" && "call" in value && typeof value.call === "function";
}

/**
 * One evaluated component instance. `props` are keyed by the catalog param
 * name; omitted optional params are absent (never `undefined` values).
 * `nodes` params arrive normalized as `UiNode[]`, `actions` params as
 * `Action[]`, and `binding` params as a `Binding`.
 */
export interface UiNode {
  readonly kind: "node";
  /** A catalog component; `"Error"` when this node failed to evaluate; `"Loading"` while a file it reads with Load is still being read. */
  readonly type: string;
  /**
   * Stable across re-evaluations of the same program so React keeps
   * component identity: derived from the source position and list index.
   */
  readonly key: string;
  /**
   * For `type: "Error"`: `{ message: string }`; for `"Loading"`: `{ path: string, component: ComponentName | null }` (null for a bare expression).
   * A Table, Chart or Metric without `source` whose data came from Load also has `loadedFrom: string[]`, the paths in the order its arguments reach them.
   */
  readonly props: Readonly<Record<string, Value>>;
}

/** A two-way binding to one `$state` variable. `name` excludes the `$`. */
export interface Binding {
  readonly kind: "binding";
  readonly name: string;
  readonly value: Value;
}

/** Side effects a button can trigger. Evaluated at render time. */
export type Action =
  | { readonly kind: "action"; readonly type: "send"; readonly text: string }
  | {
      readonly kind: "action";
      readonly type: "set";
      /** State name without the `$`. */
      readonly name: string;
      readonly value: Value;
    }
  | { readonly kind: "action"; readonly type: "openUrl"; readonly url: string }
  | { readonly kind: "action"; readonly type: "copy"; readonly text: string }
  /** `Queue("text")`: append a line to the user's draft reply without sending it. */
  | { readonly kind: "action"; readonly type: "queue"; readonly text: string }
  /** `Run(name)`: refetch a Query or execute a Mutation, by its statement name. */
  | { readonly kind: "action"; readonly type: "run"; readonly name: string; readonly source: "query" | "mutation" }
  /** `Reset($a, …)`: restore state variables to their declared initial values. Names exclude the `$`. */
  | { readonly kind: "action"; readonly type: "reset"; readonly names: readonly string[] }
  /** `Do([a, b])`: run actions in order, stopping at the first that fails. */
  | { readonly kind: "action"; readonly type: "do"; readonly actions: readonly Action[] };

export type SourceStatus = "idle" | "loading" | "success" | "error";

/**
 * What a Query or Mutation holds right now. `data` is absent until a call
 * succeeds (the evaluator then reads the Query's `default`), and kept while a
 * refetch is loading or after it fails.
 */
export interface SourceSnapshot {
  readonly status: SourceStatus;
  readonly data?: Value;
  /** The last failure's message; null unless `status` is "error". */
  readonly error: string | null;
}

/** Query/Mutation name → its snapshot. Missing names read as idle. */
export type SourceSnapshots = Readonly<Record<string, SourceSnapshot>>;

/** Mutable state of one rendered UI: `$name` → value (keys exclude the `$`). */
export type UiState = Readonly<Record<string, Value>>;
