// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { browserAdapter } from "./host";
import { renderBlock } from "./block";
import { clearBlocks } from "./store";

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

function type(el: Element | null, value: string, event = "input"): void {
  (el as HTMLInputElement).value = value;
  el!.dispatchEvent(new Event(event, { bubbles: true }));
}

const out = (root: ShadowRoot) => root.querySelector(".g-root")?.textContent ?? "";

describe("inputs update derived values", () => {
  it("Slider", async () => {
    const root = await mount('$v = 2\nSlider($v, 0, 10)\nText("v=" + $v * 10)');
    type(root.querySelector("input[type=range]"), "7");
    await tick();
    expect(out(root)).toContain("v=70");
  });

  it("Stepper", async () => {
    const root = await mount('$n = 1\nStepper($n, 0, 5)\nText("n=" + $n)');
    (root.querySelector("[aria-label=Increase]") as HTMLButtonElement).click();
    await tick();
    expect(out(root)).toContain("n=2");
  });

  it("Toggle", async () => {
    const root = await mount('$on = false\nToggle($on, "Dark")\nText($on ? "ON" : "OFF")');
    (root.querySelector("input[type=checkbox]") as HTMLInputElement).click();
    await tick();
    expect(out(root)).toContain("ON");
  });

  it("Choice", async () => {
    const root = await mount('$c = "a"\nChoice($c, ["a", "b"])\nText("c=" + $c)');
    (root.querySelectorAll("[role=radio]")[1] as HTMLButtonElement).click();
    await tick();
    expect(out(root)).toContain("c=b");
  });

  it("Radio", async () => {
    const root = await mount('$c = "x"\nRadio($c, [{value: "x", detail: "first"}, {value: "y", detail: "second"}])\nText("c=" + $c)');
    (root.querySelectorAll("input[type=radio]")[1] as HTMLInputElement).click();
    await tick();
    expect(out(root)).toContain("c=y");
  });

  it("Select", async () => {
    const root = await mount('$s = "a"\nSelect($s, ["a", "b", "c"])\nText("s=" + $s)');
    type(root.querySelector("select"), "2", "change");
    await tick();
    expect(out(root)).toContain("s=c");
  });

  it("Checklist", async () => {
    const root = await mount('$l = []\nChecklist($l, ["a", "b"])\nText("n=" + $l.length)');
    (root.querySelectorAll("input[type=checkbox]")[1] as HTMLInputElement).click();
    await tick();
    expect(out(root)).toContain("n=1");
  });

  it("ListEditor", async () => {
    const root = await mount('$l = ["a"]\nListEditor($l)\nText("n=" + $l.length)');
    // ListEditor is a lazy chunk (with its own CSS): wait for it rather than a fixed tick.
    await vi.waitFor(() => expect(root.querySelector(".g-listrow input")).not.toBeNull());
    const inputs = root.querySelectorAll("input");
    type(inputs[inputs.length - 1]!, "b");
    await tick();
    (Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Add") as HTMLButtonElement).click();
    await tick();
    expect(out(root)).toContain("n=2");
  });

  it("Input / TextArea / DateInput", async () => {
    const root = await mount('$a = ""\n$b = ""\n$d = ""\nInput($a)\nTextArea($b)\nDateInput($d)\nText($a + "|" + $b + "|" + $d)');
    type(root.querySelector("input[type=text]"), "hi");
    type(root.querySelector("textarea"), "there");
    type(root.querySelector("input[type=date]"), "2026-12-25");
    await tick();
    expect(out(root)).toContain("hi|there|2026-12-25");
  });

  it("Rating", async () => {
    const root = await mount('$r = 0\nRating($r)\nText("r=" + $r)');
    (root.querySelectorAll(".g-rating button")[3] as HTMLButtonElement).click();
    await tick();
    expect(out(root)).toContain("r=4");
  });

  it("OptionCards (multi)", async () => {
    const root = await mount('$o = []\nOptionCards($o, [{value: "a"}, {value: "b"}])\nText("n=" + $o.length)');
    (root.querySelectorAll(".g-optcard")[0] as HTMLButtonElement).click();
    (root.querySelectorAll(".g-optcard")[1] as HTMLButtonElement).click();
    await tick();
    expect(out(root)).toContain("n=2");
  });

  it("Swatches", async () => {
    const root = await mount('$c = "red"\nSwatches(["red", "#00f"], $c)\nText("c=" + $c)');
    (root.querySelectorAll(".g-swatch")[1] as HTMLButtonElement).click();
    await tick();
    expect(out(root)).toContain("c=#00f");
  });

  it("EditableTable", async () => {
    const root = await mount('$rows = [{name: "a", qty: 1}]\nEditableTable($rows, ["name", {key: "qty", type: "number"}])\nText("total=" + sum($rows.map(r => r.qty)))');
    type(root.querySelector("input[type=number]"), "5");
    await tick();
    expect(out(root)).toContain("total=5");
  });

  it("Button Set", async () => {
    const root = await mount('$n = 0\nButton("+", Set($n, $n + 1))\nText("n=" + $n)');
    (root.querySelector(".g-btn") as HTMLButtonElement).click();
    await tick();
    expect(out(root)).toContain("n=1");
  });
});

describe("answers reach the host adapter", () => {
  it("a choice Button sends its label", async () => {
    const send = vi.fn();
    const root = await mount('Button("Yes")', browserAdapter({ send }));
    (root.querySelector(".g-btn") as HTMLButtonElement).click();
    await tick();
    expect(send).toHaveBeenCalledWith("Yes");
  });

  it("FollowUps sends the prompt", async () => {
    const send = vi.fn();
    const root = await mount('FollowUps(["Tell me more"])', browserAdapter({ send }));
    (root.querySelector(".g-chip") as HTMLButtonElement).click();
    expect(send).toHaveBeenCalledWith("Tell me more");
  });

  it("Form sends label: value lines", async () => {
    const send = vi.fn();
    const root = await mount('$name = "Ada"\nForm([Input($name, "Name")])', browserAdapter({ send }));
    root.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await tick();
    expect(send).toHaveBeenCalledWith("Name: Ada");
  });

  it("Copy and OpenUrl go through the adapter", async () => {
    const copy = vi.fn(async () => true);
    const openUrl = vi.fn();
    const root = await mount('Button("c", Copy("x"))\nButton("o", OpenUrl("https://a.b"))', browserAdapter({ copy, openUrl }));
    const buttons = root.querySelectorAll(".g-btn");
    (buttons[0] as HTMLButtonElement).click();
    (buttons[1] as HTMLButtonElement).click();
    await tick();
    expect(copy).toHaveBeenCalledWith("x");
    expect(openUrl).toHaveBeenCalledWith("https://a.b");
  });
});
