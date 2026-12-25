import { expect, it } from "vitest";
import { CSS } from "./theme";

// Keel ships --text-strong with a dark-theme value even on light themes, so
// strong text must follow --text instead (regression: invisible Metric values).
it("does not depend on Keel's --text-strong", () => {
  expect(CSS).not.toContain("--text-strong");
});

it("puts tone classes after every base color rule so tones win", () => {
  const tone = CSS.indexOf(".t-good{");
  expect(tone).toBeGreaterThan(CSS.indexOf(".g-metric-v{"));
  expect(tone).toBeGreaterThan(CSS.lastIndexOf("color:var(--g-strong)"));
});
