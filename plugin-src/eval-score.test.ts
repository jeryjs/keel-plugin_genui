import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script without types
import { report, runEntries, score } from "../scripts/eval-score.mjs";

const prompts = [
  { id: "a", class: "debugging", expect: "card" },
  { id: "b", class: "debugging", expect: "card" },
  { id: "c", class: "quick fact", expect: "none" },
  { id: "d", class: "yes/no", expect: "none" },
];
const entry = (t: number, ui: number, extra: Record<string, unknown> = {}) => ({ t, conv: "x", engine: "pi", chars: 10, ui, app: 0, components: ui ? { Card: 1 } : {}, blocks: ui ? [{ clean: true, fixes: 0, repair: false }] : [], ...extra });

describe("eval scorer", () => {
  it("scores card rate on card prompts and false-card rate on none prompts", () => {
    const run = [entry(1, 0), entry(2, 1), entry(3, 1), entry(4, 1), entry(5, 0)];
    const s = score(prompts, run, { skip: 1, label: "base" });
    expect(s.rows.map((r: { card: boolean }) => r.card)).toEqual([true, true, true, false]);
    expect(s.cardRate).toBe(1);
    expect(s.falseCardRate).toBe(0.5);
    expect(s.classes["quick fact"]).toMatchObject({ cards: 1, answered: 1 });
    expect(report([s])).toContain("| **false-card rate** (none prompts) | none | 50% (1/2) |");
  });
  it("drops repair replies, earlier entries and other conversations; reports missing prompts", () => {
    const run = [entry(0, 1), entry(10, 0), entry(11, 0, { repairReply: true }), entry(12, 1), entry(13, 1, { conv: "other" })];
    expect(runEntries(run, { since: 5 }).map((e: { t: number }) => e.t)).toEqual([10, 12]);
    const s = score(prompts, run, { since: 5 });
    expect(s.missing).toEqual(["c", "d"]);
    expect(s.cardRate).toBe(0.5);
    expect(s.falseCardRate).toBeNull();
  });
  it("joins a run split across chats, skipping each chat's /genui reply", () => {
    const run = [entry(1, 0), entry(2, 1), entry(3, 0, { conv: "y" }), entry(4, 1, { conv: "y" }), entry(5, 0, { conv: "y" }), entry(6, 0, { conv: "y" })];
    expect(score(prompts, run, { conv: "x,y", skip: 1 }).rows.map((r: { card: boolean }) => r.card)).toEqual([true, true, false, false]);
  });
});
