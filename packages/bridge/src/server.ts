// Server side: answers bridge requests with a fixed set of host-native tools.
// Every failure becomes an error reply; nothing throws across the wire.
import { createWebLookups, type WebLookups } from "./web";
import { errorText, isRequest, MAX_RESULT_CHARS, NS, VERSION, type Push, type Request, type Response, type ResponseBody } from "./protocol";
import { cardToolRefusal, settingsOf } from "./settings";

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
    arrayBuffer?(): Promise<ArrayBuffer>;
  }>;
  /** Keel's declarative settings (manifest.settings); absent in tests and previews. */
  getSettings?(): Record<string, unknown>;
  onSettingsChanged?(handler: (values: Record<string, unknown>) => void): () => void;
  getActiveConversation(options?: { clientId?: string }): unknown;
  prompt(conversationId: string, req: { text: string }): Promise<{ ok: boolean; error?: string }>;
}

type Args = Record<string, unknown>;
type Tool = (host: BridgeHost, args: Args) => Promise<unknown>;

/** Bytes a file read returns at most (Keel's readText cap). */
const MAX_READ_BYTES = 2 * 1024 * 1024;
const SHELL_TIMEOUT_MS = 25_000;

const LOOKUPS = new WeakMap<BridgeHost, WebLookups>();
/** The host's web lookups (one cache per host), switched by the webLookups setting (default on). */
export function webFor(host: BridgeHost): WebLookups {
  let lookups = LOOKUPS.get(host);
  if (lookups === undefined) {
    lookups = createWebLookups({ fetch: (url, init) => host.fetch(url, init), enabled: () => host.getSettings?.().webLookups !== false });
    LOOKUPS.set(host, lookups);
  }
  return lookups;
}

function near(value: unknown): { lat: number; lng: number } | null {
  if (typeof value !== "object" || value === null) return null;
  const { lat, lng } = value as Record<string, unknown>;
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

const int = (args: Args, key: string): number => {
  const v = args[key];
  if (typeof v !== "number" || !Number.isInteger(v)) throw new Error(`${key} must be an integer`);
  return v;
};

const TOOLS: Record<string, Tool> = {
  // Web lookups for ImageSearch, Gallery and Map: read-only, cached, behind the webLookups setting.
  "web.search": (host, args) => webFor(host).search(str(args, "query")),
  "web.photo": (host, args) => webFor(host).photo(str(args, "title")),
  "web.geocode": (host, args) => webFor(host).geocode(str(args, "name"), near(args.near)),
  "web.tile": (host, args) => webFor(host).tile(int(args, "z"), int(args, "x"), int(args, "y")),
  "web.image": (host, args) => webFor(host).image(str(args, "url")),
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
  // Project cards (Changes, Commits, PullRequest, Environments). Keel's host runs commands
  // through bash only, so each op builds a fixed argv and admits caller operands (ref, paths,
  // limit) only after a strict allowlist check: nothing a shell would interpret gets through.
  "git.changes": async (host, args) => {
    const target = optStr(args, "target") ?? "uncommitted";
    const paths = Array.isArray(args.paths) ? args.paths.map((p) => safeOperand(p, "path")) : [];
    const range = target === "uncommitted" ? ["HEAD"] : [safeOperand(target, "target") + "...HEAD"];
    const tail = paths.length > 0 ? ["--", ...paths] : [];
    const numstat = await git(host, ["diff", "--no-color", "--numstat", ...range, ...tail]);
    const names = await git(host, ["diff", "--no-color", "--name-status", ...range, ...tail]);
    const untracked = target === "uncommitted" ? await git(host, ["ls-files", "--others", "--exclude-standard", ...tail]) : "";
    return { target, files: changedFiles(numstat, names, untracked) };
  },
  "git.commits": async (host, args) => {
    const limit = typeof args.limit === "number" && Number.isInteger(args.limit) ? Math.min(200, Math.max(1, args.limit)) : 20;
    const out = await git(host, ["log", "-n", String(limit), "--no-color", "--date=iso-strict", "--pretty=format:%H%x1f%an%x1f%ad%x1f%s"]);
    return out.split("\n").filter((l) => l.includes("\x1f")).map((l) => {
      const [sha = "", author = "", date = "", subject = ""] = l.split("\x1f");
      return { sha, author, date, subject };
    });
  },
  "git.pr": async (host) => {
    const fields = "number,title,state,url,isDraft,headRefName,baseRefName,additions,deletions,changedFiles,reviewDecision,author,statusCheckRollup";
    const result = await host.bash(["gh", "pr", "view", "--json", fields].join(" "), { timeoutMs: SHELL_TIMEOUT_MS });
    if (!result.ok) return { available: false, reason: result.output.trim().split("\n").pop() || result.error || "gh pr view failed" };
    try {
      return { available: true, pr: JSON.parse(result.output) as unknown };
    } catch {
      return { available: false, reason: "gh pr view did not return JSON" };
    }
  },
  "git.environments": async (host) => worktrees(await git(host, ["worktree", "list", "--porcelain"])),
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
  if (tool.startsWith("git.") || tool.startsWith("web.")) return tool in TOOLS;
  if (tool === "http") {
    const method = typeof args.method === "string" ? args.method.toUpperCase() : "GET";
    return method === "GET" || method === "HEAD";
  }
  return false;
}

/** Throws when the cardTools setting refuses `name` for a card. */
export function assertCardTool(host: BridgeHost, name: string, args: Args): void {
  const refusal = cardToolRefusal(settingsOf(host).cardTools, name, isReadOnly(name, args));
  if (refusal !== null) throw new Error(refusal);
}

/** The reply size cap in characters, from the maxResultKb setting. */
export function resultLimit(host: BridgeHost): number {
  return settingsOf(host).maxResultKb * 1024;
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
/** Plugin-page requests the bridge forwards to the plugin (gallery data, ui_check); absent ones are refused. */
export interface PageOps {
  gallery?(): unknown;
  check?(spec: string): Promise<unknown>;
  usage?(req: { clear?: boolean; raw?: boolean }): Promise<unknown>;
}

export async function handle(host: BridgeHost, message: unknown, clientId?: string, page: PageOps = {}): Promise<Response | null> {
  if (!isRequest(message)) return null;
  let body: ResponseBody;
  try {
    const data = await dispatch(host, message, clientId, page);
    // Page data (gallery, settings, check reports) is ours, not a card result: no cap.
    body = message.op === "gallery" || message.op === "settings" || message.op === "check" || message.op === "usage" ? { ok: true, data: data ?? null } : cap(data, resultLimit(host));
  } catch (error) {
    body = { ok: false, error: errorText(error) };
  }
  return { ns: NS, v: VERSION, id: message.id, ...body } as Response;
}

/**
 * Wires the bridge to host.onMessage: replies go to the sending client only
 * (onClientMessage hides the client id, which Send needs). Returns unsubscribe.
 */
export function serveBridge(host: BridgeHost & { onMessage(handler: (payload: unknown, from?: string) => void): () => void; sendTo(clientId: string, payload: unknown): void; broadcast(payload: unknown): void }, page: PageOps = {}): () => void {
  const off = host.onMessage((payload, from) => {
    void handle(host, payload, from, page).then((reply) => {
      if (reply === null) return;
      if (from) host.sendTo(from, reply);
      else host.broadcast(reply);
    });
  });
  // Every open page learns new effective settings without asking.
  const offSettings = host.onSettingsChanged?.(() => host.broadcast(settingsPush(host))) ?? (() => {});
  return () => {
    off();
    offSettings();
  };
}

/** The push message carrying `host`'s effective settings. */
export function settingsPush(host: BridgeHost): Push {
  return { ns: NS, v: VERSION, push: "settings", data: settingsOf(host) };
}

async function dispatch(host: BridgeHost, request: Request, clientId: string | undefined, page: PageOps): Promise<unknown> {
  switch (request.op) {
    case "query":
    case "mutate": {
      const args = typeof request.args === "object" && request.args !== null && !Array.isArray(request.args) ? (request.args as Args) : {};
      assertCardTool(host, request.tool, args);
      return runTool(host, request.tool, args);
    }
    case "read":
      return readFor(host, request.path, request.raw);
    case "send": {
      const conversation = host.getActiveConversation(clientId ? { clientId } : undefined) as { conversationId?: unknown } | null;
      const id = typeof conversation?.conversationId === "string" ? conversation.conversationId : null;
      if (id === null) throw new Error("No active conversation to send to");
      const result = await host.prompt(id, { text: request.text });
      // An explicit refusal (e.g. KEEL/ACP chats host.prompt can't reach) is the only case
      // the tab may fall back to its composer; anything else must never trigger a second send.
      return result.ok ? { delivered: true } : { delivered: false, error: result.error ?? "Couldn't send" };
    }
    case "settings":
      return settingsOf(host);
    case "gallery":
      if (!page.gallery) throw new Error("No gallery here");
      return page.gallery();
    case "check":
      if (!page.check) throw new Error("No checker here");
      return page.check(request.spec);
    case "usage":
      if (!page.usage) throw new Error("No usage stats here");
      return page.usage({ clear: request.clear === true, raw: request.raw === true });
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

/** A ref or path a git op may pass on: word characters, dots, slashes, @, +, -; never a leading dash. */
function safeOperand(value: unknown, what: string): string {
  if (typeof value !== "string" || !/^[\w.\/@+-]{1,200}$/.test(value) || value.startsWith("-") || value.includes("..")) throw new Error(`git: unsupported ${what} ${JSON.stringify(value)}`);
  return value;
}

/** `git diff --numstat` + `--name-status` (+ untracked names) as one row per file. */
export function changedFiles(numstat: string, names: string, untracked: string): { path: string; status: string; additions: number | null; deletions: number | null }[] {
  const status = new Map<string, string>();
  for (const line of names.split("\n")) {
    const [code = "", ...rest] = line.split("\t");
    if (code !== "" && rest.length > 0) status.set(rest[rest.length - 1]!, code[0]!);
  }
  const rows = numstat.split("\n").flatMap((line) => {
    const [a, d, ...rest] = line.split("\t");
    if (a === undefined || d === undefined || rest.length === 0) return [];
    const path = rest.join("\t").replace(/^.*\{(.*) => (.*)\}(.*)$/, (_m, _from: string, to: string, end: string) => to + end).replace(/^.* => /, "");
    return [{ path, status: status.get(path) ?? "M", additions: a === "-" ? null : Number(a), deletions: d === "-" ? null : Number(d) }];
  });
  for (const path of untracked.split("\n").map((l) => l.trim()).filter(Boolean)) rows.push({ path, status: "?", additions: null, deletions: null });
  return rows;
}

/** `git worktree list --porcelain` as {path, head, branch, detached, bare}. */
export function worktrees(out: string): { path: string; head: string | null; branch: string | null; detached: boolean; bare: boolean }[] {
  return out.split(/\n\s*\n/).flatMap((block) => {
    const lines = block.split("\n").map((l) => l.trim());
    const path = lines.find((l) => l.startsWith("worktree "))?.slice(9);
    if (path === undefined) return [];
    const branch = lines.find((l) => l.startsWith("branch "))?.slice(7).replace(/^refs\/heads\//, "") ?? null;
    return [{ path, head: lines.find((l) => l.startsWith("HEAD "))?.slice(5) ?? null, branch, detached: lines.includes("detached"), bare: lines.includes("bare") }];
  });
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
