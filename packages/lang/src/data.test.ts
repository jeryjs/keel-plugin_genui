import { describe, expect, it, vi } from "vitest";
import { compile, evaluate, formatDiagnostics, initialState, probeInteractions, PROBE_ERROR } from "./index";
import { DataRuntime, stableKey, type DataHost, type DataTimers } from "./runtime";
import type { Catalog, ComponentSpec } from "./spec";
import type { Action, UiNode, UiState, Value } from "./types";

const spec = (params: ComponentSpec["params"]): ComponentSpec => ({ params });
const catalog: Catalog = {
  components: new Map<string, ComponentSpec>([
    ["Text", spec([{ name: "text", kind: "string" }])],
    ["Button", spec([{ name: "label", kind: "string" }, { name: "action", kind: "actions", optional: true }])],
    ["Table", spec([{ name: "rows", kind: "list" }])],
    ["Stack", spec([{ name: "children", kind: "nodes" }])],
    ["Input", spec([{ name: "value", kind: "binding", holds: "text" }])],
  ]),
};

function build(source: string) {
  const { program, diagnostics } = compile(source, catalog);
  if (program === null) throw new Error(formatDiagnostics(diagnostics));
  return program;
}
const errors = (source: string) => compile(source, catalog).diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const props = (node: UiNode | undefined) => node?.props ?? {};

describe("Query / Mutation statements", () => {
  it("compiles statements into program.sources", () => {
    const program = build(`$q = "a"\nusers = Query("list_users", {q: $q}, [], 30)\nsave = Mutation("save")\nButton("Go", Run(save))\nTable(users.data)`);
    expect(program.sources.get("users")).toMatchObject({ kind: "query", tool: "list_users", refresh: 30 });
    expect(program.sources.get("save")).toMatchObject({ kind: "mutation", tool: "save", args: null, default: null, refresh: null });
  });

  it("rejects Query and Mutation inside expressions, with a fix-it", () => {
    const [query] = errors(`Table(Query("list_users", {}).data)`);
    expect(query).toMatch(/must be a statement of its own.*users = Query\("list_users", \{\}\)/);
    const [mutation] = errors(`Button("Go", Run(Mutation("save", {})))`);
    expect(mutation).toMatch(/Mutation\(\.\.\.\)` must be a statement of its own.*Run\(save\)/);
    expect(errors(`x = [Query("a")]\nTable(x)`)[0]).toMatch(/statement of its own/);
  });

  it("checks tool, arity and refresh", () => {
    expect(errors(`$t = "a"\nu = Query($t)\nTable(u.data)`)[0]).toMatch(/tool name as a literal string/);
    expect(errors(`u = Query()\nTable(u.data)`)[0]).toMatch(/takes 1 to 4 arguments/);
    expect(errors(`m = Mutation("a", {}, [])\nButton("x", Run(m))`)[0]).toMatch(/takes 1 to 2 arguments/);
    expect(errors(`u = Query("a", {}, [], 0.5)\nTable(u.data)`)[0]).toMatch(/refresh is a number of seconds/);
    expect(errors(`$n = 5\nu = Query("a", {}, [], $n)\nTable(u.data)`)[0]).toMatch(/refresh/);
    expect(errors(`u = Query("a", {}, [], null)\nTable(u.data)`)).toEqual([]);
  });

  it("checks Run and Reset arguments", () => {
    expect(errors(`x = 1\nButton("Go", Run(x))\nText(x)`)[0]).toMatch(/Run` takes the name of a Query or Mutation/);
    expect(errors(`save = Mutation("s")\nButton("Go", Run(sav))`)[0]).toMatch(/Did you mean `save`/);
    expect(errors(`Button("Go", Run("save"))`)[0]).toMatch(/Run` takes the name/);
    expect(errors(`$a = 1\nButton("Go", Reset(a))`).some((m) => /Reset` takes state variables/.test(m))).toBe(true);
    expect(errors(`Button("Go", Reset())`)[0]).toMatch(/one or more state variables/);
    expect(errors(`save = Mutation("s")\nButton("Go", save)`)[0]).toMatch(/write Run\(save\)/);
  });

  it("lets Run come before the statement it names and reports unknown states in args", () => {
    expect(errors(`Button("Go", Run(save))\nsave = Mutation("s", {id: 1})`)).toEqual([]);
    expect(errors(`u = Query("a", {q: $nope})\nTable(u.data)`)[0]).toMatch(/unknown state `\$nope`/);
  });

  it("reserves the names Query and Mutation for functions", () => {
    expect(errors(`Query = x => x\nText(Query(1))`).some((m) => /built-in name/.test(m))).toBe(true);
  });
});

describe("reading sources", () => {
  const source = `users = Query("list", {}, {rows: []})\nText(users.status)\nText(users.data.rows.length)\nText(users.error ?? "none")\nTable(users.data.rows)`;

  it("reads idle with the default before any data", () => {
    const { roots, diagnostics } = evaluate(build(source), {});
    expect(diagnostics).toEqual([]);
    expect(roots.map((n) => props(n).text ?? props(n).rows)).toEqual(["idle", "0", "none", []]);
  });

  it("reads status, data and error from snapshots", () => {
    const program = build(source);
    const ok = evaluate(program, {}, undefined, { users: { status: "success", data: { rows: [1, 2] }, error: null } });
    expect(ok.roots.map((n) => props(n).text ?? props(n).rows)).toEqual(["success", "2", "none", [1, 2]]);
    const failed = evaluate(program, {}, undefined, { users: { status: "error", error: "boom" } });
    expect(failed.roots.map((n) => props(n).text ?? props(n).rows)).toEqual(["error", "0", "boom", []]);
  });

  it("supports status comparisons in conditionals", () => {
    const program = build(`u = Query("a", {}, [])\nu.status == "error" ? Text("failed: " + u.error) : Table(u.data)`);
    const { roots } = evaluate(program, {}, undefined, { u: { status: "error", error: "nope" } });
    expect(props(roots[0]).text).toBe("failed: nope");
  });

  it("unwraps a bare source passed as a component argument to its data", () => {
    const program = build(`u = Query("a", {}, [1])\nTable(u)\nText(u.status)`);
    expect(props(evaluate(program, {}).roots[0]).rows).toEqual([1]);
    const loaded = evaluate(program, {}, undefined, { u: { status: "success", data: [7, 8], error: null } });
    expect(props(loaded.roots[0]).rows).toEqual([7, 8]);
  });

  it("does not unwrap a bare source inside other expressions", () => {
    const program = build(`u = Query("a", {}, [])\nText(keys(u).join(","))`);
    expect(props(evaluate(program, {}).roots[0]).text).toBe("status,data,error");
  });

  it("reads a Mutation as idle with null data", () => {
    const program = build(`save = Mutation("s")\nText(save.status)\nText(save.data ?? "none")\nButton("Save", Run(save))`);
    expect(evaluate(program, {}).roots.slice(0, 2).map((n) => props(n).text)).toEqual(["idle", "none"]);
  });
});

describe("data actions", () => {
  it("evaluates Run, Reset and Do to descriptors", () => {
    const program = build(
      `$a = "x"\n$b = 2\nu = Query("q")\nsave = Mutation("s")\nButton("Go", Do([Run(save), Run(u), Reset($a, $b), Set($a, "y"), Send("done")]))`,
    );
    const { roots, diagnostics } = evaluate(program, initialState(program));
    expect(diagnostics).toEqual([]);
    expect(props(roots[0]).action).toEqual([
      {
        kind: "action",
        type: "do",
        actions: [
          { kind: "action", type: "run", name: "save", source: "mutation" },
          { kind: "action", type: "run", name: "u", source: "query" },
          { kind: "action", type: "reset", names: ["a", "b"] },
          { kind: "action", type: "set", name: "a", value: "y" },
          { kind: "action", type: "send", text: "done" },
        ],
      },
    ]);
  });

  it("rejects non-actions inside Do", () => {
    expect(errors(`Button("Go", Do(["x"]))`)[0]).toMatch(/takes actions/);
  });
});

// ---- DataRuntime ----------------------------------------------------------

interface Deferred {
  tool: string;
  args: Value;
  signal: { aborted: boolean } | undefined;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

function fakeHost() {
  const calls: Deferred[] = [];
  const make = (tool: string, args: Value, signal?: { aborted: boolean }) =>
    new Promise<unknown>((resolve, reject) => calls.push({ tool, args, signal, resolve, reject }));
  const host: DataHost = { query: make, mutate: make };
  return { host, calls };
}

function fakeTimers() {
  let now = 0;
  let id = 0;
  const pending = new Map<number, { at: number; callback: () => void }>();
  const timers: DataTimers = {
    setTimeout: (callback, ms) => {
      pending.set(++id, { at: now + ms, callback });
      return id;
    },
    clearTimeout: (handle) => void pending.delete(handle as number),
  };
  const advance = (ms: number) => {
    now += ms;
    for (const [key, timer] of [...pending]) {
      if (timer.at <= now) {
        pending.delete(key);
        timer.callback();
      }
    }
  };
  return { timers, advance, pending };
}

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function setup(source: string, extra: { timers?: DataTimers; forward?: (a: Action) => void | boolean } = {}) {
  const program = build(source);
  let state: UiState = initialState(program);
  const { host, calls } = fakeHost();
  const runtime = new DataRuntime({
    program,
    host,
    getState: () => state,
    setState: (patch) => {
      state = { ...state, ...patch };
    },
    timers: extra.timers ?? { setTimeout: () => 0, clearTimeout: () => {} },
    forward: extra.forward,
  });
  const set = (patch: Record<string, Value>) => {
    state = { ...state, ...patch };
    runtime.sync();
  };
  return { program, runtime, calls, set, state: () => state };
}

describe("DataRuntime", () => {
  it("fetches queries on start and publishes snapshots", async () => {
    const { runtime, calls } = setup(`$q = "a"\nu = Query("list", {q: $q}, [])\nTable(u.data)`);
    const seen: string[] = [];
    runtime.subscribe(() => seen.push(runtime.snapshot().u.status));
    expect(runtime.snapshot().u).toEqual({ status: "idle", error: null });
    runtime.start();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ tool: "list", args: { q: "a" } });
    calls[0].resolve([1, 2]);
    await flush();
    expect(runtime.snapshot().u).toEqual({ status: "success", data: [1, 2], error: null });
    expect(seen).toEqual(["loading", "success"]);
  });

  it("refetches when the args change, aborting the stale call, and ignores its late result", async () => {
    const { runtime, calls, set } = setup(`$q = "a"\nu = Query("list", {q: $q})\nTable(u.data ?? [])`);
    runtime.start();
    set({ q: "a" });
    expect(calls).toHaveLength(1);
    set({ q: "b" });
    expect(calls).toHaveLength(2);
    expect(calls[0].signal?.aborted).toBe(true);
    calls[1].resolve(["b"]);
    calls[0].resolve(["stale"]);
    await flush();
    expect(runtime.snapshot().u.data).toEqual(["b"]);
  });

  it("dedupes in-flight calls with equal args (key order ignored)", async () => {
    const { runtime, calls } = setup(`u = Query("list", {a: 1, b: 2})\nTable(u.data ?? [])`);
    runtime.start();
    const first = runtime.run({ kind: "action", type: "run", name: "u", source: "query" });
    expect(calls).toHaveLength(1);
    calls[0].resolve([]);
    expect(await first).toBe(true);
    expect(stableKey({ a: 1, b: 2 })).toBe(stableKey({ b: 2, a: 1 }));
  });

  it("refetches on Run(query) even with unchanged args", async () => {
    const { runtime, calls } = setup(`u = Query("list")\nTable(u.data ?? [])`);
    runtime.start();
    calls[0].resolve([1]);
    await flush();
    const again = runtime.run({ kind: "action", type: "run", name: "u", source: "query" });
    expect(calls).toHaveLength(2);
    expect(calls[1].args).toEqual({});
    calls[1].resolve([2]);
    expect(await again).toBe(true);
    expect(runtime.snapshot().u.data).toEqual([2]);
  });

  it("polls on refresh with injected timers and stops on dispose", async () => {
    const { timers, advance, pending } = fakeTimers();
    const { runtime, calls } = setup(`u = Query("tick", {}, 0, 5)\nText(u.data)`, { timers });
    runtime.start();
    calls[0].resolve(1);
    await flush();
    advance(4999);
    expect(calls).toHaveLength(1);
    advance(1);
    expect(calls).toHaveLength(2);
    calls[1].resolve(2);
    await flush();
    expect(pending.size).toBe(1);
    runtime.dispose();
    expect(pending.size).toBe(0);
  });

  it("keeps the previous data on error", async () => {
    const { runtime, calls } = setup(`u = Query("list", {}, [])\nTable(u.data)`);
    runtime.start();
    calls[0].resolve([1]);
    await flush();
    void runtime.run({ kind: "action", type: "run", name: "u", source: "query" });
    calls[1].reject(new Error("down"));
    await flush();
    expect(runtime.snapshot().u).toEqual({ status: "error", data: [1], error: "down" });
  });

  it("executes mutations with current args only when run", async () => {
    const { runtime, calls, set } = setup(`$name = "a"\nsave = Mutation("save", {name: $name})\nButton("Save", Run(save))`);
    runtime.start();
    expect(calls).toHaveLength(0);
    set({ name: "z" });
    const result = runtime.run({ kind: "action", type: "run", name: "save", source: "mutation" });
    expect(calls[0]).toMatchObject({ tool: "save", args: { name: "z" } });
    calls[0].resolve({ id: 1 });
    expect(await result).toBe(true);
    expect(runtime.snapshot().save).toEqual({ status: "success", data: { id: 1 }, error: null });
  });

  it("Do stops at the first failure", async () => {
    const forward = vi.fn();
    const { runtime, calls, program, state } = setup(
      `$x = 1\na = Mutation("a")\nb = Mutation("b")\nButton("Go", Do([Run(a), Set($x, 2), Run(b), Send("never")]))`,
      { forward },
    );
    const action = props(evaluate(program, state()).roots[0]).action as Action[];
    const done = runtime.run(action);
    await flush();
    calls[0].reject("nope");
    await flush();
    expect(await done).toBe(false);
    expect(calls).toHaveLength(1);
    expect(state().x).toBe(1);
    expect(forward).not.toHaveBeenCalled();
    expect(runtime.snapshot().a).toMatchObject({ status: "error", error: "nope" });
  });

  it("Do runs everything in order on success and forwards host actions", async () => {
    const forward = vi.fn();
    const { runtime, calls, program, state } = setup(
      `$x = 1\na = Mutation("a", {x: $x})\nButton("Go", Do([Set($x, 2), Run(a), Send("ok")]))`,
      { forward },
    );
    const done = runtime.run(props(evaluate(program, state()).roots[0]).action as Action[]);
    await flush();
    expect(calls[0].args).toEqual({ x: 2 });
    calls[0].resolve(null);
    expect(await done).toBe(true);
    expect(forward).toHaveBeenCalledWith({ kind: "action", type: "send", text: "ok" });
  });

  it("treats a forward returning false, or no forward, as a failure", async () => {
    const send: Action = { kind: "action", type: "send", text: "x" };
    expect(await setup(`Text("a")`).runtime.run(send)).toBe(false);
    expect(await setup(`Text("a")`, { forward: () => false }).runtime.run(send)).toBe(false);
    expect(await setup(`Text("a")`, { forward: () => undefined }).runtime.run(send)).toBe(true);
  });

  it("Reset restores declared defaults and refetches dependent queries", async () => {
    const { runtime, calls, set, state } = setup(`$q = "start"\n$page = 1\nu = Query("list", {q: $q, page: $page})\nTable(u.data ?? [])`);
    runtime.start();
    set({ q: "other", page: 4 });
    expect(calls).toHaveLength(2);
    expect(await runtime.run({ kind: "action", type: "reset", names: ["q", "page"] })).toBe(true);
    expect(state()).toMatchObject({ q: "start", page: 1 });
    expect(calls).toHaveLength(3);
    expect(calls[2].args).toEqual({ q: "start", page: 1 });
  });

  it("chains queries: one reading another's data refetches when it lands", async () => {
    const { runtime, calls } = setup(`user = Query("me", {}, {id: null})\nposts = Query("posts", {author: user.data.id})\nTable(posts.data ?? [])`);
    runtime.start();
    expect(calls.map((c) => c.args)).toEqual([{}, { author: null }]);
    calls[0].resolve({ id: 7 });
    await flush();
    expect(calls[2]).toMatchObject({ tool: "posts", args: { author: 7 } });
    expect(calls[1].signal?.aborted).toBe(true);
  });

  it("reports args that fail to evaluate as an error", () => {
    const { runtime, calls } = setup(`$n = 0\nu = Query("calc", {x: 1 / $n.length})\nText(u.status)`);
    runtime.start();
    expect(calls).toHaveLength(0);
    expect(runtime.snapshot().u.status).toBe("error");
  });
});

describe("probe data paths", () => {
  it("catches a broken error branch of a Query", () => {
    const program = build(`u = Query("a", {}, {rows: []})\nu.status == "error" ? Text(u.error.toUpperCase().nope) : Table(u.data.rows)`);
    const initial = evaluate(program, {});
    expect(initial.diagnostics).toEqual([]);
    const report = probeInteractions(program, {}, initial);
    expect(report.failures.map((f) => f.probe.describe)).toEqual(["after Query u failing"]);
  });

  it("probes Run paths of each Mutation, success and failure", () => {
    const program = build(
      `save = Mutation("save", {})\nStack([Button("Save", Run(save)), save.status == "error" ? Text(save.error.length + 1 + save.oops.x) : null, save.status == "success" ? Text(save.data.id) : null])`,
    );
    const initial = evaluate(program, {});
    expect(initial.diagnostics).toEqual([]);
    const report = probeInteractions(program, {}, initial);
    expect(report.failures.map((f) => f.probe.describe)).toEqual(["after Run(save) succeeding", "after Run(save) failing"]);
    expect(report.failures[0].diagnostics[0].message).toMatch(/needs text|got nothing|null/);
    expect(PROBE_ERROR).toMatch(/failed/);
  });

  it("finds Set actions nested in Do; Mutations no action runs add no probes", () => {
    const program = build(`$n = 1\nm = Mutation("m")\nButton("Go", Do([Set($n, 0)]))\nText(10 / $n + 0)\nText(m.status)`);
    const initial = evaluate(program, initialState(program));
    const report = probeInteractions(program, initialState(program), initial);
    expect(report.failures.map((f) => f.probe.describe)).toEqual(["pressing a button that sets $n to 0"]);
    expect(report.tried).toBe(1);
  });
});
