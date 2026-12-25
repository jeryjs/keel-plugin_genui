// @vitest-environment happy-dom
// The dev group (a lazy chunk): every gallery example renders once its chunk loads, the
// real tool reports in gallery/data render without errors, and Findings' feedback queues.
import { describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { parseDataFile } from "@genui/lang";
import { renderBlock } from "./block";
import { RuntimeContext } from "./host";
import * as dev from "./components/dev";
import { settled } from "./widgets.test";

const FILES = import.meta.glob<string>("../../../gallery/*.ui", { query: "?raw", import: "default", eager: true });
const DATA = import.meta.glob<string>("../../../gallery/data/**/*", { query: "?raw", import: "default", eager: true });
const read = (name: string): string => Object.entries(FILES).find(([path]) => path.endsWith("/" + name + ".ui"))![1];
const load = (file: string) => {
  const [path, text] = Object.entries(DATA).find(([p]) => p.endsWith("/data/" + file))!;
  const loaded = parseDataFile(path, text);
  if (!loaded.ok) throw new Error(loaded.error);
  return loaded.value;
};
const mount = (node: preact.ComponentChild) => { const el = document.createElement("div"); render(node, el); return el; };

describe("dev group", () => {
  for (const name of ["Tests", "Json", "Logs-lines", "StackTrace", "Findings", "Findings-ship", "Coverage", "Dependencies-list", "Pipeline-stages", "Benchmark", "Benchmark-context", "Benchmark-runs-list", "Waterfall", "Treemap", "Treemap-tree"]) {
    it(name, async () => {
      const root = renderBlock(read(name)).shadowRoot!;
      await settled(root);
      expect(root.querySelector(".g-err")?.textContent ?? null).toBeNull();
      expect(root.innerHTML).not.toContain("is not available yet");
      expect(root.querySelector(".d-col")).not.toBeNull();
    });
  }
  const reports: [keyof typeof dev, string, string, string][] = [
    ["Tests", "results", "pytest-junit.xml", "failed"],
    ["Tests", "results", "vitest-junit.xml", "passed"],
    ["Logs", "output", "logs/vitest-run.log", "lines"],
    ["StackTrace", "trace", "traces/python-chain.txt", "While handling"],
    ["StackTrace", "trace", "traces/java-caused-by.txt", "Caused by"],
    ["Findings", "items", "eslint.json", "ESLint"],
    ["Findings", "items", "eslint.sarif", ""],
    ["Coverage", "report", "lcov.info", "lcov"],
    ["Coverage", "report", "coverage.out", "go"],
    ["Dependencies", "report", "npm-audit.json", "npm audit"],
    ["Pipeline", "run", "gh-run-failed.json", "failed"],
    ["Benchmark", "results", "hyperfine-startup.json", "hyperfine"],
    ["Waterfall", "spans", "python-org.har", "total"],
    ["Treemap", "items", "esbuild-meta.json", "Treemap"],
    ["Json", "value", "github-release.json", "keys"],
  ];
  for (const [name, param, file, contains] of reports) {
    it(name + " reads " + file, () => {
      const Renderer = dev[name];
      const el = mount(<Renderer props={{ [param]: load(file) }} />);
      expect(el.querySelector(".g-err")?.textContent ?? null).toBeNull();
      expect(el.textContent).toContain(contains);
    });
  }
  it("Findings queues a comment through useItemFeedback", async () => {
    const run = vi.fn(async () => {});
    const runtime = { setValue: () => {}, getValue: () => undefined, run, answer: async () => {}, sent: [], file: () => undefined, blockKey: "t" };
    const el = mount(<RuntimeContext.Provider value={runtime}><dev.Findings props={{ items: [{ severity: "high", title: "Leaks the token" }], comments: true }} /></RuntimeContext.Provider>);
    [...el.querySelectorAll("button")].find((b) => b.textContent === "Comment")!.click();
    await new Promise((r) => setTimeout(r, 0));
    const box = el.querySelector("textarea")!;
    box.value = "rotate it too";
    box.dispatchEvent(new Event("input"));
    await new Promise((r) => setTimeout(r, 0));
    [...el.querySelectorAll("button")].find((b) => b.textContent === "Add to reply")!.click();
    expect(run).toHaveBeenCalledWith([{ kind: "action", type: "queue", text: "On finding 1 (Leaks the token): rotate it too" }]);
  });
});
