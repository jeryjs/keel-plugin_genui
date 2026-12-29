import { describe, expect, it, vi } from "vitest";
import type { BridgeHost } from "@genui/bridge/server";
import { checkSpec, examples } from "./tools";

function fakeHost(files: Record<string, string> = {}): BridgeHost & { bash: ReturnType<typeof vi.fn>; write: ReturnType<typeof vi.fn> } {
  const write = vi.fn(async () => {});
  const bash = vi.fn(async () => ({ ok: true, output: "ran" }));
  return {
    bash, write,
    fs: {
      readText: async (p: string) => { if (p in files) return files[p]!; throw new Error("ENOENT " + p); },
      list: async () => [], glob: async () => ["src/a.ts", "src/b.ts"], stat: async () => ({}), write,
    },
    scm: { status: async () => ({}), log: async () => [] },
    fetch: vi.fn() as never,
    getActiveConversation: () => null,
    prompt: async () => ({ ok: true }),
  } as never;
}

describe("ui_check", () => {
  it("reports compile errors as isError", async () => {
    // Tabs and Table are both one edit away, so the closest-match fix can't pick one.
    const r = await checkSpec(fakeHost(), 'Card("x", [Tabls(["a"], [Text("a")])])');
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/Tabs|Table/);
  });

  it("auto-fixes a typo with one close component name", async () => {
    const r = await checkSpec(fakeHost(), 'Card("x", [Buton("a")])');
    expect(r.isError).toBe(false);
  });

  it("passes a clean spec and outlines it, accepting a fenced spec", async () => {
    const r = await checkSpec(fakeHost(), '```ui\nCard("Hi", [Text("hello")])\n```');
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/^✓ ok/);
    expect(r.text).toContain('Card "Hi"');
    expect(r.text).toContain("Text");
  });

  it("reads Load files server-side and reports missing ones", async () => {
    const ok = await checkSpec(fakeHost({ "d.json": '[{"a":1}]' }), 'rows = Load("d.json")\nCard("x", [Text("n=" + rows.length)])');
    expect(ok.isError).toBe(false);
    const missing = await checkSpec(fakeHost(), 'rows = Load("nope.json")\nCard("x", [Text("n=" + rows.length)])');
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain('Load("nope.json")');
  });

  it("runs read-only Queries, never shell queries or Mutations", async () => {
    const host = fakeHost();
    const r = await checkSpec(host, 'files = Query("files.glob", {pattern: "**"}, [])\nsh = Query("shell", {cmd: "rm -rf x"}, "")\nsave = Mutation("files.write", {path: "a", content: "b"})\nCard("x", [Table(["p"], files.data.map((p) => [p])), Button("Save", Run(save))])');
    expect(r.text).toContain("Query files (files.glob): ok, 2 items");
    expect(r.text).toContain("shell has side effects");
    expect(r.text).toContain("Mutations not executed");
    expect(host.bash).not.toHaveBeenCalled();
    expect(host.write).not.toHaveBeenCalled();
    expect(r.isError).toBe(false);
  });

  it("surfaces probe failures", async () => {
    const r = await checkSpec(fakeHost(), '$n = 1\nCard("x", [Slider($n, 0, 10), Text("per " + fmt(100 / $n))])');
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/setting \$n to 0/);
  });
});

describe("ui_examples", () => {
  const gallery = { Decision: 'Card("d", [])', "Decision-percent": "x", Table: "t" };
  it("returns signatures and gallery snippets", () => {
    const r = examples(["Decision"], gallery);
    expect(r.isError).toBe(false);
    expect(r.text).toContain("Decision(options, criteria");
    expect(r.text).toContain("```ui\nCard(\"d\", [])\n```");
  });
  it("lists a whole group", () => {
    expect(examples(["Manage"], gallery).text).toContain("Plan(");
  });
  it("suggests a near name", () => {
    const r = examples(["Decison"], gallery);
    expect(r.isError).toBe(true);
    expect(r.text).toContain("Decision");
  });
});
