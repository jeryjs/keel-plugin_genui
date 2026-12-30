import { expect, it } from "vitest";
import { refused } from "./host";

it("falls back to the composer only on an explicit refusal", () => {
  expect(refused({ delivered: false, error: "unknown conversation" })).toBe(true);
  expect(refused({ delivered: true })).toBe(false);
  expect(refused(null)).toBe(false);
  expect(refused(undefined)).toBe(false);
});
