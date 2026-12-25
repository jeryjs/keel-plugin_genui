import { describe, expect, it } from "vitest";
import { compile, evaluate, formatDiagnostics, initialState, LANG, type Catalog } from "./index";

// A two-component catalog: lang knows no components of its own.
const catalog: Catalog = {
  components: new Map([
    ["Text", { params: [{ name: "text", kind: "text" }] }],
    ["Stack", { params: [{ name: "children", kind: "nodes" }] }],
  ]),
};

describe("lang", () => {
  it("claims the ui fence", () => expect(LANG).toBe("ui"));

  it("compiles and evaluates against an injected catalog", () => {
    const { program, diagnostics } = compile('$n = 2\nStack([Text(`n=${$n * 3}`)])', catalog);
    expect(formatDiagnostics(diagnostics)).toBe("");
    const { roots } = evaluate(program!, initialState(program!));
    expect(roots[0]?.type).toBe("Stack");
    expect((roots[0]?.props.children as any)[0].props.text).toBe("n=6");
  });

  it("rejects components the catalog does not hold", () => {
    const { program, diagnostics } = compile('Button("x")', catalog);
    expect(program).toBeNull();
    expect(formatDiagnostics(diagnostics)).toContain("`Button` is not a component");
  });
});
