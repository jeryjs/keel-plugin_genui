// Ported from ComicBit/bb-plugin-genui ui/components/explain-logic.test.ts (Apache-2.0), Walkthrough part only
import { describe, expect, it } from "vitest";
import type { Value } from "@genui/lang";
import { parseSteps } from "./walkthrough-logic";

describe("parseSteps", () => {
  it("takes objects and bare strings, and counts what it cannot show", () => {
    const { steps, skipped } = parseSteps([
      { title: "Set up", body: "Install it", code: "npm i x\n\n", language: "bash" },
      "Then run it",
      { title: "" },
      42,
      null,
    ]);
    expect(steps).toEqual([
      { title: "Set up", body: "Install it", code: "npm i x", language: "bash" },
      { title: "", body: "Then run it", code: null, language: null },
      { title: "", body: "42", code: null, language: null },
    ]);
    expect(skipped).toBe(2);
  });
});

