// @vitest-environment happy-dom
// Phase 14 §1: `.g-col{display:flex}` overrode the `hidden` attribute, so every Tabs panel showed at once.
import { beforeEach, describe, expect, it } from "vitest";
import { browserAdapter } from "./host";
import { renderBlock } from "./block";
import { clearBlocks } from "./store";
import { FOUND } from "./tabs-found.fixture";

beforeEach(() => {
  clearBlocks();
  document.body.innerHTML = '<div data-msg-id="m1"></div>';
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 30));

async function mount(code: string): Promise<ShadowRoot> {
  const el = renderBlock(code, undefined, browserAdapter());
  document.querySelector("[data-msg-id]")!.replaceChildren(el);
  await tick();
  return el.shadowRoot!;
}

const shown = (el: Element) => getComputedStyle(el).display !== "none";
const panels = (root: ShadowRoot, at = 0) => [...root.querySelectorAll('[role="tablist"]')[at]!.parentElement!.querySelectorAll(':scope > [role="tabpanel"]')];
const tabs = (root: ShadowRoot, at = 0) => [...root.querySelectorAll('[role="tablist"]')[at]!.querySelectorAll('[role="tab"]')] as HTMLElement[];

async function expectSwitches(root: ShadowRoot, at = 0) {
  const ps = panels(root, at);
  const ts = tabs(root, at);
  expect(ts.length).toBeGreaterThan(1);
  for (let i = 0; i < ts.length; i++) {
    ts[i]!.click();
    await tick();
    const now = panels(root, at);
    expect(now.map(shown), `after clicking tab ${i}`).toEqual(now.map((_, j) => j === i));
    expect(ts[i]!.getAttribute("aria-selected")).toBe("true");
  }
  expect(ps.length).toBe(ts.length);
}

describe("Tabs", () => {
  it("hides inactive panels (computed display:none) and switches on click", async () => {
    const root = await mount('Card("t", [Tabs(["A", "B", "C"], [Text("alpha"), Text("beta"), Text("gamma")])])');
    const ps = panels(root);
    expect(ps.map(shown)).toEqual([true, false, false]);
    expect(getComputedStyle(ps[1]!).display).toBe("none");
    await expectSwitches(root);
  });

  it("hides a closed Details body too", async () => {
    const root = await mount('Details("More", [Text("inside")])');
    const body = root.querySelector(".g-details > .g-col")!;
    expect(shown(body)).toBe(false);
    (root.querySelector(".g-details > button") as HTMLElement).click();
    await tick();
    expect(shown(body)).toBe(true);
  });

  describe("the real failing cards", () => {
    const cards = FOUND;
    it("has all 10", () => expect(cards.length).toBe(10));
    cards.forEach((card, n) => {
      it(`card ${n + 1} switches tabs`, async () => {
        const root = await mount(card.body);
        expect(root.querySelectorAll('[role="tablist"]').length).toBeGreaterThan(0);
        await expectSwitches(root);
      });
    });
  });
});
