// One ```ui block: compile (streaming-aware) → evaluate → render, with its
// $state kept in the module-level block store (see store.ts for why).
import { render } from "preact";
import { useCallback, useEffect, useMemo, useReducer, useState } from "preact/hooks";
import { compileStreaming } from "@genui/catalog";
import { evaluate, formatDiagnostics, initialState, type Diagnostic, type Program, type Value } from "@genui/lang";
import { runActions } from "./actions";
import { browserAdapter, HostContext, RuntimeContext, type HostAdapter, type UiRuntime } from "./host";
import { RenderNodes } from "./render";
import { BLOCK_CLASS, blockRecord, fallbackKey, migrateBlock, resolveKeyAfterMount, type BlockRecord } from "./store";
import { CSS } from "./theme";
import "./components";

/** How long a broken block must stay unchanged before its diagnostics show (the reply may still be writing it). */
export const SETTLE_MS = 1200;

export interface BlockProps {
  code: string;
  /** Resolved store key; may change once (fallback → msgId:fence). */
  storeKey: string;
  host: HostAdapter;
}

export function Block({ code, storeKey, host }: BlockProps) {
  const compiled = useMemo(() => compileStreaming(code), [code]);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (compiled.complete) return;
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [compiled]);
  const broken = !compiled.complete && settled;
  if (compiled.program === null) {
    return broken ? <Diagnostics items={compiled.diagnostics} /> : <div class="g-pending" role="status" aria-label="Loading UI" />;
  }
  return (
    <>
      <Live program={compiled.program} storeKey={storeKey} host={host} />
      {broken ? <Diagnostics items={compiled.diagnostics} /> : null}
    </>
  );
}

function Diagnostics({ items }: { items: readonly Diagnostic[] }) {
  const errors = items.filter((item) => item.severity === "error");
  const shown = (errors.length > 0 ? errors : items).slice(0, 3);
  if (shown.length === 0) return null;
  const more = (errors.length > 0 ? errors : items).length - shown.length;
  return <pre class="g-diag" role="alert">{formatDiagnostics(shown) + (more > 0 ? `\n…and ${more} more` : "")}</pre>;
}

function Live({ program, storeKey, host }: { program: Program; storeKey: string; host: HostAdapter }) {
  const record: BlockRecord = blockRecord(storeKey);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const initial = useMemo(() => initialState(program), [program]);
  const state: Record<string, Value> = {};
  for (const [name, value] of Object.entries(initial)) state[name] = Object.hasOwn(record.changed, name) ? (record.changed[name] as Value) : value;
  const setValue = useCallback(
    (name: string, value: Value) => {
      const current = blockRecord(storeKey);
      current.changed = { ...current.changed, [name]: value };
      bump(0);
    },
    [storeKey],
  );
  const runtime = useMemo<UiRuntime>(() => ({ setValue, getValue: (name) => { const changed = blockRecord(storeKey).changed; return Object.hasOwn(changed, name) ? changed[name] : initial[name]; }, run: (list) => runActions(host, setValue, list), blockKey: storeKey }), [setValue, host, storeKey, initial]);
  const { roots, diagnostics } = evaluate(program, state);
  const errors = diagnostics.filter((d) => d.severity === "error");
  return (
    <RuntimeContext.Provider value={runtime}>
      <div class="g-root">
        <RenderNodes nodes={roots} isolate />
        {roots.length === 0 && errors.length > 0 ? <Diagnostics items={errors} /> : null}
      </div>
    </RuntimeContext.Provider>
  );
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
export function renderBlock(code: string, _ctx?: RenderContext, host: HostAdapter = browserAdapter()): HTMLElement {
  const el = document.createElement("div");
  el.className = BLOCK_CLASS;
  const fallback = fallbackKey(code);
  const early = blockRecord(fallback);
  if (early.height !== null) el.style.minHeight = early.height + "px";
  const root = attachShadowRoot(el, CSS);
  const mount = document.createElement("div");
  root.appendChild(mount);
  const draw = (key: string) =>
    render(
      <HostContext.Provider value={host}>
        <Block code={code} storeKey={key} host={host} />
      </HostContext.Provider>,
      mount,
    );
  draw(fallback);
  resolveKeyAfterMount(el, (key) => {
    const final = key ?? fallback;
    const record = migrateBlock(fallback, final);
    if (final !== fallback) draw(final);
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
