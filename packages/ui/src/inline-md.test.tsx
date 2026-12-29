// @vitest-environment happy-dom
// Phase 14 §2: inline markdown in prose fields (marks only, no block wrapper); Badge stays plain.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { browserAdapter } from "./host";
import { renderBlock } from "./block";
import { clearBlocks } from "./store";

beforeEach(() => {
  clearBlocks();
  document.body.innerHTML = '<div data-msg-id="m1"></div>';
});

const tick = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

async function mount(code: string, ms?: number): Promise<ShadowRoot> {
  const el = renderBlock(code, undefined, browserAdapter());
  document.querySelector("[data-msg-id]")!.replaceChildren(el);
  await tick(ms);
  return el.shadowRoot!;
}

/** The element holds rendered marks and no raw asterisks/backticks, and no block wrapper (<p>/<div class=g-md>). */
function expectInline(el: Element | null, text = "bold") {
  expect(el, "element").not.toBeNull();
  expect(el!.querySelector("strong")?.textContent).toBe(text);
  expect(el!.textContent).not.toMatch(/\*\*|`/);
  expect(el!.querySelector("p")).toBeNull();
}

describe("inline markdown", () => {
  it("layout: Card title and Tabs labels", async () => {
    const root = await mount('Card("**bold** card", [Tabs(["**bold**", "*it*"], [Text("a"), Text("b")])])');
    expectInline(root.querySelector(".g-title"));
    expectInline(root.querySelector('[role="tab"]'));
    expect(root.querySelectorAll('[role="tab"]')[1]!.querySelector("em")?.textContent).toBe("it");
  });

  it("content: List title/detail, KeyValue values, Metric note, Callout title", async () => {
    const root = await mount([
      'Card("x", [',
  '  List([{title: "**bold** row", detail: "see `code` and [docs](https://x.dev)"}]),',
      '  KeyValue({Owner: "**bold**"}),',
      '  Metric("n", "3", note: "**bold** up"),',
      '  Callout("body", title: "**bold** head"),',
      '  Badge("**raw**")',
      "])",
    ].join("\n"));
    const row = root.querySelector(".g-listrow")!;
    expectInline(row);
    expect(row.querySelector("code")?.textContent).toBe("code");
    expect(row.querySelector("a")?.getAttribute("href")).toBe("https://x.dev");
    expectInline(root.querySelector(".g-kv dd"));
    expectInline(root.querySelector(".g-metric"));
    expectInline(root.querySelector(".g-callout .g-grow > div"));
    expect(root.querySelector(".g-pill")!.textContent).toBe("**raw**");
  });

  it("data: Table string cells, Steps and Timeline title/detail", async () => {
    const root = await mount([
      'Card("x", [',
      '  Table(["a", "n"], [["**bold**", 3]]),',
      '  Steps([{title: "**bold**", detail: "*why*"}]),',
      '  Timeline([{time: "9:00", title: "**bold**", detail: "`x`"}])',
      "])",
    ].join("\n"));
    expectInline(root.querySelector(".g-table td"));
    expect(root.querySelectorAll(".g-table td")[1]!.textContent).toBe("3");
    const step = root.querySelector(".g-steps li")!;
    expectInline(step);
    expect(step.querySelector("em")?.textContent).toBe("why");
    const ev = root.querySelector(".g-timeline li")!;
    expectInline(ev);
    expect(ev.querySelector("code")?.textContent).toBe("x");
  });

  it("inputs: OptionCards title/detail", async () => {
    const root = await mount('$p = "a"\nOptionCards($p, [{value: "a", title: "**bold**", detail: "*fast*"}])');
    const card = root.querySelector(".g-optcard")!;
    expectInline(card);
    expect(card.querySelector("em")?.textContent).toBe("fast");
  });

  it("manage: Plan step titles and Decision option names/notes", async () => {
    const root = await mount([
      'Card("x", [',
      '  Plan([{title: "**bold**", detail: "d"}]),',
      '  Decision([{name: "**bold**", scores: {Cost: 8}, pros: ["*cheap*"]}, {name: "B", scores: {Cost: 5}}])',
      "])",
    ].join("\n"), 400);
    const boxes = [...root.querySelectorAll(".d-box")];
    expect(boxes.length).toBeGreaterThan(1);
    expectInline(boxes[0]!.querySelector("strong.d-grow"));
    const opt = boxes.find((b) => b.textContent!.includes("Choose") && b.querySelector("strong strong"))!;
    expectInline(opt.querySelector("strong.d-grow"));
    expect(opt.querySelector("em")?.textContent).toBe("cheap");
  });
});

describe("inline markdown in input labels (phase 15)", () => {
  it("Field labels, Toggle, Choice, Radio, Checklist; Select options stay plain", async () => {
    const root = await mount([
      '$on = false', '$c = "a"', '$r = "a"', '$l = []', '$s = "a"', '$t = ""',
      'Card("x", [',
      '  Toggle($on, "**bold** on"),',
      '  Choice($c, ["**bold**", "b"], label: "**bold** choice"),',
      '  Radio($r, [{value: "a", title: "**bold**", detail: "*it* detail"}], label: "r"),',
      '  Checklist($l, ["**bold**"], label: "c"),',
      '  Select($s, ["**a**"], label: "**bold** pick"),',
      '  Input($t, label: "**bold** name")',
      '])',
    ].join("\n"));
    const marked = [...root.querySelectorAll(".g-label")].filter((l) => l.querySelector("strong"));
    expect(marked.map((l) => l.textContent)).toEqual(["bold choice", "bold pick", "bold name"]);
    for (const l of marked) expectInline(l);
    expectInline(root.querySelector(".g-toggle"));
    expectInline(root.querySelector('.g-seg [role="radio"]'));
    const checks = root.querySelectorAll(".g-check");
    expectInline(checks[0]!);
    expect(checks[0]!.querySelector("em")?.textContent).toBe("it");
    expectInline(checks[1]!);
    expect(root.querySelector("option:not([disabled])")?.textContent).toBe("a");
    const name = marked[2]!;
    expect(root.querySelector('[id="' + name.getAttribute("for") + '"]')?.tagName).toBe("INPUT");
  });

  it("EditableTable column headers (lazy chunk)", async () => {
    const root = await mount('$rows = []\nEditableTable($rows, ["**bold**"], label: "*it* rows")');
    await vi.waitFor(() => expect(root.querySelector("th")).not.toBeNull());
    expectInline(root.querySelector("th"));
    expect(root.querySelector(".g-label em")?.textContent).toBe("it");
  });
});
