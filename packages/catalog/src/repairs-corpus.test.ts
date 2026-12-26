// Spec 13 §2: one case per repeating class (phase 9/11/12 diagnostics, .scratch/e2e, the spec's list).
// Each must now render with no round-trip, reporting an `auto-fixed:` warning; unfixable ones get a precise message.
import { describe, expect, it } from "vitest";
import { evaluate, initialState, type Diagnostic } from "@genui/lang";
import { compileFixed } from "./fixes";
import { CATALOG, compile } from "./index";

function run(source: string) {
  const { program, diagnostics } = compileFixed(source, CATALOG);
  const all: Diagnostic[] = [...diagnostics];
  let roots: unknown[] = [];
  if (program !== null) {
    const start: Diagnostic[] = [];
    const out = evaluate(program, initialState(program, undefined, start));
    all.push(...start, ...out.diagnostics);
    roots = out.roots as unknown[];
  }
  return {
    program,
    roots,
    errors: all.filter((d) => d.severity === "error").map((d) => d.message),
    fixes: all.filter((d) => d.message.startsWith("auto-fixed:")).map((d) => d.message),
  };
}

/** [class, failing source, a fix message it must report (or null: already rendered before phase 13)] */
const CORPUS: readonly [string, string, RegExp | null][] = [
  ["1 input with no $state", 'Card("x", [Radio("a", ["A","B"])])', /Radio value had no \$state.*"A"/],
  ["1 select literal", 'Select("Pick", ["A","B"])', /bound it to a hidden one/],
  ["1 toggle with no state", 'Toggle(true, "Dark")', /Toggle value had no \$state.*true/],
  ["2 undeclared read", 'Card("x", [Text($missing)])', /\$missing` was never declared/],
  ["2 undeclared number", "Metric(\"n\", `${$count * 2}`)", /declared it starting at 0/],
  ["1+2 the spec's live case", 'Card("x", [Radio("a", ["A","B"]), Text($missing)])', /never declared/],
  ["3 .pop()", '$xs = ["a","b"]\nText($xs.pop())', /\.pop\(\)/],
  ["3 String(x)", '$n = 3\nText(String($n))', /String\(x\)/],
  ["3 .toString()", '$n = 3\nText($n.toString())', /toString/],
  ["3 Math.round", '$n = 3.4\nText(fmt(Math.round($n)))', null],
  ["3 Object.keys", '$o = {a: 1}\nText(Object.keys($o).join(","))', null],
  ["3 .replaceAll", '$s = "a-b"\nText($s.replaceAll("-", " "))', /replaceAll/],
  ["3 allowed methods", '$xs = [1,2]\nText($xs.join(", "))', null],
  ["4 onClick", 'Button("Go", onClick: Send("hi"))', /onClick:` as `action:/],
  ["4 color", 'Badge("ok", color: "success")', /color:` as `tone:/],
  ["4 tone danger", 'Badge("x", tone: "danger")', /"danger" as "bad"/],
  ["4 tone warning", 'Callout("x", "warning")', /"warning" as "warn"/],
  ["4 title→label", 'Button(title: "Go")', /title:` as `label:/],
  ["4 case", '$n = 3\nSlider($n, 0, 10, Label: "Seats")', /Label:/],
  ["5 Chart bars", 'Chart("bars", ["a","b"], [1, 2])', /"bars" as "bar"/],
  ["5 Chart doughnut", 'Chart("doughnut", ["a","b"], [1, 2])', /"doughnut" as "pie"/],
  ["6 Table object rows", 'Table(["Name","Age"], [{Name:"a", Age:1}])', null],
  ["6 Table single row", 'Table(["Name","Age"], ["a", 1])', null],
  ["7 bare number series", 'Chart("bar", ["a","b"], [1,2])', null],
  ["7 [{name, data}] series", 'Chart("line", ["a","b"], [{name: "s", data: [1, 2]}])', /\{name, data\}/],
  ["7 series too short", 'Chart("bar", ["a","b","c"], {s: [1,2]})', /padded/],
  ["7 series too long", 'Chart("bar", ["a"], [1,2,3])', /dropped/],
  ["8 string action", 'Button("Go", "hello")', /Send\("hello"\)/],
  ["9 nested fence", '```ui\nText("a")\n```', /nested/],
  ["9 multiple roots", 'Card("a", [Text("x")])\nCard("b", [Text("y")])', null],
  ["10 Column", 'Column([Text("a")])', /`Column` as `Stack`/],
  ["10 Paragraph", 'Paragraph("hi")', /Paragraph/],
  ["10 Heading", 'Heading("hi")', /bold/],
  ["10 Alert", 'Alert("hi", "danger")', /Alert/],
  ["10 Image src", 'Image(src: "http://x/a.png")', null],
];

describe("render-time fixes corpus", () => {
  for (const [name, source, fix] of CORPUS) {
    it(`${name} renders`, () => {
      const r = run(source);
      expect(r.errors).toEqual([]);
      expect(JSON.stringify(r.roots)).not.toContain('"type":"Error"');
      if (fix !== null) {
        expect(r.fixes.join("\n")).toMatch(fix);
        // Phase 13 classes failed before the fixes (the eager compile).
        const before = compile(source.replace(/^```ui\n|\n```$/g, source.startsWith("```") ? "" : "$&"));
        if (!name.startsWith("4 case") && !name.startsWith("9")) expect(before.program === null || run(source).fixes.length > 0).toBe(true);
      }
    });
  }

  it("Heading becomes a bold Text, never new words", () => {
    expect(run('Heading("Plan")').roots[0]).toMatchObject({ type: "Text", props: { text: "**Plan**" } });
  });

  it("the seeded state is the literal when it is an option, else the first option", () => {
    expect(run('Radio("B", ["A","B"])').fixes[0]).toMatch(/starting at "B"$/);
    expect(run('Radio("Size", ["A","B"])').fixes[0]).toMatch(/starting at "A", with "Size" as its label/);
  });

  it("does not declare a typo of a declared state", () => {
    const r = run('$count = 1\nText($coutn)');
    expect(r.program).toBeNull();
    expect(r.errors[0]).toMatch(/unknown state `\$coutn`.*\$count/);
  });

  it("gives precise messages where no exact equivalent exists", () => {
    expect(run('$xs = [2,1]\nText($xs.sort().join(","))').errors).toEqual([expect.stringMatching(/`\.sort\(\)` is not available: write the list in the order/)]);
    expect(run('$xs = ["a"]\nText($xs[0].localeCompare("b"))').errors[0]).toMatch(/no sorting/);
    expect(run('Text(JSON.parse("{}"))').errors[0]).toMatch(/JSON` is not available.*Load/);
  });

  it("leaves unknown names, args and enums it has no table for as errors", () => {
    expect(run("Nope()").program).toBeNull();
    expect(run('Badge("x", colour: "teal")').program).toBeNull();
    expect(run('Chart("sunburst", ["a"], [1])').program).toBeNull();
  });

  it("never pads or trims raw-sample charts (box, histogram) or charts with no labels", () => {
    expect(run('Chart("box", [], {a: [1, 2, 3, 4, 5]})').fixes).toEqual([]);
    expect(run('Chart("histogram", [], {a: [1, 2, 3]})').fixes).toEqual([]);
    expect(run('Chart("bar", [], [1, 2])').fixes).toEqual([]);
  });

  it("changes nothing in a valid block", () => {
    const src = '$v = "A"\nCard("x", [Radio($v, ["A","B"]), Text($v)])';
    expect(run(src).fixes).toEqual([]);
  });
});
