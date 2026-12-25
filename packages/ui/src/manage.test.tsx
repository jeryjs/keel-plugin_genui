// @vitest-environment happy-dom
// The manage group (a lazy chunk): every gallery example renders; Decision reranks on weights.
import { describe, expect, it } from "vitest";
import { renderBlock } from "./block";
import { settled } from "./widgets.test";

const FILES = import.meta.glob<string>("../../../gallery/*.ui", { query: "?raw", import: "default", eager: true });
const read = (name: string): string => Object.entries(FILES).find(([path]) => path.endsWith("/" + name + ".ui"))![1];

describe("manage group", () => {
  for (const name of ["Board", "Roadmap", "Roadmap-sprint", "Roadmap-year", "Status", "Plan", "Decision", "Decision-percent", "Estimate", "Estimate-points"]) {
    it(name, async () => {
      const root = renderBlock(read(name)).shadowRoot!;
      await settled(root);
      expect(root.querySelector(".g-err")?.textContent ?? null).toBeNull();
      expect(root.innerHTML).not.toContain("is not available yet");
      expect(root.querySelector(".d-col")).not.toBeNull();
    });
  }
  it("Decision reranks when a weight changes", async () => {
    const root = renderBlock(read("Decision")).shadowRoot!;
    await settled(root);
    expect(root.querySelector(".d-box strong")!.textContent).toBe("pg-boss");
    for (let i = 0; i < 10; i++) root.querySelector<HTMLButtonElement>('[aria-label="More weight on Throughput"]')!.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(root.querySelector(".d-box strong")!.textContent).toBe("BullMQ");
  });
});
