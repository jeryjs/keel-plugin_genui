// checkProps: compile-time Scene/Shader problems become Error nodes, so ui_check and verify report them.
import { describe, expect, it } from "vitest";
import { strictCheckProps as checkProps } from "../strict";

describe("checkProps", () => {
  it("passes a valid shader and rejects broken GLSL", () => {
    const ok = "void mainImage(out vec4 c, in vec2 p){ c = vec4(p / iResolution.xy, 0.5, 1.0); }";
    expect(checkProps("Shader", { code: ok })).toEqual([]);
    expect(checkProps("Shader", { code: "void mainImage(out vec4 c, in vec2 p){ c = vec4(1.0 }" }).length).toBeGreaterThan(0);
    expect(checkProps("Shader", { code: "void main(){}" }).join(" ")).toMatch(/mainImage/);
    expect(checkProps("Shader", { code: ok, buffers: [1] as never }).join(" ")).toMatch(/GLSL text/);
  });
  it("rejects unknown scene shapes and ignores other components", () => {
    expect(checkProps("Scene", { objects: [{ shape: "box", at: [0, 0, 0] }] })).toEqual([]);
    expect(checkProps("Scene", { objects: [{ shape: "blob" }] }).length).toBeGreaterThan(0);
    expect(checkProps("Card", {})).toEqual([]);
  });
});
