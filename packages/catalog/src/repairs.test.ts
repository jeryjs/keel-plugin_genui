// Spec 10: one test per eager render-time repair, plus the limits.
import { describe, expect, it } from "vitest";
import { evaluate, formatDiagnostics, initialState, type Diagnostic } from "@genui/lang";
import { compile } from "./index";

function run(source: string) {
  const { program, diagnostics } = compile(source);
  if (program === null) throw new Error(formatDiagnostics(diagnostics));
  const out = evaluate(program, initialState(program));
  const all: Diagnostic[] = [...diagnostics, ...out.diagnostics];
  return {
    roots: out.roots,
    fixes: all.filter((d) => d.severity === "warning" && d.message.startsWith("auto-fixed:")).map((d) => d.message),
    errors: all.filter((d) => d.severity === "error").map((d) => d.message),
  };
}

describe("eager repairs", () => {
  it("wraps an object passed where a list is expected", () => {
    const r = run('Steps({title: "Design"})');
    expect(r.errors).toEqual([]);
    expect(r.roots[0]!.props.items).toEqual([{ title: "Design" }]);
    expect(r.fixes).toEqual(["auto-fixed: Steps items needs a list; wrapped an object in one"]);
  });

  it("wraps a single item passed where a list is expected", () => {
    const r = run('Steps("Design")');
    expect(r.errors).toEqual([]);
    expect(r.roots[0]!.props.items).toEqual(["Design"]);
    expect(r.fixes).toHaveLength(1);
  });

  it("infers Decision criteria from the options' score keys", () => {
    const r = run('Decision([{name: "A", scores: {Cost: 3, Speed: 5}}, {name: "B", scores: {Speed: 2, Risk: 1}}])');
    expect(r.errors).toEqual([]);
    expect(r.roots[0]!.type).toBe("Decision");
    expect(r.roots[0]!.props.criteria).toEqual([{ name: "Cost" }, { name: "Speed" }, { name: "Risk" }]);
    expect(r.fixes[0]).toMatch(/criteria were missing.*Cost, Speed, Risk/);
  });

  it("fixes the owner's Decision report: one object for options and no criteria", () => {
    const r = run('Card("Pick", [Decision({name: "Workers", scores: {Latency: 9, Cost: 8}})])');
    expect(r.errors).toEqual([]);
    const decision = (r.roots[0]!.props.children as { type: string; props: Record<string, unknown> }[])[0]!;
    expect(decision.type).toBe("Decision");
    expect(decision.props.options).toEqual([{ name: "Workers", scores: { Latency: 9, Cost: 8 } }]);
    expect(decision.props.criteria).toEqual([{ name: "Latency" }, { name: "Cost" }]);
    expect(r.fixes).toHaveLength(2);
  });

  it("lists Decision options given as an object keyed by name, then infers criteria", () => {
    const r = run("Decision(options: {a: {scores: {speed: 4}}, b: {scores: {speed: 2}}})");
    expect(r.errors).toEqual([]);
    const d = r.roots[0]!;
    expect(d.type).toBe("Decision");
    expect((d.props.options as { name: string }[]).map((o) => o.name)).toEqual(["a", "b"]);
    expect(d.props.criteria).toEqual([{ name: "speed" }]);
  });
  it("does not guess Decision criteria from positional scores", () => {
    const r = run('Decision([{name: "A", scores: [1, 2]}])');
    expect(r.roots[0]!.type).toBe("Error");
    expect(r.errors).toEqual(["Decision is missing criteria"]);
    expect(r.fixes).toEqual([]);
  });

  it("coerces numeric text where a number is expected", () => {
    const r = run('$n = 3\nSlider($n, "0", " 10 ")');
    expect(r.errors).toEqual([]);
    expect(r.roots[0]!.props).toMatchObject({ min: 0, max: 10 });
    expect(r.fixes).toHaveLength(2);
  });

  it("does not coerce text that is not a number", () => {
    expect(compile('$n = 3\nSlider($n, "zero", 10)').program).toBeNull();
  });

  it("maps a named arg that matches a param case-insensitively", () => {
    const r = run('$n = 3\nSlider($n, 0, 10, Label: "Seats")');
    expect(r.errors).toEqual([]);
    expect(r.roots[0]!.props.label).toBe("Seats");
    expect(r.fixes).toEqual(["auto-fixed: read `Label:` as `label:`"]);
  });

  it("still rejects named args that match nothing", () => {
    expect(compile('$n = 3\nSlider($n, 0, 10, colour: "red")').program).toBeNull();
  });
});
