import { describe, expect, it } from "vitest";
import { evaluate, initialState, probeInteractions } from "@genui/lang";
import { compile } from "./index";

describe("Queue, Other and item feedback", () => {
  it("Queue evaluates to a queue action", () => {
    const { program, diagnostics } = compile('Button("Note", Queue("keep " + "it"))');
    expect(diagnostics).toEqual([]);
    const out = evaluate(program!, initialState(program!));
    expect(JSON.stringify(out.roots)).toContain('{"kind":"action","type":"queue","text":"keep it"}');
  });

  it("Queue needs text", () => {
    const { program } = compile('Button("Note", Queue([1]))');
    const out = evaluate(program!, initialState(program!));
    expect(out.diagnostics.map((d) => d.message).join("\n")).toMatch(/Queue needs text/);
  });

  it("Queue runs inside Do", () => {
    const { program, diagnostics } = compile('$a = 1\nButton("Go", Do([Set($a, 2), Queue("x"), Send("y")]))');
    expect(diagnostics).toEqual([]);
    const state = initialState(program!);
    const initial = evaluate(program!, state);
    expect(probeInteractions(program!, state, initial).failures).toEqual([]);
  });

  it("Other and comments/editable compile on every catalog component that takes them", () => {
    for (const src of [
      'Other()',
      'Other("Something else…", "Tell me")',
      'Steps([{title: "a"}], comments: true, editable: true)',
      'List(["a"], comments: true, editable: true)',
      'Table(["a"], [[1]], comments: true)',
      '$v = "a"\nOptionCards($v, [{value: "a"}], comments: true)',
      'Plan([{title: "a"}], comments: true, editable: true)',
      'Findings([{severity: "warn", title: "a"}], comments: true, editable: true)',
      'Decision([{name: "a", scores: [1]}], ["x"], comments: true)',
    ]) {
      expect(compile(src).diagnostics, src).toEqual([]);
    }
  });

  it("rejects comments on a component without them", () => {
    expect(compile('Timeline([], comments: true)').diagnostics.length).toBeGreaterThan(0);
  });
});
