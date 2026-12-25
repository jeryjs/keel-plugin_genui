// @vitest-environment happy-dom
// The evidence group (a lazy chunk): every gallery example renders once its chunk loads.
import { describe, expect, it } from "vitest";
import { renderBlock } from "./block";
import { settled } from "./widgets.test";

const FILES = import.meta.glob<string>("../../../gallery/*.ui", { query: "?raw", import: "default", eager: true });
const read = (name: string): string => Object.entries(FILES).find(([path]) => path.endsWith("/" + name + ".ui"))![1];

describe("evidence group", () => {
  for (const name of ["Acceptance-checklist", "Acceptance-evidence", "Compare", "Compare-conditions", "Compare-three", "Transcript-text", "Provenance-deploy"]) {
    it(name, async () => {
      const root = renderBlock(read(name)).shadowRoot!;
      await settled(root);
      expect(root.querySelector(".g-err")?.textContent ?? null).toBeNull();
      expect(root.innerHTML).not.toContain("is not available yet");
      expect(root.querySelector(".d-col")).not.toBeNull();
    });
  }
  it("Transcript scores the hypothesis", async () => {
    const root = renderBlock(read("Transcript-text")).shadowRoot!;
    await settled(root);
    expect(root.textContent).toContain("WER");
  });
});
