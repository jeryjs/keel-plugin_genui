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
  it("delivers in order: host.prompt, then the tab's compose-and-submit; short and tagged", async () => {
    const { DELIVERY_ORDER, repairText } = await import("./repair");
    expect(DELIVERY_ORDER).toEqual(["prompt", "compose"]);
    const text = repairText([{ block: 1, diagnostics: "error: x" }]);
    expect(text.startsWith("[genui auto-repair] ")).toBe(true);
    expect(text.length).toBeLessThan(160);
    const ok = fakeHost();
    await ok.repair.onRunEvent(end(fence(BROKEN)));
    expect(ok.sendTo).not.toHaveBeenCalled();
    const no = fakeHost({}, false);
    await no.repair.onRunEvent(end(fence(BROKEN)));
    expect(no.prompt).toHaveBeenCalledTimes(1);
    expect(no.sendTo).toHaveBeenCalledTimes(1);
  });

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
    expect(f.prompt).not.toHaveBeenCalled();
    await f.repair.onRunEvent({ type: "run_start", conversationId: "conv" });
    await f.repair.onRunEvent({ type: "message_delta", conversationId: "conv", delta: "```ui\n" + BROKEN });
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

  it("reads this run's streamed text, not a stale run_end.text from the previous reply", async () => {
    const f = fakeHost();
    const conv = { conversationId: "conv", clientId: "tab" };
    await f.repair.onRunEvent({ type: "run_start", ...conv });
    await f.repair.onRunEvent({ type: "message_delta", ...conv, delta: "Here:\n```ui\n" });
    await f.repair.onRunEvent({ type: "message_delta", ...conv, delta: BROKEN + "\n```\n" });
    // KEEL engine: run_end fires before the final message is stored, so text is the previous reply.
    await f.repair.onRunEvent(end("earlier reply, no cards"));
    expect(f.prompt).toHaveBeenCalledTimes(1);
    // The next run starts clean: a stale broken block in run_end.text is not repaired again.
    await f.repair.onRunEvent({ type: "run_start", ...conv });
    await f.repair.onRunEvent({ type: "message_delta", ...conv, delta: "All good." });
    await f.repair.onRunEvent(end(fence(BROKEN) + "\n"));
    expect(f.prompt).toHaveBeenCalledTimes(1);
  });

  it("reads only the run's last message: text before a tool call is dropped", async () => {
    const f = fakeHost();
    const conv = { conversationId: "conv", clientId: "tab" };
    await f.repair.onRunEvent({ type: "run_start", ...conv });
    await f.repair.onRunEvent({ type: "message_delta", ...conv, delta: fence(BROKEN) + "\nChecking." });
    await f.repair.onRunEvent({ type: "tool_start", ...conv, toolName: "ui_examples" });
    await f.repair.onRunEvent({ type: "message_delta", ...conv, delta: fence('Card("ok", [Text("fine")])') });
    await f.repair.onRunEvent(end(""));
    expect(f.prompt).not.toHaveBeenCalled();
  });

  it("clears the answering flag when host.prompt said ok but the repair turn never arrived", async () => {
    const messages: { role: string; content: unknown }[] = [{ role: "user", content: "show a card" }];
    const f = fakeHost();
    (f.host as Record<string, unknown>).getActiveConversation = () => ({ conversationId: "conv", messages });
    await f.repair.onRunEvent(end(fence(BROKEN)));
    expect(f.repair.answering("conv")).toBe(true);
    // No [genui] turn reached the session: the next run_end is the user's own question.
    messages.push({ role: "user", content: "next question" });
    await f.repair.onRunEvent(end(fence('Card("y", [Nope()])')));
    expect(f.repair.answeredRepair("conv")).toBe(false);
    expect(f.repair.answering("conv")).toBe(true);
    expect(f.prompt).toHaveBeenCalledTimes(2);
    // A repair turn that did arrive is still skipped.
    messages.push({ role: "user", content: [{ type: "text", text: REPAIR_MARKER + " fix" }] });
    await f.repair.onRunEvent(end(fence('Card("z", [Nope()])')));
    expect(f.repair.answeredRepair("conv")).toBe(true);
    expect(f.repair.answering("conv")).toBe(false);
    expect(f.prompt).toHaveBeenCalledTimes(2);
  });

  it("logs which path each request took, with host.prompt's refusal", async () => {
    const ok = fakeHost();
    await ok.repair.onRunEvent(end(fence(BROKEN)));
    expect(ok.host.log).toHaveBeenCalledWith("info", "genui auto-repair: asked for 1 block(s) via prompt");
    const no = fakeHost({}, false);
    await no.repair.onRunEvent(end(fence(BROKEN)));
    expect(no.host.log).toHaveBeenCalledWith("info", "genui auto-repair: asked for 1 block(s) via compose (host.prompt: unknown conversation)");
  });
});
