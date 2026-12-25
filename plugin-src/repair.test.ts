import { describe, expect, it, vi } from "vitest";
import { autoRepair, blockErrors, closedUiFences, REPAIR_MARKER } from "./repair";

const BROKEN = 'Card("x", [Nope()])';
const fence = (body: string) => "```ui\n" + body + "\n```";

function fakeHost(settings: Record<string, unknown> = {}, ok = true) {
  const prompt = vi.fn(async () => (ok ? { ok: true } : { ok: false, error: "unknown conversation" }));
  const sendTo = vi.fn();
  const host = { getSettings: () => settings, prompt, sendTo, log: vi.fn() };
  return { host, prompt, sendTo, repair: autoRepair(host) };
}
const end = (text: string, extra: Record<string, unknown> = {}) => ({ type: "run_end", conversationId: "conv", clientId: "tab", text, ...extra });

describe("closedUiFences", () => {
  it("reads only closed ui fences and skips other fences whole", () => {
    const text = ["Intro", fence("Text(\"a\")"), "```ts", "```ui", "```", "```ui", "Text(\"cut"].join("\n");
    expect(closedUiFences(text)).toEqual(['Text("a")']);
  });
});

describe("blockErrors", () => {
  it("is empty for blocks the eager fixes repair", () => {
    expect(blockErrors('Decision({name: "A", scores: {Cost: 1}})')).toEqual([]);
    expect(blockErrors(BROKEN).length).toBeGreaterThan(0);
  });
});

describe("auto-repair", () => {
  it("asks once, through host.prompt, with the exact diagnostics, for a finished reply's broken block", async () => {
    const f = fakeHost();
    const sent = await f.repair.onRunEvent(end("Here:\n" + fence('Text("ok")') + "\n" + fence(BROKEN)));
    expect(f.prompt).toHaveBeenCalledTimes(1);
    const text = (f.prompt.mock.calls[0] as unknown as [string, { text: string }])[1].text;
    expect(sent).toBe(text);
    expect(text.startsWith(REPAIR_MARKER)).toBe(true);
    expect(text).toContain("Block 2:");
    expect(text).toContain(blockErrors(BROKEN).map((d) => d.message)[0]);
    expect(f.repair.attempts()).toEqual([expect.objectContaining({ conversationId: "conv", block: 2, via: "prompt" })]);
  });

  it("does nothing for good or auto-fixed blocks", async () => {
    const f = fakeHost();
    await f.repair.onRunEvent(end(fence('Text("ok")') + "\n" + fence('Decision({name: "A", scores: {Cost: 1}})')));
    expect(f.prompt).not.toHaveBeenCalled();
  });

  it("never repairs while streaming: deltas and unclosed fences are ignored", async () => {
    const f = fakeHost();
    await f.repair.onRunEvent({ type: "message_delta", conversationId: "conv", delta: fence(BROKEN) });
    await f.repair.onRunEvent(end("```ui\n" + BROKEN));
    expect(f.prompt).not.toHaveBeenCalled();
  });

  it("never repairs twice: not the same block again, not the reply that answers a repair", async () => {
    const f = fakeHost();
    await f.repair.onRunEvent(end(fence(BROKEN)));
    await f.repair.onRunEvent(end(fence(BROKEN + "\n")));
    expect(f.prompt).toHaveBeenCalledTimes(1);
    await f.repair.onRunEvent(end(fence(BROKEN)));
    expect(f.prompt).toHaveBeenCalledTimes(1);
  });

  it("skips failed or aborted runs, autoRepair off and instructions off", async () => {
    for (const [settings, extra] of [[{}, { isError: true }], [{}, { stopReason: "aborted" }], [{ autoRepair: false }, {}], [{ instructions: "off" }, {}]] as const) {
      const f = fakeHost(settings);
      await f.repair.onRunEvent(end(fence(BROKEN), extra));
      expect(f.prompt).not.toHaveBeenCalled();
    }
  });

  it("falls back to a compose push to the reply's tab when host.prompt refuses", async () => {
    const f = fakeHost({}, false);
    await f.repair.onRunEvent(end(fence(BROKEN)));
    expect(f.sendTo).toHaveBeenCalledWith("tab", expect.objectContaining({ push: "compose", data: { text: expect.stringContaining(REPAIR_MARKER) } }));
    expect(f.repair.attempts()[0]!.via).toBe("compose");
  });
});
