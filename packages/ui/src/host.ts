// The host seam. Components never talk to Keel directly: everything leaving
// the block (answers, links, clipboard, files, RPC) goes through a HostAdapter
// in context. plugin-src/client.ts provides the Keel one; tests use a fake.
import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { DataHost, LoadedData, Value } from "@genui/lang";

/** Query/Mutation calls plus the file reads Load and Snippet need (the plugin bridge). */
export interface BlockData extends DataHost {
  read(path: string, raw: boolean): Promise<LoadedData>;
}

export interface HostAdapter {
  /** Sends text as the user's next message (Send, a choice Button, FollowUps, Form). */
  send(text: string): void | Promise<void>;
  /** Drafts text into the composer without sending (Queue). */
  queue(text: string): void | Promise<void>;
  /** Opens an http(s) URL. */
  openUrl(url: string): void;
  /** Copies text; resolves false when the clipboard refused. */
  copy(text: string): Promise<boolean>;
  /** Opens a workspace file, null where the host has no file viewer. */
  openFile: ((path: string, line?: number) => boolean | Promise<boolean>) | null;
  /** An <img> URL for a path or https URL, or null when it can't be shown. */
  imageUrl(src: string): string | null;
  /** Tool calls and file reads through the plugin server; null outside Keel (previews, tests). */
  data: BlockData | null;
  /** Renders mermaid source to SVG markup with the host's mermaid; null/absent shows the source. */
  mermaid?: (source: string) => Promise<string | null>;
  /** A short user-facing notice (copy done, link refused, action failed). */
  notify(message: string, kind?: "info" | "error"): void;
}

/** A default adapter using only browser APIs; send/queue are no-ops without a host. */
export function browserAdapter(overrides: Partial<HostAdapter> = {}): HostAdapter {
  return {
    send: () => {},
    queue: () => {},
    openUrl: (url) => {
      if (/^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener,noreferrer");
    },
    copy: async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    },
    openFile: null,
    imageUrl: (src) => (/^(https?:|data:image\/)/i.test(src) ? src : null),
    data: null,
    notify: () => {},
    ...overrides,
  };
}

export const HostContext = createContext<HostAdapter>(browserAdapter());

export function useHost(): HostAdapter {
  return useContext(HostContext);
}

/** What rendered components may do to their block: state and actions. */
export interface UiRuntime {
  setValue(name: string, value: Value): void;
  /** The latest value of a $state, including changes not rendered yet (two clicks in one frame). */
  getValue(name: string): Value | undefined;
  /** Runs actions in order (stops at the first failure); failures are reported via notify, never thrown. */
  run(actions: readonly unknown[]): Promise<void>;
  /** Sends a choice's text as the user's answer and records it, so the block folds its choices. */
  answer(text: string): Promise<void>;
  /** Answers this block sent; empty until it sent one. */
  sent: readonly string[];
  /** A file Load/Snippet read (raw for Snippet); undefined while loading. */
  file(path: string, raw: boolean): LoadedData | undefined;
  /** Stable key of this block (msgId:fence or a fallback hash). */
  blockKey: string;
}

export const RuntimeContext = createContext<UiRuntime>({ setValue: () => {}, getValue: () => undefined, run: async () => {}, answer: async () => {}, sent: [], file: () => undefined, blockKey: "" });

export function useRuntime(): UiRuntime {
  return useContext(RuntimeContext);
}

/** How many Cards enclose the node: the outermost is the frame, nested ones are flat tiles. */
export const CardDepthContext = createContext(0);
/** True inside a Table cell, where Badges render as a status dot plus text. */
export const InTableContext = createContext(false);
/** The key of the nearest node that asks something (Button, Form, FollowUps). */
export const NodeKeyContext = createContext("");
