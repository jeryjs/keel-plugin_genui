// @vitest-environment happy-dom
// The widgets group (a lazy chunk): every gallery example renders once its chunk loads.
import { describe, expect, it } from "vitest";
import { renderBlock } from "./block";

const FILES = import.meta.glob<string>("../../../gallery/*.ui", { query: "?raw", import: "default", eager: true });
const read = (name: string): string => Object.entries(FILES).find(([path]) => path.endsWith("/" + name + ".ui"))![1];

/** Waits until no lazy renderer is still pending (or fails after ~2 s). */
export async function settled(root: ShadowRoot): Promise<void> {
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 20));
    if (root.querySelector(".g-pending") === null) return;
  }
  throw new Error("lazy renderer never loaded");
}

describe("widgets group", () => {
  for (const name of ["Timer", "Quiz", "Flashcards", "Walkthrough"]) {
    it(name, async () => {
      const root = renderBlock(read(name)).shadowRoot!;
      await settled(root);
      expect(root.querySelector(".g-err")?.textContent ?? null).toBeNull();
      expect(root.innerHTML).not.toContain("is not available yet");
      expect(root.querySelector("style")).not.toBeNull();
    });
  }
  it("Quiz marks a pick and Walkthrough steps forward", async () => {
    const quiz = renderBlock(read("Quiz")).shadowRoot!;
    await settled(quiz);
    (quiz.querySelectorAll<HTMLButtonElement>(".w-opt")[1]!).click();
    await new Promise((r) => setTimeout(r, 20));
    expect(quiz.querySelector(".w-opt.ok")).not.toBeNull();
    const walk = renderBlock(read("Walkthrough")).shadowRoot!;
    await settled(walk);
    expect(walk.textContent).toContain("Step 1 of 5");
    [...walk.querySelectorAll<HTMLButtonElement>(".g-btn")].find((b) => b.textContent === "Next")!.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(walk.textContent).toContain("Step 2 of 5");
  });
});
