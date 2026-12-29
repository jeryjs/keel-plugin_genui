// @vitest-environment happy-dom
// Phase 15 §2: pointer cursor on everything clickable, not-allowed on disabled controls, Mermaid nodes with details.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { browserAdapter } from "./host";
import { renderBlock } from "./block";
import { clearBlocks } from "./store";
import { CSS } from "./theme";

const FILES = import.meta.glob<string>("../../../gallery/*.ui", { query: "?raw", import: "default", eager: true });
const read = (name: string): string => Object.entries(FILES).find(([path]) => path.endsWith("/" + name + ".ui"))![1];

const POINTER = "button,[role=button],[role=tab],[role=radio],[role=switch],summary,select,input[type=checkbox],input[type=radio],.g-click";
const DISABLED = ":disabled:not(.g-swatch),[aria-disabled=true]";
const CLICKABLE = "button,[role=button],[role=tab],[role=radio],[role=switch],summary,select,[tabindex='0']";

beforeEach(() => {
  clearBlocks();
  document.body.innerHTML = '<div data-msg-id="m1"></div>';
});
const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));
async function mount(code: string, host = browserAdapter()): Promise<ShadowRoot> {
  const el = renderBlock(code, undefined, host, { source: false });
  document.querySelector("[data-msg-id]")!.replaceChildren(el);
  await tick();
  return el.shadowRoot!;
}

describe("cursor", () => {
  it("the theme gives clickables a pointer and disabled controls not-allowed", () => {
    expect(CSS).toContain(POINTER + "{cursor:pointer}");
    expect(CSS).toContain(DISABLED + "{cursor:not-allowed!important}");
  });

  it("every clickable in the gallery matches the pointer rule", async () => {
    let seen = 0;
    for (const name of "Tabs Details Toggle Choice Radio Checklist Select Stepper Button Button-queue FollowUps OptionCards List Diagram Form".split(" ")) {
      const root = await mount(read(name));
      for (const el of root.querySelectorAll(CLICKABLE)) {
        seen++;
        expect(el.matches(POINTER), name + ": " + el.outerHTML.slice(0, 120)).toBe(true);
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it("disabled controls match the not-allowed rule", async () => {
    const root = await mount("$n = 0\nStepper($n, min: 0)");
    const decrease = root.querySelector<HTMLButtonElement>('button[aria-label="Decrease"]')!;
    expect(decrease.disabled).toBe(true);
    expect(decrease.matches(DISABLED)).toBe(true);
    expect(root.querySelector('button[aria-label="Increase"]')!.matches(DISABLED)).toBe(false);
  });

  it("Mermaid nodes with details get .g-click and open their detail on click", async () => {
    const svg = '<svg id="mermaid-1"><g id="flowchart-pedals-0" class="node"><rect></rect></g><g id="flowchart-other-1" class="node"><rect></rect></g><path id="L-pedals-crank-0"></path></svg>';
    const root = await mount('Diagram("flowchart LR\\n pedals --> other", {pedals: "**Pedals** detail"})', browserAdapter({ mermaid: async () => svg }));
    await vi.waitFor(() => expect(root.querySelector(".g-diagram .g-click")).not.toBeNull());
    const clickable = [...root.querySelectorAll(".g-diagram .g-click")].map((g) => g.id);
    expect(clickable).toEqual(["flowchart-pedals-0"]);
    const node = root.querySelector("#flowchart-pedals-0")!;
    expect(node.matches(POINTER)).toBe(true);
    node.querySelector("rect")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await tick(20);
    expect(root.querySelector(".g-tile strong")?.textContent).toBe("Pedals");
  });
});
