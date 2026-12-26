import { describe, expect, it, vi } from "vitest";
import { cardFlag, componentCounts, MAX_ENTRIES, measure, PREVIEW_CHARS, STORAGE_KEY, summarize, usageStats, type UsageEntry } from "./usage";
import { hash } from "./repair";

const fence = (lang: string, body: string) => "```" + lang + "\n" + body + "\n```";
const GOOD = 'Card("x", [Table(["A"], [["1"]]), Metric("n", 3)])';
const BROKEN = 'Card("x", [Nope()])';

function memStorage(seed: unknown[] = []) {
  const data: Record<string, unknown> = { [STORAGE_KEY]: seed };
  return { data, get: (k: string, f?: unknown) => (k in data ? data[k] : f), set: vi.fn(async (k: string, v: unknown) => void (data[k] = v)) };
}
function host(settings: Record<string, unknown> = {}, storage = memStorage()) {
  return { getSettings: () => settings, storage, getActiveConversation: () => ({ engine: "pi" }), log: vi.fn() };
}
const ev = { conversationId: "conv-1", clientId: "tab" };

describe("cardFlag", () => {
  it("flags a markdown table, a 4+ numbered list, 3+ output fences and long replies", () => {
    expect(cardFlag("Compare:\n\n| A | B |\n|---|---|\n| 1 | 2 |")).toBe("table");
    expect(cardFlag("Steps:\n1. a\n2. b\n3. c\n4. d")).toBe("numbered list");
    expect(cardFlag([fence("", "out"), fence("text", "out"), fence("sh", "out")].join("\n"))).toBe("tool output");
    expect(cardFlag("x".repeat(1501))).toBe("long");
  });
  it("leaves short answers, 3-item lists and replies with a card alone", () => {
    expect(cardFlag("Yes, it's safe.")).toBeNull();
    expect(cardFlag("1. a\n2. b\n3. c")).toBeNull();
    expect(cardFlag("x".repeat(1500))).toBeNull();
    expect(cardFlag("| A | B |\n|---|---|\n" + fence("ui", GOOD))).toBeNull();
    expect(cardFlag("x".repeat(3000) + "\n" + fence("app", "<p>hi</p>"))).toBeNull();
  });
  it("ignores tables and lists inside fences", () => {
    expect(cardFlag(fence("md", "| A |\n|---|\n1. a\n2. b\n3. c\n4. d"))).toBeNull();
  });
});

describe("measure", () => {
  it("counts blocks and components, and per block: clean, auto-fixes, repair", () => {
    const fixed = 'Decision({name: "A", scores: {Cost: 1}})';
    const text = ["Here", fence("ui", GOOD), fence("ui", fixed), fence("ui", BROKEN), fence("app", "<p/>")].join("\n");
    const e = measure(text, { t: 5, conversationId: "c", engine: "pi", repaired: new Set([hash(BROKEN)]) });
    expect(e).toMatchObject({ t: 5, engine: "pi", chars: text.length, ui: 3, app: 1 });
    expect(e.components).toMatchObject({ Card: 2, Table: 1, Metric: 1, Decision: 1 });
    expect(e.blocks[0]).toEqual({ clean: true, fixes: 0, repair: false });
    expect(e.blocks[1]!.clean).toBe(true);
    expect(e.blocks[1]!.fixes).toBeGreaterThan(0);
    expect(e.blocks[2]).toEqual({ clean: false, fixes: 0, repair: true });
    expect(e.flag).toBeUndefined();
  });
  it("stores no text: hashed conversation id, preview only on flagged replies, capped", () => {
    const plain = measure("A short answer about secret-project.", { t: 1, conversationId: "conv-1", engine: "pi" });
    expect(JSON.stringify(plain)).not.toContain("secret");
    expect(plain.conv).not.toContain("conv-1");
    const long = measure("word ".repeat(400), { t: 1, conversationId: "c", engine: "pi" });
    expect(long.flag).toBe("long");
    expect(long.preview!.length).toBeLessThanOrEqual(PREVIEW_CHARS);
  });
  it("counts only catalog components", () => {
    expect(componentCounts('Card("a", [Foo(), Text("Map(x)"), Button("b")])')).toEqual({ Card: 1, Text: 1, Button: 1 });
  });
});

describe("usageStats recorder", () => {
  it("records one entry per finished reply into plugin storage", async () => {
    const h = host();
    const u = usageStats(h, () => 100);
    await u.record(ev, fence("ui", GOOD));
    await u.record(ev, "Plain.");
    const stored = h.storage.data[STORAGE_KEY] as UsageEntry[];
    expect(stored.map((e) => e.ui)).toEqual([1, 0]);
    expect(stored[0]!.engine).toBe("pi");
  });
  it("records nothing with usageStats off, or for empty replies", async () => {
    const h = host({ usageStats: false });
    const u = usageStats(h);
    expect(await u.record(ev, fence("ui", GOOD))).toBeNull();
    expect(h.storage.set).not.toHaveBeenCalled();
    expect(await usageStats(host()).record(ev, "  ")).toBeNull();
  });
  it("keeps only the last 2,000 replies", async () => {
    const seed = Array.from({ length: MAX_ENTRIES }, (_, i) => ({ t: i, conv: "c", engine: "pi", chars: 1, ui: 0, app: 0, components: {}, blocks: [] }));
    const h = host({}, memStorage(seed));
    await usageStats(h, () => 99_999).record(ev, "new");
    const stored = h.storage.data[STORAGE_KEY] as UsageEntry[];
    expect(stored).toHaveLength(MAX_ENTRIES);
    expect(stored[0]!.t).toBe(1);
    expect(stored.at(-1)!.t).toBe(99_999);
  });
  it("concurrent replies are both kept", async () => {
    const h = host();
    const u = usageStats(h);
    await Promise.all([u.record(ev, "a"), u.record(ev, "b")]);
    expect(h.storage.data[STORAGE_KEY]).toHaveLength(2);
  });
  it("serves a summary, raw entries, and clears", async () => {
    const day = 86_400_000;
    const h = host();
    let now = 0;
    const u = usageStats(h, () => now);
    await u.record(ev, fence("ui", GOOD));
    now = 10 * day;
    await u.record(ev, fence("ui", BROKEN));
    await u.record(ev, "| A | B |\n|---|---|\n| 1 | 2 |");
    const s = (await u.usage({})) as ReturnType<typeof summarize>;
    expect(s).toMatchObject({ enabled: true, replies: 3, withCard: 2, week: { replies: 2, withCard: 1 }, blocks: 2, clean: 1 });
    expect(s.topComponents[0]).toEqual(["Card", 2]);
    expect(s.flagged).toEqual([expect.objectContaining({ flag: "table" })]);
    expect(await u.usage({ raw: true })).toHaveLength(3);
    expect(await u.usage({ clear: true })).toMatchObject({ replies: 0 });
  });
});