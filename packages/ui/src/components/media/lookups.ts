// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/webLookups.ts.
// The page side of the server's web lookups (bridge tools web.*): answers are kept
// for the page's lifetime, so a re-render, a repeated search or a map panned back
// over the same streets asks the server once. Failures are dropped so a later render retries.
import { useEffect, useState } from "preact/hooks";
import type { Value } from "@genui/lang";
import type { BlockData } from "../../host";

export interface FoundImage {
  readonly url: string; readonly width: number; readonly height: number; readonly title: string;
  readonly creator: string; readonly license: string; readonly licenseUrl: string | null; readonly sourceUrl: string;
  readonly articleUrl?: string;
}
export interface Located { readonly lat: number; readonly lng: number }

export const NO_HOST = "web lookups need Keel";
const LIMIT = 600;
const memo = new Map<string, Promise<unknown>>();
const settled = new Map<string, unknown>();

/** One web.* call through the bridge, shared by every block on the page. */
export function lookup<T>(data: BlockData | null, tool: string, args: Record<string, Value>): Promise<T> {
  if (data === null) return Promise.reject(new Error(NO_HOST));
  const key = tool + " " + JSON.stringify(args);
  let pending = memo.get(key);
  if (pending === undefined) {
    pending = data.query(tool, args as Value);
    memo.set(key, pending);
    if (memo.size > LIMIT) memo.delete(memo.keys().next().value as string);
    pending.then((v) => {
      settled.set(key, v);
      if (settled.size > LIMIT) settled.delete(settled.keys().next().value as string);
    }, () => memo.delete(key));
  }
  return pending as Promise<T>;
}

/** An answer already on the page, without asking; undefined otherwise. */
export function peek<T>(tool: string, args: Record<string, Value>): T | undefined {
  return settled.get(tool + " " + JSON.stringify(args)) as T | undefined;
}

export function errorOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
export const isOff = (cause: unknown): boolean => /web lookups are off/i.test(errorOf(cause));

export type Lookup<T> =
  | { readonly status: "loading" }
  | { readonly status: "ok"; readonly value: T }
  | { readonly status: "off" }
  | { readonly status: "missing"; readonly error: string };

/** A lookup as render state; `args` null skips it. */
export function useLookup<T>(data: BlockData | null, tool: string, args: Record<string, Value> | null): Lookup<T> {
  const key = args === null ? "" : JSON.stringify(args);
  const known = args === null ? undefined : peek<T>(tool, args);
  const [state, setState] = useState<{ key: string; value: Lookup<T> } | null>(null);
  useEffect(() => {
    if (args === null || known !== undefined) return;
    let live = true;
    lookup<T>(data, tool, args).then(
      (value) => live && setState({ key, value: { status: "ok", value } }),
      (cause) => live && setState({ key, value: isOff(cause) ? { status: "off" } : { status: "missing", error: errorOf(cause) } }),
    );
    return () => void (live = false);
  }, [data, tool, key]);
  if (known !== undefined) return { status: "ok", value: known };
  return state !== null && state.key === key ? state.value : { status: "loading" };
}

/** A Commons photo as a data URL fetched by the server (the page never calls Wikimedia itself). */
export function usePhotoUrl(data: BlockData | null, url: string | null): Lookup<string> {
  return useLookup<string>(data, "web.image", url === null ? null : { url });
}

export const reducedMotion = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
