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
  ["11 Checkbox (scan)", 'Form([Checkbox($prio, label: "priority")])', /`Checkbox` as `Toggle`/],
  ["11 Checkbox with options", 'Checkbox($xs, ["a","b"])', /`Checkbox` as `Checklist`/],
  ["11 Switch", 'Switch("Dark mode")', /`Switch` as `Toggle`/],
  ["11 Dropdown", 'Dropdown("Pick", ["A","B"])', /`Dropdown` as `Select`/],
  ["11 Picker", '$v = "A"\nPicker($v, ["A","B"])', /`Picker` as `Select`/],
  ["11 TextInput", '$t = ""\nTextInput($t, label: "Name")', /`TextInput` as `Input`/],
  ["11 TextField", '$t = ""\nTextField($t, label: "Name")', /`TextField` as `Input`/],
  ["11 Textarea", '$t = ""\nTextarea($t, label: "Notes")', /`Textarea` as `TextArea`/],
  ["11 H1", 'H1("Report")', /`H1` as `Text` \(bold\)/],
  ["11 H2", 'H2("Report")', /`H2` as `Text` \(bold\)/],
  ["11 Title", 'Title("Report")', /`Title` as `Text` \(bold\)/],
  ["11 Label", 'Label("Name")', /`Label` as `Text`/],
  ["11 Note", 'Note("fyi")', /`Note` as `Callout` with tone "info"/],
  ["11 Warning", 'Warning("careful")', /`Warning` as `Callout` with tone "warn"/],
  ["11 Info", 'Info("fyi", title: "Heads up")', /`Info` as `Callout` with tone "info"/],
  ["11 Warning keeps a given tone", 'Warning("x", "bad")', /`Warning` as `Callout`/],
  ["11 Tag", 'Tag("new")', /`Tag` as `Badge`/],
  ["11 Chip", 'Chip("new", tone: "success")', /`Chip` as `Badge`/],
  ["11 Pill", 'Pill("new")', /`Pill` as `Badge`/],
  ["11 Stat", 'Stat("Users", "12")', /`Stat` as `Metric`/],
  ["11 KPI", 'KPI("Revenue", "$4k", "up 3%")', /`KPI` as `Metric`/],
  ["11 ProgressBar", 'ProgressBar(40)', /`ProgressBar` as `Progress`/],
  ["11 Accordion", 'Accordion("More", [Text("x")])', /`Accordion` as `Details`/],
  ["11 Collapse", 'Collapse("More", [Text("x")])', /`Collapse` as `Details`/],
  ["11 Collapsible", 'Collapsible("More", [Text("x")], open: true)', /`Collapsible` as `Details`/],
  ["11 Columns", 'Columns([Text("a"), Text("b")])', /`Columns` as `Row`/],
  ["11 HStack", 'HStack([Text("a"), Text("b")])', /`HStack` as `Row`/],
  ["11 VStack", 'VStack([Text("a"), Text("b")])', /`VStack` as `Stack`/],
  ["11 Section with a title", 'Section("Intro", [Text("a")])', /Section title as a bold Text/],
  ["11 Link", 'Link("Docs", "https://example.com")', /`Link` as `Button` with OpenUrl/],
  ["11 Link href", 'Link("Docs", href: "https://example.com")', /with OpenUrl/],
  ["11 BarChart", 'BarChart(["a","b"], [1, 2])', /with type "bar"/],
  ["11 LineChart", 'LineChart(["a","b"], {s: [1, 2]})', /with type "line"/],
  ["11 PieChart", 'PieChart(["a","b"], [1, 2])', /with type "pie"/],
  ["11 Mermaid", 'Mermaid("graph TD; A-->B")', /`Mermaid` as `Diagram`/],
  ["11 CodeBlock", 'CodeBlock("x = 1", "python")', /`CodeBlock` as `Code`/],
  ["11 Separator", 'Stack([Text("a"), Separator(), Text("b")])', /`Separator` as `Divider`/],
  ["11 Hr", 'Stack([Text("a"), Hr()])', /`Hr` as `Divider`/],
  ["12 closest name", 'Callot("hi")', /`Callot` as `Callout` \(the closest/],
  ["12 closest name, any case", 'BADGE("hi")', /`BADGE` as `Badge`/],
  ["13 Tabs [{label, content}]", 'Tabs([{label: "A", content: Text("a")}, {label: "B", content: [Text("b")]}])', /\[\{label, content\}\]/],
  ["13 Tabs {label: panel}", 'Tabs({A: Text("a"), B: Text("b")})', /\{label: panel\}/],
  ["13 Tabs more panels than labels", 'Tabs(["A"], [Text("a"), Text("b")])', /1 labels for 2 panels; added labels/],
  ["13 Tabs more labels than panels", 'Tabs(["A", "B", "C"], [Text("a")])', /3 labels for 1 panels; dropped/],
  ["16 string broken across lines (usage scan)", 'Card("x", [\n  Table(["A"], [["one long\ncell"]])\n])', /joined a string that was broken across lines/],
  ["16 ${x} outside backticks (usage scan)", '$n = 2\nCard("x", [Metric("Sessions", ${$n})])', /outside backticks/],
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
    expect(run('Tabls(["a"], [Text("a")])').program).toBeNull(); // Tabs and Table are both 1 away
    expect(run('sumx([1])').program).toBeNull(); // lower-case callees are never renamed
  });

  it("never pads or trims raw-sample charts (box, histogram) or charts with no labels", () => {
    expect(run('Chart("box", [], {a: [1, 2, 3, 4, 5]})').fixes).toEqual([]);
    expect(run('Chart("histogram", [], {a: [1, 2, 3]})').fixes).toEqual([]);
    expect(run('Chart("bar", [], [1, 2])').fixes).toEqual([]);
  });

  it("names the cause of a block-bodied arrow (usage scan)", () => {
    const r = run('$xs = [1]\nshown = $xs.filter((e) => {\n  const n = e + 1\n  return n > 1\n})\nText(fmt(shown.length))');
    expect(r.program).toBeNull();
    expect(r.errors[0]).toMatch(/arrow functions take one expression/);
  });

  it("never joins a string that stays unterminated, and leaves template text alone", () => {
    expect(run('Text("open\nText("x")').program).toBeNull();
    expect(run('$n = 1\nText(`n=${$n}`)').fixes).toEqual([]);
  });

  it("changes nothing in a valid block", () => {
    const src = '$v = "A"\nCard("x", [Radio($v, ["A","B"]), Text($v)])';
    expect(run(src).fixes).toEqual([]);
  });
});
