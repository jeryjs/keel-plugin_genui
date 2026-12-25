// The host seam. Components never talk to Keel directly: everything leaving
// the block (answers, links, clipboard, files, RPC) goes through a HostAdapter
// in context. plugin-src/client.ts provides the Keel one; tests use a fake.
import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { Value } from "@genui/lang";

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
  /** Generic request to the plugin server (phase 4 bridge). Null when not wired. */
  rpc: ((method: string, params: unknown) => Promise<unknown>) | null;
  /** Renders mermaid source to SVG markup with the host's mermaid; null/absent shows the source. */
  mermaid?: (source: string) => Promise<string | null>;
  /** A short user-facing notice (copy done, link refused, action failed). */
  notify(message: string, kind?: "info" | "error"): void;
}

/** A default adapter using only browser APIs; send/queue are no-ops until phase 5. */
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
    rpc: null,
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
  /** Runs actions in order; failures are reported via notify, never thrown. */
  run(actions: readonly unknown[]): Promise<void>;
  /** Stable key of this block (msgId:fence or a fallback hash). */
  blockKey: string;
}

export const RuntimeContext = createContext<UiRuntime>({ setValue: () => {}, getValue: () => undefined, run: async () => {}, blockKey: "" });

export function useRuntime(): UiRuntime {
  return useContext(RuntimeContext);
}

/** How many Cards enclose the node: the outermost is the frame, nested ones are flat tiles. */
export const CardDepthContext = createContext(0);
/** True inside a Table cell, where Badges render as a status dot plus text. */
export const InTableContext = createContext(false);
/** The key of the nearest node that asks something (Button, Form, FollowUps). */
export const NodeKeyContext = createContext("");
