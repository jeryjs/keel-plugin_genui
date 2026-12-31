// One ```ui block: compile (streaming-aware) → evaluate → render, with its
// $state kept in the module-level block store (see store.ts for why).
import { render } from "preact";
import { useCallback, useEffect, useMemo, useReducer, useState } from "preact/hooks";
import { CATALOG, compileStreaming } from "@genui/catalog";
import { collectLoads, dataKey, DataRuntime, evaluate, formatDiagnostics, initialState, type Action, type Diagnostic, type Program, type Value } from "@genui/lang";
import { forwardTo } from "./actions";
import { browserAdapter, HostContext, RuntimeContext, type BlockData, type HostAdapter, type UiRuntime } from "./host";
import { isAction } from "./values";
import { RenderNodes } from "./render";
import { BLOCK_CLASS, blockRecord, fallbackKey, migrateBlock, notify, resolveKeyAfterMount, type BlockRecord } from "./store";
import { CSS } from "./theme";
import { trackMotion } from "./settings";
import { SourceToggle, SOURCE_CSS } from "./source";
import { Icon } from "./icons";
import "./components";

/** How long a broken block must stay unchanged before its diagnostics show (the reply may still be writing it). */
export const SETTLE_MS = 1200;

export interface BlockProps {
  code: string;
  /** Resolved store key; may change once (fallback → msgId:fence). */
  storeKey: string;
  /** True once storeKey is final: only then do Queries start and files load, so a remount's interim record never calls. */
  keyed?: boolean;
  host: HostAdapter;
}

export function Block({ code, storeKey, host, keyed = true }: BlockProps) {
  const compiled = useMemo(() => compileStreaming(code), [code]);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (compiled.complete) return;
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [compiled]);
  const broken = !compiled.complete && settled;
  // A finished block that still fails: the lazy render-time fixes may render it with no round-trip.
  const [fixed, setFixed] = useState<ReturnType<typeof compileStreaming> | null>(null);
  useEffect(() => {
    setFixed(null);
    if (broken) import("@genui/catalog/fixes").then((m) => setFixed({ ...m.compileFixed(code, CATALOG), complete: true }), () => {});
  }, [broken, code]);
  if (fixed?.program) return <Live program={fixed.program} notes={fixed.diagnostics} code={code} complete={keyed} keyed={keyed} storeKey={storeKey} host={host} />;
  if (compiled.program === null) {
    return broken ? <Diagnostics items={compiled.diagnostics} /> : <div class="g-pending" role="status" aria-label="Loading UI" />;
  }
  return (
    <>
      <Live program={compiled.program} notes={compiled.diagnostics} code={code} complete={compiled.complete && keyed} keyed={keyed} storeKey={storeKey} host={host} />
      {broken ? <Diagnostics items={compiled.diagnostics} /> : null}
    </>
  );
}

/** A compact callout: icon, the first problem, the rest in a collapsed "+N more" (never hidden; the source toggle has the code). */
export function Diagnostics({ items }: { items: readonly Diagnostic[] }) {
  const errors = items.filter((item) => item.severity === "error");
  const list = errors.length > 0 ? errors : items;
  if (list.length === 0) return null;
  const [first, ...rest] = list;
  return (
    <div class="g-diag" role="alert">
      <Icon name="alerttriangle" class="g-diag-i" size={14} />
      <div class="g-grow">
        <div class="g-diag-m">{formatDiagnostics([first!])}</div>
        {rest.length > 0 ? (
          <details class="g-diag-more">
            <summary>+{rest.length} more</summary>
            <pre>{formatDiagnostics(rest)}</pre>
          </details>
        ) : null}
      </div>
    </div>
  );
}

function Live({ program, notes, code, complete, keyed, storeKey, host }: { program: Program; notes: readonly Diagnostic[]; code: string; complete: boolean; keyed: boolean; storeKey: string; host: HostAdapter }) {
  const record: BlockRecord = blockRecord(storeKey);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const current = blockRecord(storeKey);
    const listener = () => bump(0);
    current.listeners.add(listener);
    return () => void current.listeners.delete(listener);
  }, [storeKey]);
  const [initial, startErrors] = useMemo(() => {
    const out: Diagnostic[] = [];
    return [initialState(program, record.data, out), out] as const;
  }, [program, record.data]);
  const runtimeFor = useCallback(() => ensureRuntime(blockRecord(storeKey), program, code, host), [storeKey, program, code, host]);
  // Queries start once the block is complete, never on a half-written prefix.
  useEffect(() => {
    if (complete) runtimeFor().start();
  }, [complete, runtimeFor]);
  // Files Load and Snippet read, through the bridge.
  useEffect(() => {
    if (keyed) readFiles(blockRecord(storeKey), program, host);
  }, [keyed, storeKey, program, host]);
  const state = stateOf(record, initial);
  const setValue = useCallback(
    (name: string, value: Value) => {
      const current = blockRecord(storeKey);
      current.changed = { ...current.changed, [name]: value };
      notify(current);
      current.live?.runtime.sync();
    },
    [storeKey],
  );
  const answer = useCallback((text: string) => answerFrom(blockRecord(storeKey), host, text), [storeKey, host]);
  const runtime = useMemo<UiRuntime>(
    () => ({
      setValue,
      getValue: (name) => {
        const changed = blockRecord(storeKey).changed;
        return Object.hasOwn(changed, name) ? changed[name] : initial[name];
      },
      run: async (list) => {
        await runtimeFor().run(list.filter(isAction) as unknown as Action[]);
      },
      answer,
      sent: record.sent,
      file: (path, raw) => blockRecord(storeKey).data.get(dataKey({ path, raw })),
      blockKey: storeKey,
    }),
    [setValue, storeKey, initial, runtimeFor, answer, record.sent],
  );
  const sources = record.live?.code === code ? record.live.runtime.snapshot() : {};
  const { roots, diagnostics } = evaluate(program, state, record.data, sources);
  // Errors no Error node shows (a failed $state initializer, a part a renderer dropped) go under the card.
  const shown = new Set<string>();
  errorNodes(roots, shown);
  const loose = [...startErrors, ...diagnostics].filter((d) => d.severity === "error" && !shown.has(d.message));
  const fixes = [...new Set([...notes, ...diagnostics].filter((d) => d.message.startsWith(FIXED)).map((d) => d.message.slice(FIXED.length)))];
  return (
    <RuntimeContext.Provider value={runtime}>
      <div class="g-root">
        <RenderNodes nodes={roots} isolate />
        {loose.length > 0 ? <Diagnostics items={loose} /> : null}
        {fixes.length > 0 ? (
          <details class="g-fix">
            <summary>auto-fixed</summary>
            {fixes.map((fix) => <div key={fix}>{fix}</div>)}
          </details>
        ) : null}
      </div>
    </RuntimeContext.Provider>
  );
}

const FIXED = "auto-fixed: ";

/** Collects the messages of the Error nodes in `value` (roots and their props). */
function errorNodes(value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) for (const item of value) errorNodes(item, into);
  else if (typeof value === "object" && value !== null) {
    const node = value as { kind?: unknown; type?: unknown; props?: Record<string, unknown> };
    if (node.kind === "node" && node.type === "Error") into.add(String(node.props?.message));
    else for (const item of Object.values(node.kind === "node" ? (node.props ?? {}) : node)) errorNodes(item, into);
  }
}

function stateOf(record: BlockRecord, initial: Record<string, Value>): Record<string, Value> {
  const state: Record<string, Value> = {};
  for (const [name, value] of Object.entries(initial)) state[name] = Object.hasOwn(record.changed, name) ? (record.changed[name] as Value) : value;
  return state;
}

const OFFLINE: BlockData = {
  query: () => Promise.reject(new Error("Not connected to Keel")),
  mutate: () => Promise.reject(new Error("Not connected to Keel")),
  read: async () => ({ ok: false, error: "Not connected to Keel" }),
};

/** The block's DataRuntime for this code, made once and kept in the store across re-invocations. */
export function ensureRuntime(record: BlockRecord, program: Program, code: string, host: HostAdapter): DataRuntime {
  if (record.live?.code === code) return record.live.runtime;
  record.live?.runtime.dispose();
  const runtime: DataRuntime = new DataRuntime({
    program,
    host: host.data ?? OFFLINE,
    data: record.data,
    getState: () => stateOf(record, initialState(program, record.data)),
    setState: (patch) => {
      record.changed = { ...record.changed, ...patch };
      notify(record);
    },
    forward: forwardTo(host, (text) => answerFrom(record, host, text)),
  });
  runtime.subscribe(() => notify(record));
  record.live = { code, runtime };
  return runtime;
}

async function answerFrom(record: BlockRecord, host: HostAdapter, text: string): Promise<void> {
  await host.send(text);
  record.sent = [...record.sent, text];
  notify(record);
}

const READING = new WeakMap<BlockRecord, Set<string>>();

function readFiles(record: BlockRecord, program: Program, host: HostAdapter): void {
  if (host.data === null) return;
  const data = host.data;
  let reading = READING.get(record);
  if (reading === undefined) READING.set(record, (reading = new Set()));
  for (const request of collectLoads(program)) {
    const key = dataKey(request);
    if (record.data.has(key) || reading.has(key)) continue;
    reading.add(key);
    void data.read(request.path, request.raw).then((loaded) => {
      reading.delete(key);
      record.data = new Map(record.data).set(key, loaded);
      record.live?.runtime.setData(record.data);
      notify(record);
    });
  }
}

/** Keel's attachShadowRoot pattern (plugin-sdk client-utils), with our stylesheet. */
export function attachShadowRoot(host: HTMLElement, css: string): ShadowRoot | HTMLElement {
  let shadow = host.shadowRoot;
  if (!shadow) {
    try {
      shadow = host.attachShadow({ mode: "open" });
    } catch {
      shadow = host.shadowRoot;
    }
  }
  const root: ShadowRoot | HTMLElement = shadow ?? host;
  root.replaceChildren();
  const style = document.createElement("style");
  style.textContent = css;
  root.appendChild(style);
  return root;
}

/** Keel's renderer ctx (only what we read). */
export interface RenderContext {
  readonly pluginId?: string;
  readonly send?: (message: unknown) => void;
  readonly onData?: unknown;
}

/**
 * Keel renderer entry: called again with a fresh element on every code change
 * while streaming, and on remount. State lives in the block store, so a new
 * element picks up where the last one left off.
 */
/** Keel's reasoning containers: the inline panel, the tool inspector's thinking view and the thinking log inspector. */
export const REASONING = ".thinking, .thinking-body, .tool-inspector-thinking-container, .pi-we-inspector-thinking-text, .thinking-inspector-content, .thinking-markdown";

/** Renderer options; the Plugin page gallery turns the `</>` source toggle off (it has its own). */
export interface RenderOptions {
  readonly source?: boolean;
}

export function renderBlock(code: string, _ctx?: RenderContext, host: HostAdapter = browserAdapter(), options: RenderOptions = {}): HTMLElement {
  const source = options.source !== false;
  const el = document.createElement("div");
  el.className = BLOCK_CLASS;
  trackMotion(el);
  const fallback = fallbackKey(code);
  const early = blockRecord(fallback);
  if (early.height !== null) el.style.minHeight = early.height + "px";
  const root = attachShadowRoot(el, source ? CSS + SOURCE_CSS : CSS);
  const mount = document.createElement("div");
  root.appendChild(mount);
  const draw = (key: string, keyed: boolean) =>
    render(
      <HostContext.Provider value={host}>
        <Block code={code} storeKey={key} host={host} keyed={keyed} />
        {source && keyed ? <SourceToggle code={code} recordKey={key} host={host} /> : null}
      </HostContext.Provider>,
      mount,
    );
  draw(fallback, false);
  resolveKeyAfterMount(el, (key) => {
    // Reasoning is a draft the model thinks aloud in: show the source, run nothing (no state, no queries).
    if (el.closest(REASONING) !== null) {
      render(<pre class="g-pre">{code}</pre>, mount);
      return;
    }
    const final = key ?? fallback;
    const record = migrateBlock(fallback, final);
    // Entrance fade only for a block first seen while its reply still streams (keyed per msgId:fence): never history or a remount.
    if (!record.entered && record.height === null && !compileStreaming(code).complete) el.setAttribute("data-enter", "");
    record.entered = true;
    draw(final, true);
    if (record.height !== null) el.style.minHeight = record.height + "px";
    if (typeof ResizeObserver === "function") {
      // Remember the settled height so a remount reserves it (no jump while scrolling).
      const observer = new ResizeObserver(() => {
        if (!el.isConnected) return observer.disconnect();
        const height = mount.getBoundingClientRect().height;
        if (height > 0) {
          blockRecord(final).height = height;
          el.style.minHeight = "";
        }
      });
      observer.observe(mount);
    }
  });
  return el;
}
