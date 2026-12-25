# 02-data-actions

Status: [x] spec  [x] plan  [x] code  [x] verify  [x] close

Query/Mutation data sources and the Run/Reset/Do actions. `packages/lang` stays pure (no DOM, Node or network). It validates statements, evaluates reads and actions to plain data, and ships a framework-agnostic `DataRuntime` that drives a host-supplied `DataHost`.

## Syntax

    name = Query("tool", {args}?, default?, refresh?)
    name = Mutation("tool", {args}?)
    Run(name)            Reset($a, $b, …)            Do([action, action, …])

- **Statement-only.** `Query(...)`/`Mutation(...)` must be the whole value of a named statement. Using one anywhere else (e.g. `Table(Query("x").data)`, `Run(Mutation("x"))`, `[Query("x")]`) is an error with a fix-it: *write `users = Query("list_users", {})` on its own line, then read `users.data` here*.
- `tool`: a non-empty **string literal**.
- `args`: any expression. It may read `$state`, named values, `Load(...)` and other sources (`user.data.id`). If omitted it is `{}`. Positional arguments only.
- `default` (Query only): the `data` value until a call succeeds. If omitted it is `null`.
- `refresh` (Query only): polling interval in seconds, a **number literal ≥ 1** (`null` means none).
- The names `Query`/`Mutation` are reserved: a named function can't use them.

## Reading results

`name` evaluates to `{status, data, error}`:

| field | value |
|---|---|
| `status` | `"idle"` \| `"loading"` \| `"success"` \| `"error"` |
| `data` | last successful result; the Query's `default` before one (Mutation: `null`); **kept** while refetching and after a failure |
| `error` | the last failure's message, else `null` |

`name.data.rows`, `name.status == "error" ? … : …` and `name.error ?? ""` all work as ordinary expressions.

**Bare reference decision:** a bare `name` passed **directly as a component argument** means `name.data` (`Table(cols, users)` ≡ `Table(cols, users.data)`). Everywhere else (operators, methods, `keys()`, object/list literals, templates) a bare name is the full `{status, data, error}` object. This keeps the common case short and still gives a bare name the same meaning however deeply it is nested. Use `.data` explicitly when in doubt.

## Actions (descriptors, never executed in lang)

| call | descriptor |
|---|---|
| `Run(q)` | `{kind:"action", type:"run", name, source:"query"}`: refetch, even if args are unchanged |
| `Run(m)` | `{kind:"action", type:"run", name, source:"mutation"}`: execute with args read **now** |
| `Reset($a, $b)` | `{kind:"action", type:"reset", names:["a","b"]}`: restore declared initial values |
| `Do([a, b])` | `{kind:"action", type:"do", actions:[…]}`: sequential; stops at the first failure |

`Run` takes only the name of a Query/Mutation statement, and may appear before that statement. `Reset` takes at least one `$state`. Passing a source to an `actions` param without `Run` (`Button("Go", save)`) is an error that suggests `Run(save)`. The Button and List row `action` params (`kind: "actions"`) accept the new descriptors as they are, so the catalog needed no change.

**What counts as a failure in `Do`:**
- a `Run` whose call rejects or whose args fail to evaluate;
- a forwarded action whose handler returns or resolves `false`, or throws;
- any forwarded action when the host gave no `forward`.

`Set`/`Reset` always succeed.

## Runtime API (`@genui/lang`)

    interface DataHost {
      query(tool: string, args: Value, signal?: AbortSignalLike): Promise<unknown>;
      mutate(tool: string, args: Value, signal?: AbortSignalLike): Promise<unknown>;
    }
    new DataRuntime({ program, host, getState, setState, forward?, data?, timers?, createAbortController? })
      .start()                 // fetch every Query (idempotent)
      .sync()                  // after external state changes: refetch Queries whose args changed
      .run(action | actions)   // Promise<boolean>, never rejects
      .setData(loaded)         // new Load results, then sync
      .snapshot()              // SourceSnapshots; pass to evaluate(program, state, data, snapshots)
      .subscribe(fn)           // returns unsubscribe
      .dispose()               // abort in-flight calls, clear timers
    evaluate(program, state, data?, sources?)   // sources: name → {status, data?, error}
    sourceArgs(program, name, state, data?, sources?)

- Args are compared by an order-independent JSON key (`stableKey`). Calls in flight with equal args are deduped. When the args change, the stale call is aborted and its late result is dropped.
- A Query settling triggers `sync()`, so chained Queries (e.g. `posts` reading `user.data.id`) refetch.
- After each settle, `refresh` reschedules the Query through the injected `timers`. If none are injected it falls back to `globalThis` timers, and if those don't exist polling is off. `AbortController` falls back the same way, then to a minimal built-in one.
- Results are normalized to JSON values (`undefined` → `null`). If the args fail to evaluate, the source goes to `error` without calling the host. If the args are waiting on a `Load`, the source waits without reporting anything.
- `Set`/`Reset` go through `setState` and then `sync()`. `send`/`copy`/`openUrl` (and future host actions) go to `forward`.

## Probe

`probeInteractions(program, state, initial, data?, sources?)` now tries data paths first, within `MAX_PROBES`:
- each Query failing (`after Query u failing`);
- each Mutation that a rendered action `Run`s, once succeeding with `data: null` (`after Run(save) succeeding`) and once failing with `PROBE_ERROR` (`after Run(save) failing`).

`Set` actions nested in `Do` are probed too. `Probe` gained a `kind: "state" | "source"` discriminant. `describe` is unchanged, so `scripts/verify.mjs` needs no change.

## Tests / fixtures

- `packages/lang/src/data.test.ts` covers:
  - parsing and validation, including the inline diagnostic;
  - `.status/.data/.error` and the bare-name unwrap;
  - action descriptors;
  - DataRuntime: refetch on change, dedupe, abort, refresh with fake timers, Do stop/forward, Reset, chaining;
  - the probe.
- `packages/catalog/src/data-fixtures.test.ts` exports `DATA_FIXTURES` (`query-search`, `mutation-form`, `query-refresh`, `query-chain`) for `gallery/`. Each one compiles, renders and passes every probe against the real catalog.