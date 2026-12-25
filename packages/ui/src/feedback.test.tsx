// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { browserAdapter } from "./host";
import { renderBlock } from "./block";
import { clearBlocks } from "./store";
import { commentText, editText } from "./components/feedback";

beforeEach(() => {
  clearBlocks();
  document.body.innerHTML = '<div data-msg-id="m1"></div>';
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

async function mount(code: string, host = browserAdapter()): Promise<ShadowRoot> {
  const el = renderBlock(code, undefined, host);
  document.querySelector("[data-msg-id]")!.replaceChildren(el);
  await tick();
  return el.shadowRoot!;
}

function type(el: Element | null, value: string): void {
  (el as HTMLInputElement).value = value;
  el!.dispatchEvent(new Event("input", { bubbles: true }));
}

const button = (root: ShadowRoot, label: string) =>
  [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement;

describe("reply text", () => {
  it("formats comments and edits", () => {
    expect(commentText("step 1", "  ok  ")).toBe("On step 1: ok");
    expect(commentText("step 1", " ")).toBeNull();
    expect(editText("step 2", { title: "A", detail: "C" }, { title: "B", detail: "C" })).toBe('Edit step 2: title "A" → "B"');
    expect(editText("x", { title: "A" }, { title: "A " })).toBeNull();
  });
});

/** Polls until `get` returns something: lazy chunks render a moment after mount. */
async function until<T>(get: () => T | null | undefined, tries = 100): Promise<T> {
  for (let i = 0; i < tries; i++) {
    const value = get();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("timed out waiting for a lazy component");
}

describe("Queue and Other reach the composer draft", () => {
  it("a Queue button drafts without sending", async () => {
    const queue = vi.fn(), send = vi.fn();
    const root = await mount('Button("Note", Queue("keep the API"))', browserAdapter({ queue, send }));
    button(root, "Note").click();
    await tick();
    expect(queue).toHaveBeenCalledWith("keep the API");
    expect(send).not.toHaveBeenCalled();
  });

  it("Other: Add to reply queues, Send answers", async () => {
    const queue = vi.fn(), send = vi.fn();
    const root = await mount('Row([Button("A"), Other()])', browserAdapter({ queue, send }));
    (await until(() => button(root, "Other…"))).click(); // Other loads as a lazy chunk
    await tick();
    type(root.querySelector("textarea"), "use redis");
    await tick();
    button(root, "Add to reply").click();
    await tick();
    expect(queue).toHaveBeenCalledWith("use redis");
    expect(root.textContent).toContain("use redis");
    button(root, "Other…").click();
    await tick();
    type(root.querySelector("textarea"), "actually memcached");
    await tick();
    button(root, "Send").click();
    await tick();
    expect(send).toHaveBeenCalledWith("actually memcached");
  });

  it("Steps comments and edits are queued as lines", async () => {
    const queue = vi.fn();
    const root = await mount('Steps([{title: "Spec"}, {title: "Build"}], comments: true, editable: true)', browserAdapter({ queue }));
    button(root, "Comment").click();
    await tick();
    type(root.querySelector("textarea"), "needs a review");
    await tick();
    button(root, "Add to reply").click();
    await tick();
    expect(queue).toHaveBeenCalledWith("On step 1 (Spec): needs a review");
    [...root.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "Edit")[1]!.click();
    await tick();
    type(root.querySelector('input[aria-label="title"]'), "Build and test");
    await tick();
    button(root, "Add to reply").click();
    await tick();
    expect(queue).toHaveBeenCalledWith('Edit step 2 (Build): title "Build" → "Build and test"');
    expect(root.textContent).toContain("Build and test");
  });

  it("components without comments show no controls", async () => {
    const root = await mount('List(["a", "b"])');
    expect(button(root, "Comment")).toBeUndefined();
  });
});
