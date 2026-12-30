import { describe, expect, it, vi } from "vitest";
import { BridgeClient } from "./client";
import { cap, handle, parseFile, serveBridge, TOOL_NAMES, type BridgeHost } from "./server";
import { isRequest, isResponse, NS, VERSION } from "./protocol";

function fakeHost(overrides: Partial<BridgeHost> = {}): BridgeHost {
  return {
    bash: vi.fn(async (cmd: string) => (cmd.startsWith("fail") ? { ok: false, output: "boom out", exitCode: 2, error: "Command failed" } : { ok: true, output: "ran " + cmd })),
    fs: {
      readText: vi.fn(async (path: string) => (path === "a.json" ? '{"x":1}' : path === "a.jsonl" ? '{"a":1}\n{"a":2}\n' : "line1\nline2")),
      list: vi.fn(async () => [{ name: "src", type: "dir" }]),
      glob: vi.fn(async () => ["a.ts"]),
      stat: vi.fn(async () => ({ name: "a", type: "file", size: 3, mtime: 1 })),
      write: vi.fn(async () => {}),
    },
    scm: { status: vi.fn(async () => ({ branch: "main" })), log: vi.fn(async () => ({ ok: false, error: "not a repo" })) },
    fetch: vi.fn(async (url: string) => ({
      ok: !url.includes("404"),
      status: url.includes("404") ? 404 : 200,
      statusText: url.includes("404") ? "Not Found" : "OK",
      headers: { get: () => (url.includes("json") ? "application/json; charset=utf-8" : "text/plain") },
      text: async () => (url.includes("json") ? '{"hi":true}' : "plain"),
    })),
    getActiveConversation: vi.fn((opts?: { clientId?: string }) => (opts?.clientId === "c1" ? { conversationId: "conv-1" } : null)),
    prompt: vi.fn(async () => ({ ok: true })),
    ...overrides,
  };
}

const req = (body: Record<string, unknown>) => ({ ns: NS, v: VERSION, id: "r1", ...body });

describe("protocol", () => {
  it("recognizes tagged requests and responses only", () => {
    expect(isRequest(req({ op: "query", tool: "shell", args: {} }))).toBe(true);
    expect(isRequest(req({ op: "read", path: "a", raw: false }))).toBe(true);
    expect(isRequest({ op: "query", tool: "shell", id: "1" })).toBe(false);
    expect(isRequest(req({ op: "nope" }))).toBe(false);
    expect(isRequest({ ...req({ op: "send", text: "x" }), v: 99 })).toBe(false);
    expect(isResponse(req({ ok: true, data: 1 }))).toBe(true);
    expect(isResponse(req({ op: "send", text: "x" }))).toBe(false);
  });
});

describe("server dispatcher", () => {
  it("ignores non-bridge traffic", async () => {
    expect(await handle(fakeHost(), { __host: "logs" })).toBeNull();
  });

  it("runs shell through host.bash and reports failures as data", async () => {
    const host = fakeHost();
    expect(await handle(host, req({ op: "query", tool: "shell", args: { cmd: "ls -la", cwd: "src" } }))).toMatchObject({ id: "r1", ok: true, data: "ran ls -la" });
    expect(host.bash).toHaveBeenCalledWith("ls -la", expect.objectContaining({ cwd: "src" }));
    const failed = await handle(host, req({ op: "mutate", tool: "shell", args: { cmd: "fail now" } }));
    expect(failed).toMatchObject({ ok: false });
    expect((failed as { error: string }).error).toMatch(/Command failed[\s\S]*boom out/);
  });

  it("maps files.* to host.fs", async () => {
    const host = fakeHost();
    expect(await handle(host, req({ op: "query", tool: "files.list", args: {} }))).toMatchObject({ ok: true, data: [{ name: "src" }] });
    expect(await handle(host, req({ op: "query", tool: "files.glob", args: { pattern: "**/*.ts" } }))).toMatchObject({ data: ["a.ts"] });
    expect(await handle(host, req({ op: "query", tool: "files.stat", args: { path: "a" } }))).toMatchObject({ data: { size: 3 } });
    expect(await handle(host, req({ op: "query", tool: "files.read", args: { path: "x.txt" } }))).toMatchObject({ data: "line1\nline2" });
    expect(await handle(host, req({ op: "mutate", tool: "files.write", args: { path: "o.json", content: { a: 1 } } }))).toMatchObject({ ok: true, data: { path: "o.json" } });
    expect(host.fs.write).toHaveBeenCalledWith("o.json", '{\n  "a": 1\n}');
  });

  it("maps git.* to host.scm or fixed git argv", async () => {
    const host = fakeHost();
    expect(await handle(host, req({ op: "query", tool: "git.status", args: {} }))).toMatchObject({ ok: true, data: { branch: "main" } });
    expect(await handle(host, req({ op: "query", tool: "git.log", args: {} }))).toMatchObject({ ok: false, error: "not a repo" });
    await handle(host, req({ op: "query", tool: "git.diff", args: { path: "a.ts", staged: true } }));
    expect(host.bash).toHaveBeenLastCalledWith("git diff --no-color --staged -- a.ts", expect.anything());
    const branch = await handle(fakeHost({ bash: async () => ({ ok: true, output: "  dev\n* main\n" }) }), req({ op: "query", tool: "git.branch", args: {} }));
    expect(branch).toMatchObject({ data: { current: "main", branches: ["dev", "main"] } });
  });

  it("answers the project git ops with fixed argv and refuses unsafe operands", async () => {
    const host = fakeHost({ bash: vi.fn(async (cmd: string) => ({ ok: true, output: cmd.includes("--numstat") ? "3\t1\tsrc/a.ts\n-\t-\tlogo.png" : cmd.includes("--name-status") ? "M\tsrc/a.ts\nA\tlogo.png" : cmd.includes("ls-files") ? "new.md\n" : "" })) });
    const changes = await handle(host, req({ op: "query", tool: "git.changes", args: { paths: ["src"] } }));
    expect(changes).toMatchObject({ ok: true, data: { files: [{ path: "src/a.ts", status: "M", additions: 3 }, { path: "logo.png", status: "A", additions: null }, { path: "new.md", status: "?" }] } });
    expect(host.bash).toHaveBeenCalledWith("git diff --no-color --numstat HEAD -- src", expect.anything());
    await handle(host, req({ op: "query", tool: "git.changes", args: { target: "origin/main" } }));
    expect(host.bash).toHaveBeenCalledWith("git diff --no-color --numstat origin/main...HEAD", expect.anything());
    for (const bad of ["main; rm -rf ~", "-o", "$(id)", "a..b", "a b"]) {
      expect(await handle(host, req({ op: "query", tool: "git.changes", args: { target: bad } }))).toMatchObject({ ok: false });
      expect(await handle(host, req({ op: "query", tool: "git.changes", args: { paths: [bad] } }))).toMatchObject({ ok: false });
    }
    const log = fakeHost({ bash: vi.fn(async () => ({ ok: true, output: "abc\x1fjeryjs\x1f2026-12-25T10:00:00+01:00\x1ffeat: x" })) });
    expect(await handle(log, req({ op: "query", tool: "git.commits", args: { limit: 5 } }))).toMatchObject({ data: [{ sha: "abc", author: "jeryjs", subject: "feat: x" }] });
    expect(log.bash).toHaveBeenCalledWith(expect.stringMatching(/^git log -n 5 /), expect.anything());
    const nogh = fakeHost({ bash: vi.fn(async () => ({ ok: false, output: "no pull requests found", exitCode: 1 })) });
    expect(await handle(nogh, req({ op: "query", tool: "git.pr", args: {} }))).toMatchObject({ ok: true, data: { available: false, reason: "no pull requests found" } });
    const wt = fakeHost({ bash: vi.fn(async () => ({ ok: true, output: "worktree /r\nHEAD abc\nbranch refs/heads/main\n\nworktree /r2\nHEAD def\ndetached\n" })) });
    expect(await handle(wt, req({ op: "query", tool: "git.environments", args: {} }))).toMatchObject({ data: [{ path: "/r", branch: "main" }, { path: "/r2", detached: true, branch: null }] });
  });

  it("fetches http and parses JSON by content type", async () => {
    const host = fakeHost();
    expect(await handle(host, req({ op: "query", tool: "http", args: { url: "https://x/json" } }))).toMatchObject({ data: { hi: true } });
    expect(await handle(host, req({ op: "query", tool: "http", args: { url: "https://x/txt" } }))).toMatchObject({ data: "plain" });
    expect(await handle(host, req({ op: "query", tool: "http", args: { url: "https://x/404" } }))).toMatchObject({ ok: false, error: expect.stringContaining("404") });
    expect(await handle(host, req({ op: "query", tool: "http", args: { url: "file:///etc" } }))).toMatchObject({ ok: false });
    await handle(host, req({ op: "mutate", tool: "http", args: { url: "https://x/json", method: "post", body: { a: 1 } } }));
    expect(host.fetch).toHaveBeenLastCalledWith("https://x/json", expect.objectContaining({ method: "POST", body: '{"a":1}', headers: { "content-type": "application/json" } }));
  });

  it("lists available tools for an unknown one and checks args", async () => {
    const reply = await handle(fakeHost(), req({ op: "query", tool: "mcp.call", args: {} }));
    expect(reply).toMatchObject({ ok: false });
    expect((reply as { error: string }).error).toContain(TOOL_NAMES.join(", "));
    expect(await handle(fakeHost(), req({ op: "query", tool: "shell", args: {} }))).toMatchObject({ ok: false, error: expect.stringContaining('"cmd"') });
  });

  it("reads files for Load (parsed) and Snippet (raw)", async () => {
    const host = fakeHost();
    expect(await handle(host, req({ op: "read", path: "a.json", raw: false }))).toMatchObject({ data: { x: 1 } });
    expect(await handle(host, req({ op: "read", path: "a.json", raw: true }))).toMatchObject({ data: '{"x":1}' });
    expect(await handle(host, req({ op: "read", path: "a.jsonl", raw: false }))).toMatchObject({ data: [{ a: 1 }, { a: 2 }] });
    expect(parseFile("x.log", "t")).toBe("t");
  });

  it("sends to the sending client's active conversation", async () => {
    const host = fakeHost();
    expect(await handle(host, req({ op: "send", text: "yes" }), "c1")).toMatchObject({ ok: true });
    expect(host.prompt).toHaveBeenCalledWith("conv-1", { text: "yes" });
    expect(await handle(host, req({ op: "send", text: "yes" }), "other")).toMatchObject({ ok: false, error: expect.stringContaining("No active conversation") });
  });

  it("caps large results and notes the truncation", () => {
    expect(cap("x".repeat(50), 20)).toMatchObject({ ok: true, truncated: expect.stringContaining("cut") });
    const list = cap(Array.from({ length: 100 }, (_, i) => i), 50);
    expect(list.ok && Array.isArray(list.data) && JSON.stringify(list.data).length <= 50).toBe(true);
    expect(list).toMatchObject({ truncated: expect.stringMatching(/of 100 items/) });
    expect(cap({ big: "x".repeat(50) }, 20)).toMatchObject({ ok: false });
  });

  it("reports a refused send as delivered: false instead of an error", async () => {
    const host = { ...fakeHost(), prompt: async () => ({ ok: false, error: "unknown conversation" }) };
    expect(await handle(host as never, req({ op: "send", text: "yes" }), "c1")).toMatchObject({ ok: true, data: { delivered: false, error: "unknown conversation" } });
  });
  it("serveBridge replies to the sender only", async () => {
    let handler: ((payload: unknown, from?: string) => void) | null = null;
    const sendTo = vi.fn();
    const host = { ...fakeHost(), onMessage: (h: typeof handler) => ((handler = h), () => {}), sendTo, broadcast: vi.fn() };
    serveBridge(host as never);
    handler!(req({ op: "query", tool: "files.glob", args: { pattern: "*" } }), "c9");
    await vi.waitFor(() => expect(sendTo).toHaveBeenCalledWith("c9", expect.objectContaining({ id: "r1", ok: true })));
  });
});

describe("client", () => {
  function pair(host = fakeHost(), timeoutMs = 1000) {
    let listener: ((payload: unknown) => void) | null = null;
    const posted: unknown[] = [];
    const client = new BridgeClient(
      (payload) => {
        posted.push(payload);
        void handle(host, payload, "c1").then((reply) => listener?.(reply));
      },
      (h) => ((listener = h), () => (listener = null)),
      { timeoutMs },
    );
    return { client, posted };
  }

  it("round-trips queries, mutations, reads and send", async () => {
    const { client } = pair();
    expect(await client.query("files.glob", { pattern: "*" })).toEqual(["a.ts"]);
    await expect(client.mutate("shell", { cmd: "fail" })).rejects.toThrow(/Command failed/);
    expect(await client.read("a.json", false)).toEqual({ ok: true, value: { x: 1 } });
    expect(await client.read("a.json", true)).toEqual({ ok: true, value: '{"x":1}' });
    await expect(client.send("hi")).resolves.toEqual({ delivered: true });
    expect(client.size).toBe(0);
  });

  it("aborts and times out, dropping late replies", async () => {
    let listener: ((payload: unknown) => void) | null = null;
    const posted: { id: string }[] = [];
    const client = new BridgeClient((p) => posted.push(p as { id: string }), (h) => ((listener = h), () => {}), { timeoutMs: 20 });
    const controller = new AbortController();
    const aborted = client.query("shell", { cmd: "x" }, controller.signal);
    controller.abort();
    await expect(aborted).rejects.toThrow("aborted");
    await expect(client.query("shell", { cmd: "y" })).rejects.toThrow(/timed out/);
    listener!({ ns: NS, v: VERSION, id: posted[1]!.id, ok: true, data: 1 });
    expect(client.size).toBe(0);
    expect(new Set(posted.map((p) => p.id)).size).toBe(2);
  });
});
