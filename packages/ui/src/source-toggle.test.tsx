// @vitest-environment happy-dom
// Phase 15 §1: the `</>` source toggle on ui and app cards.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { browserAdapter } from "./host";
import { renderBlock } from "./block";
import { renderApp } from "./app";
import { blockRecord, clearBlocks } from "./store";

beforeEach(() => {
  clearBlocks();
  document.body.innerHTML = '<div data-msg-id="m1"></div>';
});

const tick = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
const CODE = 'Card("Hi", [Text("**x**")])';
const APP = "<html><body><p>hi</p></body></html>";

async function mount(el: HTMLElement, ms?: number): Promise<ShadowRoot> {
  document.querySelector("[data-msg-id]")!.replaceChildren(el);
  await tick(ms);
  return el.shadowRoot!;
}
const toggleOf = (root: ShadowRoot) => root.querySelector<HTMLButtonElement>('button[aria-label="Source"]');

describe("source toggle", () => {
  it("shows the source with Copy, and hides it again", async () => {
    const copy = vi.fn(async () => true);
    const root = await mount(renderBlock(CODE, undefined, browserAdapter({ copy })));
    const toggle = toggleOf(root)!;
    expect(toggle.type).toBe("button");
    expect(toggle.textContent).toBe("</>");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(root.querySelector(".g-src")).toBeNull();
    toggle.click();
    await tick(10);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    await vi.waitFor(() => expect(root.querySelector(".g-src pre")!.textContent).toBe(CODE));
    root.querySelector<HTMLButtonElement>(".g-srcc")!.click();
    await tick(10);
    expect(copy).toHaveBeenCalledWith(CODE);
    toggle.click();
    await tick(10);
    expect(root.querySelector(".g-src")).toBeNull();
  });

  it("stays open across a remount (block store)", async () => {
    let root = await mount(renderBlock(CODE));
    toggleOf(root)!.click();
    await tick(10);
    expect(blockRecord("m1:0").showSource).toBe(true);
    root = await mount(renderBlock(CODE));
    expect(toggleOf(root)!.getAttribute("aria-pressed")).toBe("true");
    await vi.waitFor(() => expect(root.querySelector(".g-src pre")?.textContent).toBe(CODE));
  });

  it("is left out when opted out (Plugin page gallery) and in reasoning", async () => {
    let root = await mount(renderBlock(CODE, undefined, browserAdapter(), { source: false }));
    expect(toggleOf(root)).toBeNull();
    expect(root.querySelector(".g-root")).not.toBeNull();
    document.body.innerHTML = '<div class="thinking"><div data-msg-id="m2"></div></div>';
    root = await mount(renderBlock(CODE));
    expect(toggleOf(root)).toBeNull();
  });

  it("is on app cards too, below the frame", async () => {
    const root = await mount(renderApp(APP, browserAdapter()), 150);
    toggleOf(root)!.click();
    await tick(10);
    await vi.waitFor(() => expect(root.querySelector(".g-src pre")!.textContent).toBe(APP));
    expect(root.lastElementChild!.querySelector(".g-src")).not.toBeNull();
    const off = await mount(renderApp(APP, browserAdapter(), { source: false }), 150);
    expect(toggleOf(off)).toBeNull();
  });
});
