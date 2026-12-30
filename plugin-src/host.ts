// The Keel HostAdapter: Send through the server bridge (host.prompt on the
// sender's active conversation), Queue into the composer draft, Diagram with
// Keel's own mermaid, Query/Mutation/Load through the bridge. No Keel patches.
import { bridgeFor, type BridgeContext } from "@genui/bridge/client";
import { isPush } from "@genui/bridge";
import { browserAdapter, setUiSettings, type HostAdapter } from "@genui/ui";

interface WebUiHost {
  compose?(input: { text?: string }): boolean;
}

function webUiHost(): WebUiHost | null {
  return ((globalThis as { __piWebUiHost?: WebUiHost }).__piWebUiHost ?? null);
}

const ADAPTERS = new Map<string, HostAdapter>();

/** One adapter per plugin id, sharing the one bridge client. */
export function keelAdapter(ctx: BridgeContext | undefined): HostAdapter {
  const id = ctx?.pluginId ?? "";
  let adapter = ADAPTERS.get(id);
  if (adapter !== undefined) return adapter;
  const bridge = bridgeFor(ctx);
  if (bridge !== null) syncSettings(bridge);
  adapter = browserAdapter({
    data: bridge,
    send: async (text) => {
      if (bridge === null) throw new Error("Not connected to Keel");
      // A timeout or error may come after host.prompt already posted the message, so
      // only an explicit refusal falls back to the composer (else the answer goes twice).
      const verdict = await bridge.send(text);
      if (!refused(verdict)) return;
      // Keel 0.138's host.prompt only reaches pi chats; KEEL/ACP chats answer through the composer.
      if (draftText().trim() !== "") throw new Error("Not sent: your message box has a draft. Send or clear it, then click again.");
      if (!composeAndSubmit(text)) throw new Error((verdict as { error?: string }).error ?? "Couldn't send");
    },
    // Keel's compose appends to the draft on a new line, so queued answers stack.
    queue: (text) => {
      if (!webUiHost()?.compose?.({ text })) throw new Error("No composer to queue into");
    },
    mermaid: renderMermaid,
    notify: (message, kind) => (kind === "error" ? console.warn("[genui]", message) : undefined),
  });
  ADAPTERS.set(id, adapter);
  return adapter;
}

/** Drafts text into Keel's composer (no send); false when there is no composer. */
export function insertIntoChat(text: string): boolean {
  return webUiHost()?.compose?.({ text }) === true;
}

const SYNCED = new WeakSet<object>();

/** Keeps the UI settings equal to the server's effective ones: one fetch, then pushes. */
export function syncSettings(bridge: { settings(): Promise<unknown>; onSettings(listener: (s: unknown) => void): () => void; onCompose?(listener: (text: string) => void): () => void }): void {
  if (SYNCED.has(bridge)) return;
  SYNCED.add(bridge);
  const apply = (s: unknown) => {
    if (typeof s === "object" && s !== null) setUiSettings(s as Record<string, unknown>);
  };
  bridge.onSettings(apply);
  bridge.settings().then(apply, () => {});
}

/** Keel's window event carrying server pushes to plugin clients. */
export const PLUGIN_DATA_EVENT = "pi-web-ui:plugin-data";

/**
 * /genui on engines host.prompt can't reach: the server pushes "compose" and this tab sends it
 * through its composer. Listens on Keel's window event, so it works before any card has rendered
 * (the manifest's preload loads this module at startup). Returns unsubscribe.
 */
export function listenForCompose(pluginId: string, target: EventTarget = globalThis as unknown as EventTarget, submit: (text: string) => unknown = composeAndSubmit): () => void {
  const onData = (event: Event) => {
    const detail = (event as CustomEvent<{ pluginId?: unknown; payload?: unknown }>).detail;
    if (detail?.pluginId !== pluginId || !isPush(detail.payload) || detail.payload.push !== "compose") return;
    submit(detail.payload.data.text);
  };
  if (typeof target.addEventListener !== "function") return () => {};
  target.addEventListener(PLUGIN_DATA_EVENT, onData);
  return () => target.removeEventListener(PLUGIN_DATA_EVENT, onData);
}

/**
 * Drafts `text` into Keel's composer and submits it (the submit logic is a lazy chunk).
 * False when there is no composer; a draft that can't be submitted is logged.
 */
/** True when the server says host.prompt refused the text (nothing was posted). */
export function refused(verdict: unknown): boolean {
  return typeof verdict === "object" && verdict !== null && (verdict as { delivered?: unknown }).delivered === false;
}

/** The composer's current draft, so a fallback never submits what the user is typing. */
export function draftText(doc: Document = document): string {
  const el = doc.querySelector<HTMLElement>('[data-pi-anchor="composer"] textarea, [data-pi-anchor="composer"] [contenteditable="true"]');
  return el === null ? "" : el instanceof HTMLTextAreaElement ? el.value : (el.textContent ?? "");
}

export function composeAndSubmit(text: string): boolean {
  if (!webUiHost()?.compose?.({ text })) return false;
  void import("./submit")
    .then((m) => m.submitDraft(text))
    .then((how) => { if (how === null) console.warn("[genui] composed the request but could not submit it; it is in the draft"); }, (e: unknown) => console.warn("[genui] submit failed:", e));
  return true;
}

interface Mermaid {
  initialize(config: Record<string, unknown>): void;
  render(id: string, source: string): Promise<{ svg: string }>;
}

let mermaid: Promise<Mermaid> | null = null;
let renders = 0;

/**
 * Keel's mermaid chunk is content-hashed per release. Its main bundle (always
 * loaded) holds the literal import("./mermaid.core-<hash>.js"), so read that
 * script (from the HTTP cache), find the path and import it relative to it.
 * Resource timing would only list it after Keel itself drew a diagram.
 */
export async function resolveMermaidUrl(sources: readonly string[] = moduleScripts(), fetcher: typeof fetch = fetch): Promise<string> {
  const scripts = sources.filter((src) => /\/assets\/index-[^/]+\.js$/.test(src));
  for (const src of scripts) {
    const body = await (await fetcher(src)).text();
    const hit = /["'`](\.\/mermaid\.core-[\w-]+\.js)["'`]/.exec(body);
    if (hit?.[1]) return new URL(hit[1], src).href;
  }
  throw new Error("Keel's mermaid not found");
}

function moduleScripts(): string[] {
  return [...document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')].map((s) => s.src);
}

function loadMermaid(): Promise<Mermaid> {
  mermaid ??= resolveMermaidUrl()
    .then((url) => import(/* @vite-ignore */ url) as Promise<{ default: Mermaid }>)
    .then((mod) => mod.default);
  mermaid.catch(() => (mermaid = null));
  return mermaid;
}

export async function renderMermaid(source: string): Promise<string | null> {
  try {
    const api = await loadMermaid();
    const dark = document.documentElement.dataset.theme !== "light" && matchMedia?.("(prefers-color-scheme: dark)").matches !== false;
    api.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark ? "dark" : "base" });
    const { svg } = await api.render("genui-mermaid-" + ++renders, source);
    return svg;
  } catch {
    return null;
  }
}
