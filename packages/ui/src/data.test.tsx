// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { browserAdapter, type BlockData } from "./host";
import { renderBlock } from "./block";
import { blockRecord, clearBlocks, MAX_BLOCKS } from "./store";

beforeEach(() => {
  clearBlocks();
  document.body.innerHTML = '<div data-msg-id="m1"></div>';
});

const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

function mount(code: string, host = browserAdapter()): ShadowRoot {
  const el = renderBlock(code, undefined, host);
  document.querySelector("[data-msg-id]")!.replaceChildren(el);
  return el.shadowRoot!;
}

function fakeData(overrides: Partial<BlockData> = {}): BlockData {
  return {
    query: vi.fn(async (_tool: string, args: unknown) => [{ name: "ann " + JSON.stringify(args), email: "a@x" }]),
    mutate: vi.fn(async () => ({ id: 1 })),
    read: vi.fn(async (path: string, raw: boolean) => (raw ? { ok: true as const, value: "l1\nl2\nl3\nl4" } : { ok: true as const, value: { title: "from " + path } })),
    ...overrides,
  };
}

const QUERY = '$q = ""\nusers = Query("files.list", {search: $q}, [])\nCard("Users", [Input($q, label: "Search"), Table(["name", "email"], users)])';

describe("data wiring", () => {
  it("runs Queries through host.data once the block is complete, and refetches on state", async () => {
    const data = fakeData();
    const host = browserAdapter({ data });
    mount(QUERY.slice(0, 40), host);
    await tick();
    expect(data.query).not.toHaveBeenCalled();
    const root = mount(QUERY, host);
    await tick();
    expect(data.query).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('ann {"search":""}');
    const input = root.querySelector("input")!;
    input.value = "b";
    input.dispatchEvent(new Event("input"));
    await tick();
    expect(data.query).toHaveBeenLastCalledWith("files.list", { search: "b" }, expect.anything());
    expect(root.textContent).toContain('ann {"search":"b"}');
  });

  it("keeps one runtime across streaming re-invocations of the same code", async () => {
    const data = fakeData();
    const host = browserAdapter({ data });
    mount(QUERY, host);
    await tick();
    mount(QUERY, host);
    await tick();
    expect(data.query).toHaveBeenCalledTimes(1);
  });

  it("runs Mutations and Do via the runtime, surfacing errors", async () => {
    const data = fakeData({ mutate: vi.fn(async () => Promise.reject(new Error("nope"))) });
    const root = mount('save = Mutation("shell", {cmd: "x"})\nButton("Go", Run(save))\nsave.status == "error" ? Text("err: " + save.error) : null', browserAdapter({ data }));
    await tick();
    root.querySelector("button")!.click();
    await tick();
    expect(root.textContent).toContain("err: nope");
  });

  it("feeds Load and Snippet from host.data.read", async () => {
    const data = fakeData();
    const root = mount('d = Load("a.json")\nText(d.title)\nSnippet("src/x.ts", 2, 3)', browserAdapter({ data }));
    await tick();
    // Snippet is a lazy chunk (with its own CSS): wait for it rather than a fixed tick.
    await vi.waitFor(() => expect(root.textContent).toContain("l2"));
    expect(data.read).toHaveBeenCalledWith("a.json", false);
    expect(data.read).toHaveBeenCalledWith("src/x.ts", true);
    expect(root.textContent).toContain("from a.json");
    expect(root.textContent).toContain("l2");
    expect(root.textContent).not.toContain("l4");
  });

  it("folds a block's choices once it answered, remembering across remounts", async () => {
    const send = vi.fn();
    const code = 'Button("Yes")\nButton("No")';
    let root = mount(code, browserAdapter({ send }));
    await tick();
    (root.querySelectorAll("button")[1] as HTMLButtonElement).click();
    await tick();
    expect(send).toHaveBeenCalledWith("No");
    expect(root.querySelectorAll(".g-root button").length).toBe(0);
    expect(root.querySelector(".g-picked")?.textContent).toBe("No");
    root = mount(code, browserAdapter({ send }));
    await tick();
    expect(root.querySelector(".g-picked")?.textContent).toBe("No");
  });

  it("loads Chart lazily, then renders it", async () => {
    const root = mount('Chart("bar", ["a", "b"], [1, 2])');
    await vi.waitFor(() => expect(root.querySelector("svg.g-chart")).not.toBeNull());
  });

  it("disposes a block's runtime when it is evicted", async () => {
    mount(QUERY, browserAdapter({ data: fakeData() }));
    await tick();
    const runtime = blockRecord("m1:0").live!.runtime;
    const dispose = vi.spyOn(runtime, "dispose");
    for (let i = 0; i <= MAX_BLOCKS; i++) blockRecord("x" + i);
    expect(dispose).toHaveBeenCalled();
  });
});
