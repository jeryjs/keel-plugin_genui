// Browser side: a DataHost over Keel's renderer ctx (send/onData), plus the
// file reads Load/Snippet need and Send. One instance per plugin id, shared
// by every block, so a page holds one listener and one id sequence.
import type { AbortSignalLike, DataHost, LoadedData, Value } from "@genui/lang";
import { isPush, isResponse, NS, TIMEOUT_MS, VERSION, type RequestBody, type Response } from "./protocol";

/** Keel's renderer ctx, as far as the bridge needs it. */
export interface BridgeContext {
  readonly pluginId?: string;
  readonly send?: (payload: unknown) => void;
  readonly onData?: unknown;
}

type OnData = (handler: (payload: unknown) => void) => () => void;

interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
  cleanup(): void;
}

export interface BridgeOptions {
  readonly timeoutMs?: number;
}

export class BridgeClient implements DataHost {
  private readonly pending = new Map<string, Pending>();
  private readonly prefix = Math.random().toString(36).slice(2, 8);
  private seq = 0;
  private readonly timeoutMs: number;
  private readonly unsubscribe: () => void;
  private readonly pushListeners = new Set<(settings: unknown) => void>();
  private readonly composeListeners = new Set<(text: string) => void>();

  constructor(
    private readonly post: (payload: unknown) => void,
    onData: OnData,
    options: BridgeOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
    this.unsubscribe = onData((payload) => this.receive(payload));
  }

  query(tool: string, args: Value, signal?: AbortSignalLike): Promise<unknown> {
    return this.request({ op: "query", tool, args }, signal);
  }

  mutate(tool: string, args: Value, signal?: AbortSignalLike): Promise<unknown> {
    return this.request({ op: "mutate", tool, args }, signal);
  }

  /** Reads a file for Load (parsed) or Snippet (raw); never rejects. */
  async read(path: string, raw: boolean): Promise<LoadedData> {
    try {
      return { ok: true, value: (await this.request({ op: "read", path, raw })) as Value };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /** Sends text as the user's next message in this client's active conversation. */
  /** Resolves to the server's verdict: `{delivered: false}` only when host.prompt refused the text. */
  async send(text: string): Promise<unknown> {
    return this.request({ op: "send", text });
  }

  /** The server's effective settings now (op "settings"). */
  settings(): Promise<unknown> {
    return this.request({ op: "settings" });
  }

  /** Calls `listener` with new effective settings whenever the server pushes them. Returns unsubscribe. */
  onSettings(listener: (settings: unknown) => void): () => void {
    this.pushListeners.add(listener);
    return () => void this.pushListeners.delete(listener);
  }

  /** Calls `listener` when the server asks this client to send text through its composer. Returns unsubscribe. */
  onCompose(listener: (text: string) => void): () => void {
    this.composeListeners.add(listener);
    return () => void this.composeListeners.delete(listener);
  }

  /** Requests in flight. */
  get size(): number {
    return this.pending.size;
  }

  dispose(): void {
    this.unsubscribe();
    for (const [id, entry] of this.pending) this.settle(id, entry, () => entry.reject(new Error("bridge closed")));
  }

  request(body: RequestBody, signal?: AbortSignalLike): Promise<unknown> {
    if (signal?.aborted) return Promise.reject(abortError());
    const id = this.prefix + "-" + (++this.seq).toString(36);
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        const entry = this.pending.get(id);
        if (entry) this.settle(id, entry, () => reject(abortError()));
      };
      const timer = setTimeout(() => {
        const entry = this.pending.get(id);
        if (entry) this.settle(id, entry, () => reject(new Error(`${describe(body)} timed out after ${Math.round(this.timeoutMs / 1000)}s`)));
      }, this.timeoutMs);
      signal?.addEventListener("abort", onAbort);
      this.pending.set(id, { resolve, reject, timer, cleanup: () => signal?.removeEventListener("abort", onAbort) });
      try {
        this.post({ ns: NS, v: VERSION, id, ...body });
      } catch (error) {
        const entry = this.pending.get(id);
        if (entry) this.settle(id, entry, () => reject(error instanceof Error ? error : new Error(String(error))));
      }
    });
  }

  private receive(payload: unknown): void {
    if (isPush(payload)) {
      if (payload.push === "compose") for (const listener of [...this.composeListeners]) listener(payload.data.text);
      else for (const listener of [...this.pushListeners]) listener(payload.data);
      return;
    }
    if (!isResponse(payload)) return;
    const entry = this.pending.get(payload.id);
    if (entry === undefined) return; // aborted, timed out, or another tab's reply
    const response: Response = payload;
    this.settle(payload.id, entry, () => (response.ok ? entry.resolve(response.data) : entry.reject(new Error(response.error))));
  }

  private settle(id: string, entry: Pending, finish: () => void): void {
    this.pending.delete(id);
    clearTimeout(entry.timer);
    entry.cleanup();
    finish();
  }
}

function describe(body: RequestBody): string {
  return body.op === "query" || body.op === "mutate" ? body.tool : body.op === "read" ? "reading " + body.path : body.op;
}

function abortError(): Error {
  const error = new Error("aborted");
  error.name = "AbortError";
  return error;
}

const CLIENTS = new Map<string, BridgeClient>();

/** The shared client for ctx's plugin, or null when ctx can't talk to the server (tests, previews). */
export function bridgeFor(ctx: BridgeContext | undefined): BridgeClient | null {
  if (ctx === undefined || typeof ctx.send !== "function" || typeof ctx.onData !== "function") return null;
  const id = ctx.pluginId ?? "";
  let client = CLIENTS.get(id);
  if (client === undefined) {
    client = new BridgeClient(ctx.send, ctx.onData as OnData);
    CLIENTS.set(id, client);
  }
  return client;
}
