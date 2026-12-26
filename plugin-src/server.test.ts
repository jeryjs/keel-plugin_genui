import { describe, expect, it, vi } from "vitest";

vi.mock("virtual:gallery", () => ({ default: { Hello: 'Text("hi")' }, apps: {} }));
import plugin, { onRun, agentTools, commands, GALLERY_NOTICE, PROMPT_LIMIT, syncTools, teachText, type Host } from "./server";
import { galleryData } from "./page-data";

function fakeHost(settings: Record<string, unknown> = {}) {
  const registered = new Map<string, unknown>();
  const cmds: unknown[] = [];
  let changed: () => void = () => {};
  const prompt = vi.fn(async () => ({ ok: true }));
  const host = {
    bash: vi.fn(), fs: {} as never, scm: {} as never, fetch: vi.fn() as never,
    getSettings: () => settings,
    onSettingsChanged: (f: () => void) => ((changed = f), () => {}),
    getActiveConversation: (o?: { clientId?: string }) => (o?.clientId === "c1" ? { conversationId: "conv" } : null),
    prompt,
    log: () => {}, onMessage: () => () => {}, sendTo: () => {}, broadcast: vi.fn(),
    registerAgentTool: (t: { name: string }) => (registered.set(t.name, t), () => registered.delete(t.name)),
    registerCommand: (c: unknown) => (cmds.push(c), () => {}),
  } as unknown as Host;
  return { host, registered, cmds, prompt, settings, fire: () => changed() };
}

describe("instructions × checkTool", () => {
  const names = (tools: { name: string }[]) => tools.map((x) => x.name);
  const guides = (tools: { name: string; promptGuidelines?: string[] }[]) => Object.fromEntries(tools.map((x) => [x.name, x.promptGuidelines?.[0] ?? null]));
  for (const check of [false, true]) {
    it(`always, checkTool ${check}: ui_examples carries the reference${check ? ", ui_check registered bare" : ", no ui_check"}`, () => {
      const tools = agentTools(fakeHost().host, "always", check);
      expect(names(tools)).toEqual(check ? ["ui_check", "ui_examples"] : ["ui_examples"]);
      const g = guides(tools);
      expect(g.ui_examples).toMatch(/```ui/);
      expect(g.ui_examples!.includes("call ui_check")).toBe(check);
      if (check) expect(g.ui_check).toBeNull();
    });
    it(`command, checkTool ${check}: bare tools`, () => {
      const tools = agentTools(fakeHost().host, "command", check);
      expect(names(tools)).toEqual(check ? ["ui_check", "ui_examples"] : ["ui_examples"]);
      expect(tools.every((x) => x.promptGuidelines === undefined)).toBe(true);
    });
    it(`off, checkTool ${check}: no tools`, () => {
      expect(agentTools(fakeHost().host, "off", check)).toEqual([]);
    });
    for (const mode of ["always", "command", "off"]) {
      it(`/genui works with instructions ${mode}, checkTool ${check}`, async () => {
        const f = fakeHost({ instructions: mode, checkTool: check });
        await commands(f.host).find((c) => c.name === "genui")!.run("hi", { clientId: "c1" });
        expect(f.prompt).toHaveBeenCalledWith("conv", { text: teachText("hi", check) });
        expect(teachText("hi", check).includes("call ui_check")).toBe(check);
      });
    }
  }
  it("defaults: ui_examples only, with the reference", () => {
    const f = fakeHost();
    const dispose = plugin.activate(f.host);
    expect([...f.registered.keys()]).toEqual(["ui_examples"]);
    dispose();
  });
  it("re-registers live when either setting changes", () => {
    const f = fakeHost({ instructions: "always" });
    const dispose = plugin.activate(f.host);
    f.settings.checkTool = true;
    f.fire();
    expect([...f.registered.keys()].sort()).toEqual(["ui_check", "ui_examples"]);
    f.settings.instructions = "off";
    f.fire();
    expect(f.registered.size).toBe(0);
    f.settings.instructions = "command";
    f.settings.checkTool = false;
    f.fire();
    expect([...f.registered.keys()]).toEqual(["ui_examples"]);
    expect((f.registered.get("ui_examples") as { promptGuidelines?: unknown }).promptGuidelines).toBeUndefined();
    dispose();
    expect(f.registered.size).toBe(0);
  });
  it("syncTools does nothing when the settings are unchanged", () => {
    const f = fakeHost({ checkTool: true });
    const spy = vi.spyOn(f.host, "registerAgentTool");
    const s = syncTools(f.host);
    s.sync();
    s.sync();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe("commands", () => {
  it("/genui sends the reference plus the prompt into the active chat", async () => {
    const f = fakeHost();
    const genui = commands(f.host).find((c) => c.name === "genui")!;
    await genui.run("show disk usage", { clientId: "c1" });
    expect(f.prompt).toHaveBeenCalledWith("conv", { text: teachText("show disk usage") });
    expect(teachText("show disk usage")).toMatch(/```ui[\s\S]*show disk usage$/);
    await expect(genui.run("", { clientId: "nobody" })).rejects.toThrow(/Open a chat/);
  });
  it("/genui fits Keel's 8000-char prompt cap, dropping examples first", () => {
    const plain = teachText("");
    expect(plain.length).toBeLessThanOrEqual(PROMPT_LIMIT);
    expect(plain).toMatch(/Components/);
    const long = teachText("x".repeat(400));
    expect(long.length).toBeLessThanOrEqual(PROMPT_LIMIT);
    expect(long.endsWith("x".repeat(400))).toBe(true);
    expect(() => teachText("y".repeat(PROMPT_LIMIT))).toThrow(/too long/);
  });
  it("/genui falls back to a compose push to the calling tab when host.prompt refuses", async () => {
    const { host } = fakeHost();
    const sendTo = vi.fn();
    const h = { ...host, sendTo, getActiveConversation: () => ({ conversationId: "c1" }), prompt: async () => ({ ok: false, error: "unknown conversation" }) };
    const genui = commands(h as never).find((c) => c.name === "genui")!;
    await expect(genui.run("", { clientId: "tab-1" })).resolves.toBe("");
    expect(sendTo).toHaveBeenCalledWith("tab-1", expect.objectContaining({ push: "compose", data: { text: teachText("") } }));
  });
  it("/genui-gallery says where the page is", () => {
    const g = commands(fakeHost().host).find((c) => c.name === "genui-gallery")!;
    expect(g.run("", {})).toBe(GALLERY_NOTICE);
  });
  it("activate registers both commands", () => {
    const f = fakeHost();
    plugin.activate(f.host)();
    expect(f.cmds.map((c) => (c as { name: string }).name)).toEqual(["genui", "genui-gallery"]);
  });
});

describe("gallery data", () => {
  it("groups components with signatures and their examples", () => {
    const d = galleryData({ "Map": "Map()", "Map-tour": "x", "Hello": "Text()", "Query-chain": "q" }, { counter: "<html>" });
    const map = d.components.find((c) => c.name === "Map")!;
    expect(map.group).toBe("Media");
    expect(map.examples).toEqual(["Map", "Map-tour"]);
    expect(map.signature).toMatch(/^Map\(/);
    expect(d.components.find((c) => c.name === "Card")!.examples).toEqual(["Hello"]);
    expect(d.components.find((c) => c.name === "Query")!.examples).toEqual(["Query-chain"]);
    expect(d.components.find((c) => c.name === "App")!.examples).toEqual(["app:counter"]);
    expect(d.examples["app:counter"]).toBe("<html>");
    expect(d.groups[0]).toBe("Layout");
    expect(d.groups.at(-1)).toBe("App");
  });
});

describe("run_end → repair + usage", () => {
  it("records the streamed reply once, marking a block auto-repair asked about and the reply answering it", async () => {
    const { autoRepair, replyTracker } = await import("./repair");
    const { usageStats, STORAGE_KEY } = await import("./usage");
    const data: Record<string, unknown> = {};
    const prompt = vi.fn(async () => ({ ok: true }));
    const host = { getSettings: () => ({}), prompt, sendTo: vi.fn(), log: vi.fn(), getActiveConversation: () => ({ engine: "keel" }), storage: { get: (k: string, f?: unknown) => data[k] ?? f, set: async (k: string, v: unknown) => void (data[k] = v) } } as unknown as Host;
    const repair = autoRepair(host), usage = usageStats(host), track = replyTracker();
    const conv = { conversationId: "c", clientId: "t" };
    const run = async (text: string) => {
      await onRun({ type: "run_start", ...conv }, repair, usage, track, host);
      await onRun({ type: "message_delta", ...conv, delta: text }, repair, usage, track, host);
      await onRun({ type: "run_end", ...conv, text: "stale" }, repair, usage, track, host);
    };
    await run("```ui\nCard(\"x\", [Nope()])\n```");
    await run("```ui\nCard(\"x\", [Text(\"ok\")])\n```");
    expect(prompt).toHaveBeenCalledTimes(1);
    const stored = data[STORAGE_KEY] as { engine: string; blocks: { clean: boolean; repair: boolean }[]; repairReply?: true }[];
    expect(stored).toHaveLength(2);
    expect(stored[0]).toMatchObject({ engine: "keel", blocks: [{ clean: false, repair: true }] });
    expect(stored[0]!.repairReply).toBeUndefined();
    expect(stored[1]).toMatchObject({ repairReply: true, blocks: [{ clean: true, repair: false }] });
  });
});
