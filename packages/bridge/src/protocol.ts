// Wire format between a block (browser) and the plugin server. One channel,
// Keel's ctx.send → host.onMessage(payload, clientId) → host.sendTo(clientId).
// Every message carries `ns` and `v` so other plugin traffic and future
// protocol versions are ignored, never misread.

export const NS = "genui";
export const VERSION = 1;

/** Largest result (JSON text) a reply carries; bigger strings and lists are cut. */
export const MAX_RESULT_CHARS = 512 * 1024;
/** How long the client waits for a reply. */
export const TIMEOUT_MS = 30_000;

interface Envelope {
  readonly ns: typeof NS;
  readonly v: typeof VERSION;
  readonly id: string;
}

export type Request = Envelope &
  (
    | { readonly op: "query" | "mutate"; readonly tool: string; readonly args: unknown }
    /** A file for `Load` (parsed by extension) or `Snippet` (raw text). */
    | { readonly op: "read"; readonly path: string; readonly raw: boolean }
    /** Text sent as the user's next message in the sender's active conversation. */
    | { readonly op: "send"; readonly text: string }
    /** The effective plugin settings (see settings.ts). */
    | { readonly op: "settings" }
    /** The gallery examples (name → source), for the Plugin page. */
    | { readonly op: "gallery" }
    /** ui_check's report on a spec, for the Plugin page's playground. */
    | { readonly op: "check"; readonly spec: string }
    /** Usage stats for the Plugin page (summary, or raw entries); `clear` empties them first. */
    | { readonly op: "usage"; readonly clear?: boolean; readonly raw?: boolean }
  );

export type Op = Request["op"];

/**
 * Server → client, unrequested. "settings": the effective settings changed (to every client).
 * "compose": draft data.text into this client's composer and send it (/genui on engines
 * host.prompt can't reach).
 */
export type Push =
  | { readonly ns: typeof NS; readonly v: typeof VERSION; readonly push: "settings"; readonly data: unknown }
  | { readonly ns: typeof NS; readonly v: typeof VERSION; readonly push: "compose"; readonly data: { readonly text: string } };

/** The push asking one client to send `text` through its composer. */
export function composePush(text: string): Push {
  return { ns: NS, v: VERSION, push: "compose", data: { text } };
}

export type Response = Envelope &
  (
    | { readonly ok: true; readonly data: unknown; /** Set when the result was cut to fit MAX_RESULT_CHARS. */ readonly truncated?: string }
    | { readonly ok: false; readonly error: string }
  );

type Untagged<T> = T extends unknown ? Omit<T, keyof Envelope> : never;
export type RequestBody = Untagged<Request>;
export type ResponseBody = Untagged<Response>;

function tagged(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && (value as Record<string, unknown>).ns === NS && (value as Record<string, unknown>).v === VERSION && typeof (value as Record<string, unknown>).id === "string";
}

export function isRequest(value: unknown): value is Request {
  if (!tagged(value)) return false;
  switch (value.op) {
    case "query":
    case "mutate":
      return typeof value.tool === "string";
    case "read":
      return typeof value.path === "string" && typeof value.raw === "boolean";
    case "send":
      return typeof value.text === "string";
    case "settings":
    case "gallery":
    case "usage":
      return true;
    case "check":
      return typeof value.spec === "string";
    default:
      return false;
  }
}

export function isResponse(value: unknown): value is Response {
  return tagged(value) && typeof value.ok === "boolean" && !("op" in value);
}

export function isPush(value: unknown): value is Push {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  if (v.ns !== NS || v.v !== VERSION || "id" in v) return false;
  if (v.push === "settings") return true;
  return v.push === "compose" && typeof (v.data as { text?: unknown } | null)?.text === "string";
}

export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  if (typeof error === "string") return error;
  return String(error);
}
