// Block store: per-block UI state that outlives the DOM element.
//
// Why module-level: Keel calls renderers.ui(code, ctx) again with a brand-new
// element on every code change while a reply streams, and remounts rows when
// they scroll back into view. Component state (useState) dies with each
// element, so the values the user moved ($state) and the height the block
// last settled at live here instead, keyed per block.
//
// Why msgId:fenceIndex: the renderer is not told which message or fence it
// renders. After mount the element sits inside [data-msg-id], and its index
// among that message's .genui-block elements identifies the fence; both are
// stable across streaming re-invocations and remounts. Before mount (the
// first render happens on a detached element) or outside a message (tests,
// previews) there is no message, so the key falls back to a hash of the
// code's $state declarations: stable while the rest of the block streams in.
// When the real key resolves, the fallback record migrates to it.
import type { DataRuntime, LoadedData, Value } from "@genui/lang";

export interface BlockRecord {
  /** $state values the user changed (keys without `// Block store: per-block UI state that outlives the DOM element.
//
// Why module-level: Keel calls renderers.ui(code, ctx) again with a brand-new
// element on every code change while a reply streams, and remounts rows when
// they scroll back into view. Component state (useState) dies with each
// element, so the values the user moved ($state) and the height the block
// last settled at live here instead, keyed per block.
//
// Why msgId:fenceIndex: the renderer is not told which message or fence it
// renders. After mount the element sits inside [data-msg-id], and its index
// among that message's .genui-block elements identifies the fence; both are
// stable across streaming re-invocations and remounts. Before mount (the
// first render happens on a detached element) or outside a message (tests,
// previews) there is no message, so the key falls back to a hash of the
// code's $state declarations: stable while the rest of the block streams in.
// When the real key resolves, the fallback record migrates to it.
). */
  changed: Record<string, Value>;
  /** Height in px the block last settled at, to reserve on remount. */
  height: number | null;
  /** Files Load/Snippet read, keyed by dataKey. Replaced (never mutated) when one arrives. */
  data: ReadonlyMap<string, LoadedData>;
  /** The block's data runtime and the complete code it runs; survives streaming re-invocations. */
  live: { readonly code: string; readonly runtime: DataRuntime } | null;
  /** A ```app block's localStorage (the frame's opaque origin has none of its own). */
  appStorage: Record<string, string> | null;
  /** Answers this block sent, in order (spec 05): its choices fold to these. */
  sent: string[];
  /** Mounted views to re-render when the record changes outside them. */
  readonly listeners: Set<() => void>;
}

function newRecord(): BlockRecord {
  return { changed: {}, height: null, data: new Map(), live: null, appStorage: null, sent: [], listeners: new Set() };
}

/** Re-renders every view of the record. */
export function notify(record: BlockRecord): void {
  for (const listener of [...record.listeners]) listener();
}

function drop(record: BlockRecord): void {
  record.live?.runtime.dispose();
  record.live = null;
  record.listeners.clear();
}

/** Most blocks a page keeps; the least recently used are dropped. */
export const MAX_BLOCKS = 500;

const blocks = new Map<string, BlockRecord>();

/** The record for `key`, created if missing; marks it most recently used. */
export function blockRecord(key: string): BlockRecord {
  let record = blocks.get(key);
  if (record === undefined) {
    record = newRecord();
  } else {
    blocks.delete(key);
  }
  blocks.set(key, record);
  while (blocks.size > MAX_BLOCKS) {
    const oldest = blocks.keys().next().value;
    if (oldest === undefined) break;
    const evicted = blocks.get(oldest);
    blocks.delete(oldest);
    if (evicted !== undefined) drop(evicted);
  }
  return record;
}

export function hasBlock(key: string): boolean {
  return blocks.has(key);
}

export function blockCount(): number {
  return blocks.size;
}

export function clearBlocks(): void {
  for (const record of blocks.values()) drop(record);
  blocks.clear();
}

/**
 * Moves the record at `from` to `to` unless `to` already has one (a remount
 * finds its own record first). Returns the record now at `to`.
 */
export function migrateBlock(from: string, to: string): BlockRecord {
  if (from === to) return blockRecord(to);
  const source = blocks.get(from);
  if (source !== undefined) {
    blocks.delete(from);
    // A remount finds its own record: the interim one is dropped with anything it started.
    if (blocks.has(to)) drop(source);
    else blocks.set(to, source);
  }
  return blockRecord(to);
}

/** FNV-1a, base 36. */
export function hash(input: string): string {
  let h = 0x811c9dc5;
  for (let index = 0; index < input.length; index++) {
    h ^= input.charCodeAt(index);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** The `$name = …` lines of a spec: what identifies a block before mount. */
export function stateDeclarations(code: string): string {
  return code
    .split("\n")
    .filter((line) => /^\s*\$[A-Za-z_]\w*\s*=/.test(line))
    .map((line) => line.trim())
    .join("\n");
}

export function fallbackKey(code: string): string {
  return "h:" + hash(stateDeclarations(code));
}

export const BLOCK_CLASS = "genui-block";

/** msgId:fenceIndex once `el` sits inside a Keel message, else null. */
export function mountedKey(el: Element): string | null {
  const message = el.closest("[data-msg-id]");
  if (message === null) return null;
  const id = message.getAttribute("data-msg-id");
  if (!id) return null;
  const fences = Array.from(message.querySelectorAll("." + BLOCK_CLASS));
  const index = fences.indexOf(el);
  return index < 0 ? null : id + ":" + index;
}

/**
 * Calls `done` with the mounted key once `el` is connected (Keel attaches the
 * element after the renderer returns), or with null after `frames` tries.
 */
export function resolveKeyAfterMount(el: Element, done: (key: string | null) => void, frames = 30): () => void {
  let cancelled = false;
  let left = frames;
  const tick = () => {
    if (cancelled) return;
    if (el.isConnected) {
      done(mountedKey(el));
      return;
    }
    if (left-- <= 0) {
      done(null);
      return;
    }
    schedule(tick);
  };
  tick();
  return () => {
    cancelled = true;
  };
}

function schedule(callback: () => void): void {
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => callback());
  else setTimeout(callback, 16);
}
