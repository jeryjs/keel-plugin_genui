import { describe, expect, it, vi } from "vitest";
import { cardToolRefusal, DEFAULT_SETTINGS, readSettings } from "./settings";
import { handle, serveBridge, type BridgeHost } from "./server";
import { isPush, NS, VERSION } from "./protocol";
import { BridgeClient } from "./client";

function host(settings: Record<string, unknown> = {}): BridgeHost & { bash: ReturnType<typeof vi.fn> } {
  return {
    bash: vi.fn(async () => ({ ok: true, output: "x".repeat(200 * 1024) })),
    fs: { readText: vi.fn(async () => "t"), list: vi.fn(async () => []), glob: vi.fn(async () => []), stat: vi.fn(async () => ({})), write: vi.fn(async () => {}) },
    scm: { status: vi.fn(async () => ({ branch: "main" })), log: vi.fn(async () => []) },
    fetch: vi.fn(async () => ({ ok: true, status: 200, statusText: "OK", headers: { get: () => "text/plain" }, text: async () => "ok" })),
    getSettings: () => settings,
    getActiveConversation: () => null,
    prompt: async () => ({ ok: true }),
  } as never;
}
const req = (body: Record<string, unknown>) => ({ ns: NS, v: VERSION, id: "r1", ...body });

describe("readSettings", () => {
  it("uses defaults for missing or invalid values", () => {
    expect(readSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(readSettings({ instructions: "loud", cardTools: 3, animations: "no", appNetwork: 1 })).toEqual(DEFAULT_SETTINGS);
  });
  it("accepts every valid mode", () => {
    for (const m of ["always", "command", "off"]) expect(readSettings({ instructions: m }).instructions).toBe(m);
    expect(readSettings({}).checkTool).toBe(false);
    expect(readSettings({ checkTool: true }).checkTool).toBe(true);
    expect(readSettings({ checkTool: "yes" }).checkTool).toBe(false);
    expect(readSettings({}).autoRepair).toBe(true);
    expect(readSettings({ autoRepair: false }).autoRepair).toBe(false);
    expect(readSettings({}).usageStats).toBe(true);
    expect(readSettings({ usageStats: false }).usageStats).toBe(false);
    expect(readSettings({ usageStats: "no" }).usageStats).toBe(true);
    for (const m of ["read", "all", "off"]) expect(readSettings({ cardTools: m }).cardTools).toBe(m);
    expect(readSettings({ appNetwork: true, animations: false, webLookups: false })).toMatchObject({ appNetwork: true, animations: false, webLookups: false });
  });
  it("clamps maxResultKb to 64–4096 and liveContexts to 1–12", () => {
    expect(readSettings({ maxResultKb: 10 }).maxResultKb).toBe(64);
    expect(readSettings({ maxResultKb: 99999 }).maxResultKb).toBe(4096);
    expect(readSettings({ maxResultKb: "128" }).maxResultKb).toBe(128);
    expect(readSettings({ liveContexts: 0 }).liveContexts).toBe(1);
    expect(readSettings({ liveContexts: 40 }).liveContexts).toBe(12);
    expect(readSettings({ liveContexts: NaN }).liveContexts).toBe(6);
  });
});

describe("cardTools", () => {
  it("classifies per mode", () => {
    expect(cardToolRefusal("all", "shell", false)).toBeNull();
    expect(cardToolRefusal("read", "files.read", true)).toBeNull();
    expect(cardToolRefusal("read", "shell", false)).toMatch(/read-only/);
    expect(cardToolRefusal("off", "files.read", true)).toMatch(/off/);
    expect(cardToolRefusal("off", "web.search", true)).toBeNull();
  });
  it("read blocks shell, files.write and http POST on the server; allows reads and GET", async () => {
    const h = host({ cardTools: "read" });
    expect(await handle(h, req({ op: "mutate", tool: "shell", args: { cmd: "ls" } }))).toMatchObject({ ok: false, error: expect.stringMatching(/read-only/) });
    expect(h.bash).not.toHaveBeenCalled();
    expect(await handle(h, req({ op: "mutate", tool: "files.write", args: { path: "a", content: "b" } }))).toMatchObject({ ok: false });
    expect(h.fs.write).not.toHaveBeenCalled();
    expect(await handle(h, req({ op: "mutate", tool: "http", args: { url: "https://x.test", method: "POST" } }))).toMatchObject({ ok: false });
    expect(await handle(h, req({ op: "query", tool: "files.read", args: { path: "a" } }))).toMatchObject({ ok: true, data: "t" });
    expect(await handle(h, req({ op: "query", tool: "git.status", args: {} }))).toMatchObject({ ok: true });
  });
  it("off disables the bridge's tools", async () => {
    const h = host({ cardTools: "off" });
    expect(await handle(h, req({ op: "query", tool: "files.read", args: { path: "a" } }))).toMatchObject({ ok: false, error: expect.stringMatching(/off/) });
  });
  it("all runs side-effecting tools", async () => {
    const h = host({ cardTools: "all" });
    expect(await handle(h, req({ op: "mutate", tool: "shell", args: { cmd: "ls" } }))).toMatchObject({ ok: true });
  });
});

describe("maxResultKb", () => {
  it("caps replies at the setting", async () => {
    const small = await handle(host({ maxResultKb: 64 }), req({ op: "query", tool: "shell", args: { cmd: "ls" } }));
    expect(small).toMatchObject({ ok: true, truncated: expect.stringMatching(/64 KB/) });
    const big = await handle(host({ maxResultKb: 1024 }), req({ op: "query", tool: "shell", args: { cmd: "ls" } }));
    expect(big).not.toHaveProperty("truncated");
  });
});

describe("settings over the bridge", () => {
  it("answers op settings with the effective values", async () => {
    expect(await handle(host({ liveContexts: 99 }), req({ op: "settings" }))).toMatchObject({ ok: true, data: { ...DEFAULT_SETTINGS, liveContexts: 12 } });
  });
  it("refuses page ops without the plugin's handlers and serves them with", async () => {
    expect(await handle(host(), req({ op: "gallery" }))).toMatchObject({ ok: false });
    expect(await handle(host(), req({ op: "gallery" }), undefined, { gallery: () => ({ n: 1 }) })).toMatchObject({ ok: true, data: { n: 1 } });
    expect(await handle(host(), req({ op: "check", spec: "x" }), undefined, { check: async (s) => "checked " + s })).toMatchObject({ ok: true, data: "checked x" });
  });
  it("pushes new settings to every client on change, and the client hears them", () => {
    let fire: () => void = () => {};
    const values: Record<string, unknown> = {};
    const broadcast = vi.fn();
    const h = { ...host(values), getSettings: () => values, onSettingsChanged: (f: (values: Record<string, unknown>) => void) => ((fire = () => f(values)), () => {}), onMessage: () => () => {}, sendTo: vi.fn(), broadcast };
    serveBridge(h);
    values.animations = false;
    fire();
    const push = broadcast.mock.calls[0]![0];
    expect(isPush(push)).toBe(true);
    expect(push.data.animations).toBe(false);
    let onData: (p: unknown) => void = () => {};
    const client = new BridgeClient(() => {}, (f) => ((onData = f), () => {}));
    const heard = vi.fn();
    client.onSettings(heard);
    onData(push);
    expect(heard).toHaveBeenCalledWith(push.data);
  });
});
