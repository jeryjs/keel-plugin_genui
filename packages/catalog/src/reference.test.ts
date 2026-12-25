import { describe, expect, it } from "vitest";
import { evaluate, formatDiagnostics, initialState, probeInteractions } from "@genui/lang";
import { alwaysOnText, compile, COMPONENTS, referenceText } from "./index";

const examples = (text: string) => [...text.matchAll(/```ui\n([\s\S]*?)```/g)].map((m) => m[1]!);

describe("always-on reference", () => {
  it("has examples, and every one compiles, renders and passes its probes", () => {
    const found = examples(alwaysOnText());
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const source of found) {
      const { program, diagnostics } = compile(source);
      expect(formatDiagnostics(diagnostics), source).toBe("");
      const state = initialState(program!);
      const initial = evaluate(program!, state);
      expect(formatDiagnostics(initial.diagnostics), source).toBe("");
      const probes = probeInteractions(program!, state, initial);
      expect(probes.failures.map((f) => f.probe.describe), source).toEqual([]);
    }
  });

  it("names every component: Layout/Content/Data/Inputs with signatures, the rest by name", () => {
    const text = referenceText();
    for (const name of Object.keys(COMPONENTS)) expect(text, name).toMatch(new RegExp(`\\b${name}\\b`));
    expect(text).toContain("Queue(text)");
    expect(text).toContain("means name.data");
  });

  it("mentions ui_check only when it is registered", () => {
    expect(referenceText()).not.toContain("ui_check");
    expect(referenceText({ check: true })).toContain("call ui_check(spec)");
  });

  it("stays under the 4k always-on budget (rough chars/3.6; verify measures o200k)", () => {
    expect(alwaysOnText().length / 3.6).toBeLessThan(4000);
  });
});
