// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { browserAdapter } from "./host";
import { REASONING, renderBlock, SETTLE_MS } from "./block";
import { clearBlocks } from "./store";

beforeEach(() => {
  clearBlocks();
  document.body.innerHTML = '<div data-msg-id="m1"></div>';
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 30));

function mount(code: string, host = browserAdapter()): ShadowRoot {
  const el = renderBlock(code, undefined, host);
  const message = document.querySelector("[data-msg-id]")!;
  message.replaceChildren(el);
  return el.shadowRoot!;
}

describe("renderBlock", () => {
  it("shows an error no node carries under the parts that rendered (no silent drop)", async () => {
    const root = mount('$n = 1 - "a"\nCard("Hi", [Text("good part")])');
    await tick();
    expect(root.textContent).toContain("good part");
    expect(root.querySelector(".g-diag")?.textContent).toMatch(/-/);
  });

  it("shows a collapsed auto-fixed footnote listing the repairs", async () => {
    const root = mount('Card("Pick", [Decision({name: "Workers", scores: {Latency: 9, Cost: 8}})])');
    await tick();
    const note = root.querySelector("details.g-fix");
    expect(note).not.toBeNull();
    expect(note!.hasAttribute("open")).toBe(false);
    expect(note!.textContent).toMatch(/criteria were missing/);
    expect(root.querySelector(".g-diag")).toBeNull();
  });

  it("renders layout and content inside a shadow root", () => {
    const root = mount('Card("Hi", [Text("**bold**"), Badge("ok", "good")])');
    expect(root.querySelector(".g-card .g-title")?.textContent).toBe("Hi");
    expect(root.querySelector("strong")?.textContent).toBe("bold");
    expect(root.querySelector(".g-pill.p-good")).not.toBeNull();
    expect(root.querySelector("style")?.textContent).toContain("--g-accent");
  });

  it("renders the longest valid prefix while streaming", () => {
    const root = mount('Card("Hi", [Text("one"), Text("tw');
    expect(root.querySelector(".g-card")).not.toBeNull();
    expect(root.querySelector(".g-diag")).toBeNull();
  });

  it("renders a settled failing block through the lazy render-time fixes, with no round-trip", async () => {
    vi.useFakeTimers();
    try {
      const root = mount('Card("x", [Radio("a", ["A","B"]), Column([Text("col")]), Text($missing)])');
      await vi.advanceTimersByTimeAsync(SETTLE_MS + 50);
      vi.useRealTimers();
      for (let i = 0; i < 40 && root.querySelector(".g-diag") !== null; i++) await new Promise((r) => setTimeout(r, 25));
      expect(root.querySelector(".g-diag")).toBeNull();
      expect(root.textContent).toContain("col");
      expect(root.querySelector("details.g-fix")?.textContent).toMatch(/Radio value had no/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows diagnostics once a broken block settles", async () => {
    vi.useFakeTimers();
    try {
      const root = mount('Card("Hi", [Nope()])');
      await vi.advanceTimersByTimeAsync(SETTLE_MS + 50);
      expect(root.querySelector(".g-diag")?.textContent).toMatch(/Nope/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows errors as a compact callout: icon, first error, the rest collapsed (none hidden)", async () => {
    vi.useFakeTimers();
    try {
      const root = mount('Card("Hi", [Nope(), Nope2(), Nope3()])');
      await vi.advanceTimersByTimeAsync(SETTLE_MS + 50);
      const diag = root.querySelector(".g-diag")!;
      expect(diag.getAttribute("role")).toBe("alert");
      expect(diag.querySelector("svg")).not.toBeNull();
      expect(diag.querySelector(".g-diag-m")?.textContent).toMatch(/Nope/);
      const more = diag.querySelector("details.g-diag-more")!;
      expect(more.hasAttribute("open")).toBe(false);
      expect(more.querySelector("summary")?.textContent).toMatch(/^\+\d+ more$/);
      expect(more.querySelector("pre")?.textContent).toMatch(/Nope3/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("fades in only a card first seen while streaming, never a finished or remounted one", async () => {
    const finished = mount('Card("a", [Text("x")])').host as HTMLElement;
    await tick();
    expect(finished.hasAttribute("data-enter")).toBe(false);
    clearBlocks();
    const first = mount('Card("b", [Text("y').host as HTMLElement;
    await tick();
    expect(first.hasAttribute("data-enter")).toBe(true);
    const next = mount('Card("b", [Text("yz').host as HTMLElement; // the same block, re-invoked while streaming
    await tick();
    expect(next.hasAttribute("data-enter")).toBe(false);
  });

  it("keeps $state across a re-invocation with new code (streaming)", async () => {
    const code = '$n = 1\nButton("inc", Set($n, $n + 1))\nText("n=" + $n)';
    let root = mount(code);
    await tick();
    (root.querySelector("button") as HTMLButtonElement).click();
    await tick();
    expect(root.textContent).toContain("n=2");
    root = mount(code + '\nText("more")');
    await tick();
    expect(root.textContent).toContain("n=2");
    expect(root.textContent).toContain("more");
  });

  it("routes Send and Queue to the host adapter", async () => {
    const send = vi.fn();
    const queue = vi.fn();
    const root = mount('Button("Go", Send("go now"))', browserAdapter({ send, queue }));
    await tick();
    (root.querySelector("button") as HTMLButtonElement).click();
    await tick();
    expect(send).toHaveBeenCalledWith("go now");
  });
});

describe("reasoning", () => {
  it.each(REASONING.split(",").map((s) => s.trim().slice(1)))("shows a block inside .%s as plain source", async (cls) => {
    document.body.innerHTML = `<div data-msg-id="m1"><div class="${cls}"><div id="slot"></div></div></div>`;
    const code = 'Text("thinking probe")';
    const el = renderBlock(code, undefined, browserAdapter());
    document.getElementById("slot")!.replaceChildren(el);
    await tick();
    const root = el.shadowRoot!;
    expect(root.querySelector("pre.g-pre")?.textContent).toBe(code);
    expect(root.querySelector(".g-diag")).toBeNull();
  });
});
