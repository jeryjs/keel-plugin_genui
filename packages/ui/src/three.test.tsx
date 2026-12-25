// @vitest-environment happy-dom
// The 3d group (a lazy chunk): gallery Scenes and Shaders compile (checkProps passes) and mount.
// happy-dom has no WebGL, so drawing itself is covered by the live check in Keel.
import { describe, expect, it } from "vitest";
import { renderBlock } from "./block";
import { settled } from "./widgets.test";
import { rampColor, rotationRows } from "./components/three/sceneMath";

const FILES = import.meta.glob<string>("../../../gallery/*.ui", { query: "?raw", import: "default", eager: true });
const read = (name: string): string => Object.entries(FILES).find(([path]) => path.endsWith("/" + name + ".ui"))![1];

describe("3d group", () => {
  for (const name of ["Scene", "Scene-animated", "Scene-glass", "Scene-model", "Scene-surface", "Shader", "Shader-buffers", "Shader-inputs"]) {
    it(name, async () => {
      const root = renderBlock(read(name)).shadowRoot!;
      await settled(root);
      expect(root.querySelector(".g-diag")).toBeNull();
      expect(root.innerHTML).not.toContain("is not available yet");
      expect(root.querySelector(".t3-box")).not.toBeNull();
    });
  }
  it("broken GLSL becomes an Error line before any GPU work", async () => {
    const root = renderBlock('Shader("void mainImage(out vec4 c, in vec2 p){ c = vec4(1.0 }")').shadowRoot!;
    await settled(root);
    expect(root.querySelector(".g-err")).not.toBeNull();
    expect(root.querySelector(".t3-box")).toBeNull();
  });
  it("scene math", () => {
    expect(rampColor([[0, 0, 0], [1, 1, 1]], 0.5)).toEqual([0.5, 0.5, 0.5]);
    expect(rotationRows([0, 0, 0])[0]).toEqual([1, 0, 0]);
  });
});
