// Reactive data runtime for Query / Mutation statements. Framework-agnostic and
// pure: no DOM, no Node, no fetch. The host supplies tool calls (DataHost),
// state access and, optionally, timers and abort controllers.
// Query lifecycle (args-keyed refetch, in-flight dedupe, abort of stale calls,
// polling) is inspired by OpenUI Lang's runtime/queryManager.ts (MIT).
import type { DataSource, Program } from "./ast";
import { initialState, sourceArgs } from "./evaluate";
import type { LoadedData } from "./load";
import type { Action, SourceSnapshot, SourceSnapshots, UiState, Value } from "./types";

/** The subset of AbortSignal the runtime relies on; a real AbortSignal fits. */
export interface AbortSignalLike {
  readonly aborted: boolean;
  addEventListener(type: "abort", listener: () => void): void;
  removeEventListener(type: "abort", listener: () => void): void;
}

export interface AbortControllerLike {
  readonly signal: AbortSignalLike;
  abort(): void;
}

/** Executes tool calls for Query and Mutation statements. Rejections become `status: "error"`. */
export interface DataHost {
  query(tool: string, args: Value, signal?: AbortSignalLike): Promise<unknown>;
  mutate(tool: string, args: Value, signal?: AbortSignalLike): Promise<unknown>;
}

export interface DataTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** Actions the runtime does not own: Send, Queue, Copy, OpenUrl (and any future host action). Return or resolve `false` to count as failed inside Do. */
export type ForwardAction = (action: Action) => void | boolean | Promise<void | boolean>;

export interface DataRuntimeOptions {
  readonly program: Program;
  readonly host: DataHost;
  readonly getState: () => UiState;
  /** Writes state variables (names without `$`). The runtime calls `sync()` itself after its own writes. */
  readonly setState: (patch: Readonly<Record<string, Value>>) => void;
  /** Handles send, copy, openUrl. Without it those actions fail. */
  readonly forward?: ForwardAction;
  /** Files `Load` read, keyed by dataKey; update with `setData`. */
  readonly data?: ReadonlyMap<string, LoadedData>;
  /** Defaults to globalThis timers when they exist; without timers `refresh` is ignored. */
  readonly timers?: DataTimers;
  /** Defaults to globalThis.AbortController when it exists, else a minimal built-in one. */
  readonly createAbortController?: () => AbortControllerLike;
}

interface Call {
  readonly key: string;
  readonly controller: AbortControllerLike;
  readonly promise: Promise<boolean>;
}

interface Entry {
  readonly source: DataSource;
  snapshot: SourceSnapshot;
  /** Args key of the last call started (queries), compared to detect changes. */
  key: string | null;
  inflight: Call | null;
  timer: unknown;
  hasTimer: boolean;
}

const IDLE: SourceSnapshot = { status: "idle", error: null };

export class DataRuntime {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private readonly timers: DataTimers | null;
  private readonly makeController: () => AbortControllerLike;
  private data: ReadonlyMap<string, LoadedData>;
  private current: SourceSnapshots = {};
  private started = false;
  private disposed = false;

  constructor(private readonly options: DataRuntimeOptions) {
    this.data = options.data ?? new Map();
    this.timers = options.timers ?? defaultTimers();
    this.makeController = options.createAbortController ?? defaultAbortController;
    for (const source of options.program.sources.values()) {
      this.entries.set(source.name, { source, snapshot: IDLE, key: null, inflight: null, timer: undefined, hasTimer: false });
    }
    this.current = this.collect();
  }

  /** Name → `{status, data?, error}`; pass to `evaluate`. Replaced (never mutated) on each change. */
  snapshot(): SourceSnapshots {
    return this.current;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Starts every Query. Idempotent. */
  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    this.sync();
  }

  /** Call after state changes the runtime did not make: refetches each Query whose args changed. */
  sync(): void {
    if (!this.started || this.disposed) return;
    for (const entry of this.entries.values()) {
      if (entry.source.kind === "query") void this.fetch(entry, false);
    }
  }

  setData(data: ReadonlyMap<string, LoadedData>): void {
    this.data = data;
    this.sync();
  }

  /** Runs actions in order and resolves true if all succeeded; stops at the first failure. Never rejects. */
  async run(actions: Action | readonly Action[]): Promise<boolean> {
    const list: readonly Action[] = Array.isArray(actions) ? actions : [actions as Action];
    for (const action of list) {
      if (this.disposed) return false;
      if (!(await this.runOne(action))) return false;
    }
    return true;
  }

  /** Aborts calls in flight and stops polling. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.entries.values()) {
      entry.inflight?.controller.abort();
      entry.inflight = null;
      this.clearTimer(entry);
    }
    this.listeners.clear();
  }

  private async runOne(action: Action): Promise<boolean> {
    switch (action.type) {
      case "run": {
        const entry = this.entries.get(action.name);
        if (entry === undefined) return false;
        return entry.source.kind === "query" ? this.fetch(entry, true) : this.mutate(entry);
      }
      case "set":
        this.options.setState({ [action.name]: action.value });
        this.sync();
        return true;
      case "reset": {
        const initial = initialState(this.options.program, this.data);
        const patch: Record<string, Value> = {};
        for (const name of action.names) patch[name] = Object.hasOwn(initial, name) ? initial[name] : null;
        this.options.setState(patch);
        this.sync();
        return true;
      }
      case "do":
        return this.run(action.actions);
      default: {
        if (this.options.forward === undefined) return false;
        try {
          return (await this.options.forward(action)) !== false;
        } catch {
          return false;
        }
      }
    }
  }

  /** Calls a Query if its args changed (or `force`). Resolves true on success. */
  private fetch(entry: Entry, force: boolean): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    const args = sourceArgs(this.options.program, entry.source.name, this.options.getState(), this.data, this.current);
    if (!args.ok) {
      if (args.pending) return Promise.resolve(false);
      entry.inflight?.controller.abort();
      entry.inflight = null;
      entry.key = null;
      this.clearTimer(entry);
      this.update(entry, { status: "error", data: entry.snapshot.data, error: args.error });
      return Promise.resolve(false);
    }
    const key = stableKey(args.value);
    if (entry.inflight !== null && entry.inflight.key === key) return entry.inflight.promise;
    if (!force && entry.key === key) return Promise.resolve(entry.snapshot.status === "success");
    entry.inflight?.controller.abort();
    this.clearTimer(entry);
    entry.key = key;
    return this.call(entry, key, args.value, (signal) => this.options.host.query(entry.source.tool, args.value, signal));
  }

  /** Executes a Mutation with args read now. A second Run while one is in flight joins it. */
  private mutate(entry: Entry): Promise<boolean> {
    if (entry.inflight !== null) return entry.inflight.promise;
    const args = sourceArgs(this.options.program, entry.source.name, this.options.getState(), this.data, this.current);
    if (!args.ok) {
      this.update(entry, { status: "error", data: entry.snapshot.data, error: args.error });
      return Promise.resolve(false);
    }
    return this.call(entry, stableKey(args.value), args.value, (signal) => this.options.host.mutate(entry.source.tool, args.value, signal));
  }

  private call(entry: Entry, key: string, _args: Value, invoke: (signal: AbortSignalLike) => Promise<unknown>): Promise<boolean> {
    const controller = this.makeController();
    this.update(entry, { status: "loading", data: entry.snapshot.data, error: null });
    const settle = async (): Promise<boolean> => {
      let ok: boolean;
      let snapshot: SourceSnapshot;
      try {
        const result = await invoke(controller.signal);
        ok = true;
        snapshot = { status: "success", data: toValue(result), error: null };
      } catch (error) {
        ok = false;
        snapshot = { status: "error", data: entry.snapshot.data, error: errorMessage(error) };
      }
      // A newer call or dispose superseded this one: drop its result.
      if (controller.signal.aborted || entry.inflight?.controller !== controller) return false;
      entry.inflight = null;
      this.update(entry, snapshot);
      this.schedule(entry);
      // Queries reading this one's data may now have new args.
      this.sync();
      return ok;
    };
    const promise = settle();
    entry.inflight = { key, controller, promise };
    return promise;
  }

  private schedule(entry: Entry): void {
    const seconds = entry.source.refresh;
    if (seconds === null || this.timers === null || this.disposed || entry.source.kind !== "query") return;
    this.clearTimer(entry);
    entry.hasTimer = true;
    entry.timer = this.timers.setTimeout(() => {
      entry.hasTimer = false;
      void this.fetch(entry, true);
    }, seconds * 1000);
  }

  private clearTimer(entry: Entry): void {
    if (entry.hasTimer && this.timers !== null) this.timers.clearTimeout(entry.timer);
    entry.hasTimer = false;
  }

  private update(entry: Entry, snapshot: SourceSnapshot): void {
    entry.snapshot = snapshot.data === undefined ? { status: snapshot.status, error: snapshot.error } : snapshot;
    this.current = this.collect();
    for (const listener of [...this.listeners]) listener();
  }

  private collect(): SourceSnapshots {
    const out: Record<string, SourceSnapshot> = {};
    for (const [name, entry] of this.entries) out[name] = entry.snapshot;
    return out;
  }
}

/** Order-independent key for args, so `{a, b}` and `{b, a}` are the same call. */
export function stableKey(value: unknown): string {
  return JSON.stringify(normalize(value)) ?? "null";
}

function normalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalize);
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) out[key] = normalize((value as Record<string, unknown>)[key]);
    return out;
  }
  if (typeof value === "function") return null;
  return value;
}

/** Tool results become language values: JSON-shaped data; anything else (undefined, functions) becomes null. */
function toValue(result: unknown): Value {
  if (result === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(result)) as Value;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") return error.message;
  return "the call failed";
}

type Globals = {
  setTimeout?: (callback: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
  AbortController?: new () => AbortControllerLike;
};

function defaultTimers(): DataTimers | null {
  const g = globalThis as Globals;
  const set = g.setTimeout;
  const clear = g.clearTimeout;
  if (typeof set !== "function" || typeof clear !== "function") return null;
  return { setTimeout: (callback, ms) => set(callback, ms), clearTimeout: (handle) => clear(handle) };
}

function defaultAbortController(): AbortControllerLike {
  const Ctor = (globalThis as Globals).AbortController;
  if (typeof Ctor === "function") return new Ctor();
  const listeners = new Set<() => void>();
  const signal = {
    aborted: false,
    addEventListener: (_type: "abort", listener: () => void) => void listeners.add(listener),
    removeEventListener: (_type: "abort", listener: () => void) => void listeners.delete(listener),
  };
  return {
    signal,
    abort() {
      if (signal.aborted) return;
      signal.aborted = true;
      for (const listener of listeners) listener();
    },
  };
}
