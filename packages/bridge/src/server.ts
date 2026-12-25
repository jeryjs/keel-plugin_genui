// Server side: answers bridge requests with a fixed set of host-native tools.
// Every failure becomes an error reply; nothing throws across the wire.
import { errorText, isRequest, MAX_RESULT_CHARS, NS, VERSION, type Request, type Response, type ResponseBody } from "./protocol";

/** The slice of Keel's PluginHost the bridge uses (keel-agent plugin-sdk). */
export interface BridgeHost {
  bash(cmd: string, opts?: { cwd?: string; timeoutMs?: number }): Promise<{ ok: boolean; output: string; exitCode?: number; error?: string }>;
  fs: {
    readText(path: string, maxBytes?: number): Promise<string>;
    list(dir?: string): Promise<unknown>;
    glob(pattern: string, dir?: string): Promise<string[]>;
    stat(path: string): Promise<unknown>;
    write(path: string, data: string): Promise<void>;
  };
  scm: { status(): Promise<unknown>; log(path?: string, limit?: number): Promise<unknown> };
  fetch(input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number }): Promise<{
    ok: boolean;
    status: number;
    statusText: string;
    headers: { get(name: string): string | null };
    text(): Promise<string>;
  }>;
  getActiveConversation(options?: { clientId?: string }): unknown;
  prompt(conversationId: string, req: { text: string }): Promise<{ ok: boolean; error?: string }>;
}

type Args = Record<string, unknown>;
type Tool = (host: BridgeHost, args: Args) => Promise<unknown>;

/** Bytes a file read returns at most (Keel's readText cap). */
const MAX_READ_BYTES = 2 * 1024 * 1024;
const SHELL_TIMEOUT_MS = 25_000;

const TOOLS: Record<string, Tool> = {
  shell: async (host, args) => {
    const cmd = str(args, "cmd");
    const cwd = optStr(args, "cwd");
    const result = await host.bash(cmd, { ...(cwd ? { cwd } : {}), timeoutMs: SHELL_TIMEOUT_MS });
    if (!result.ok) {
      const output = result.output.trim();
      throw new Error((result.error ?? `exit ${result.exitCode ?? "?"}`) + (output ? "\n" + output.slice(-2000) : ""));
    }
    return result.output;
  },
  "files.read": (host, args) => host.fs.readText(str(args, "path"), MAX_READ_BYTES),
  "files.list": (host, args) => host.fs.list(optStr(args, "dir") ?? ""),
  "files.glob": (host, args) => host.fs.glob(str(args, "pattern"), optStr(args, "dir")),
  "files.stat": (host, args) => host.fs.stat(str(args, "path")),
  "files.write": async (host, args) => {
    const path = str(args, "path");
    const content = typeof args.content === "string" ? args.content : JSON.stringify(args.content ?? "", null, 2);
    await host.fs.write(path, content);
    return { path, chars: content.length };
  },
  "git.status": (host) => scm(host.scm.status()),
  "git.log": (host, args) => scm(host.scm.log(optStr(args, "path"), typeof args.limit === "number" ? args.limit : undefined)),
  "git.diff": async (host, args) => {
    const path = optStr(args, "path");
    if (path !== undefined && /\s/.test(path)) throw new Error("git.diff: paths with spaces aren't supported");
    return git(host, ["diff", "--no-color", ...(args.staged === true ? ["--staged"] : []), ...(path ? ["--", path] : [])]);
  },
  "git.branch": async (host) => {
    const out = await git(host, ["branch", "--no-color"]);
    const lines = out.split("\n").filter((line) => line.trim() !== "");
    const current = lines.find((line) => line.startsWith("*"))?.slice(1).trim() ?? null;
    return { current, branches: lines.map((line) => line.replace(/^\*?\s*/, "")) };
  },
  http: async (host, args) => {
    const url = str(args, "url");
    if (!/^https?:\/\//i.test(url)) throw new Error("http: url must start with http:// or https://");
    const headers: Record<string, string> = {};
    if (typeof args.headers === "object" && args.headers !== null) for (const [k, v] of Object.entries(args.headers)) headers[k] = String(v);
    let body: string | undefined;
    if (args.body !== undefined && args.body !== null) {
      body = typeof args.body === "string" ? args.body : JSON.stringify(args.body);
      if (typeof args.body !== "string" && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["content-type"] = "application/json";
    }
    const response = await host.fetch(url, { method: optStr(args, "method")?.toUpperCase() ?? "GET", headers, ...(body !== undefined ? { body } : {}), timeoutMs: SHELL_TIMEOUT_MS });
    const text = await response.text();
    const json = /\bjson\b/i.test(response.headers.get("content-type") ?? "");
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`.trim() + (text ? ": " + text.slice(0, 500) : ""));
    if (!json) return text;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  },
};

/** Tool names the bridge answers, sorted. */
export const TOOL_NAMES: readonly string[] = Object.keys(TOOLS).sort();

/** Tools with no side effects, which ui_check may run for real; http only with GET/HEAD. */
export function isReadOnly(tool: string, args: Args): boolean {
  if (tool.startsWith("files.") && tool !== "files.write") return tool in TOOLS;
  if (tool.startsWith("git.")) return tool in TOOLS;
  if (tool === "http") {
    const method = typeof args.method === "string" ? args.method.toUpperCase() : "GET";
    return method === "GET" || method === "HEAD";
  }
  return false;
}

/** Runs one bridge tool by name (the same path a block's Query/Mutation takes). */
export async function runTool(host: BridgeHost, name: string, args: Args): Promise<unknown> {
  const tool = TOOLS[name];
  if (tool === undefined) throw new Error(`Unknown tool "${name}". Available: ${TOOL_NAMES.join(", ")}`);
  return tool(host, args);
}

/** A file as Load (parsed by extension) or Snippet (raw) reads it. */
export async function readFor(host: BridgeHost, path: string, raw: boolean): Promise<unknown> {
  const text = await host.fs.readText(path, MAX_READ_BYTES);
  return raw ? text : parseFile(path, text);
}

/** Handles one client message; null when it isn't a bridge request (other traffic). */
export async function handle(host: BridgeHost, message: unknown, clientId?: string): Promise<Response | null> {
  if (!isRequest(message)) return null;
  let body: ResponseBody;
  try {
    body = cap(await dispatch(host, message, clientId));
  } catch (error) {
    body = { ok: false, error: errorText(error) };
  }
  return { ns: NS, v: VERSION, id: message.id, ...body } as Response;
}

/**
 * Wires the bridge to host.onMessage: replies go to the sending client only
 * (onClientMessage hides the client id, which Send needs). Returns unsubscribe.
 */
export function serveBridge(host: BridgeHost & { onMessage(handler: (payload: unknown, from?: string) => void): () => void; sendTo(clientId: string, payload: unknown): void; broadcast(payload: unknown): void }): () => void {
  return host.onMessage((payload, from) => {
    void handle(host, payload, from).then((reply) => {
      if (reply === null) return;
      if (from) host.sendTo(from, reply);
      else host.broadcast(reply);
    });
  });
}

async function dispatch(host: BridgeHost, request: Request, clientId: string | undefined): Promise<unknown> {
  switch (request.op) {
    case "query":
    case "mutate": {
      const args = typeof request.args === "object" && request.args !== null && !Array.isArray(request.args) ? (request.args as Args) : {};
      return runTool(host, request.tool, args);
    }
    case "read":
      return readFor(host, request.path, request.raw);
    case "send": {
      const conversation = host.getActiveConversation(clientId ? { clientId } : undefined) as { conversationId?: unknown } | null;
      const id = typeof conversation?.conversationId === "string" ? conversation.conversationId : null;
      if (id === null) throw new Error("No active conversation to send to");
      const result = await host.prompt(id, { text: request.text });
      if (!result.ok) throw new Error(result.error ?? "Couldn't send");
      return null;
    }
  }
}

/**
 * Load's parsers. JSON and JSON Lines today; other formats come back as text.
 * Missing vs upstream genui: CSV/TSV, YAML, JUnit/TRX XML, coverage (lcov,
 * Cobertura), lint/tsc reports, HAR, hyperfine, npm/pip outdated, gh runs.
 */
export function parseFile(path: string, text: string): unknown {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
  if (ext === "json") return JSON.parse(text);
  if (ext === "jsonl" || ext === "ndjson") return text.split(/\r?\n/).filter((line) => line.trim() !== "").map((line) => JSON.parse(line));
  return text;
}

/** Keeps a reply under MAX_RESULT_CHARS: strings cut, lists trimmed, anything else refused. */
export function cap(data: unknown, limit = MAX_RESULT_CHARS): ResponseBody {
  const json = JSON.stringify(data ?? null);
  if (json.length <= limit) return { ok: true, data: data ?? null };
  const kb = (n: number) => Math.round(n / 1024) + " KB";
  if (typeof data === "string") {
    return { ok: true, data: data.slice(0, limit) + "\n…", truncated: `text cut from ${kb(json.length)} to ${kb(limit)}` };
  }
  if (Array.isArray(data)) {
    let low = 0;
    let high = data.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (JSON.stringify(data.slice(0, mid)).length <= limit) low = mid;
      else high = mid - 1;
    }
    return { ok: true, data: data.slice(0, low), truncated: `${low} of ${data.length} items (${kb(limit)} cap)` };
  }
  return { ok: false, error: `Result too large: ${kb(json.length)} (cap ${kb(limit)})` };
}

async function git(host: BridgeHost, argv: readonly string[]): Promise<string> {
  return (await TOOLS.shell!(host, { cmd: ["git", ...argv].join(" ") })) as string;
}

/** host.scm returns {ok:false, error} instead of throwing. */
async function scm(result: Promise<unknown>): Promise<unknown> {
  const value = await result;
  if (typeof value === "object" && value !== null && (value as { ok?: unknown }).ok === false) throw new Error(String((value as { error?: unknown }).error ?? "git failed"));
  return value;
}

function str(args: Args, name: string): string {
  const value = args[name];
  if (typeof value !== "string" || value === "") throw new Error(`Missing string argument "${name}"`);
  return value;
}

function optStr(args: Args, name: string): string | undefined {
  const value = args[name];
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new Error(`Argument "${name}" must be a string`);
  return value;
}
