// Gallery-style Query / Mutation examples, compiled against the real catalog.
// The orchestrator copies these into gallery/ (phase 3 owns that folder).
import { describe, expect, it } from "vitest";
import { compile } from "./index";
import { DataRuntime, evaluate, formatDiagnostics, initialState, probeInteractions, type Action, type DataHost, type UiNode, type UiState } from "@genui/lang";

export const DATA_FIXTURES: Readonly<Record<string, string>> = {
  "query-search": `$q = ""
users = Query("list_users", {search: $q}, [])
Card("Users", [
  Input($q, label: "Search"),
  users.status == "error" ? Callout("Couldn't load users: " + users.error, tone: "bad") : null,
  Table(["name", "email"], users)
])`,
  "mutation-form": `$title = ""
tickets = Query("list_tickets", {}, [])
create = Mutation("create_ticket", {title: $title})
Card("New ticket", [
  Input($title, label: "Title"),
  Button("Create", Do([Run(create), Run(tickets), Reset($title)])),
  create.status == "error" ? Callout("Not created: " + create.error, tone: "bad") : null,
  create.status == "success" ? Badge("Created", tone: "good") : null,
  Table(["title", "status"], tickets.data)
])`,
  "query-refresh": `health = Query("service_health", {service: "api"}, {up: 0, total: 0}, 30)
Card("API health", [
  Row([Metric("Up", health.data.up), Metric("Total", health.data.total)]),
  Text("Status: " + health.status),
  Button("Refresh now", Run(health))
])`,
  "query-chain": `me = Query("current_user", {}, {id: null, name: "…"})
issues = Query("list_issues", {assignee: me.data.id}, [])
Card("My issues", [
  Text("Signed in as " + me.data.name),
  Table(["title", "state"], issues)
])`,
};

function build(source: string) {
  const result = compile(source);
  if (result.program === null) throw new Error(formatDiagnostics(result.diagnostics));
  return result.program;
}

describe("data fixtures", () => {
  for (const [name, source] of Object.entries(DATA_FIXTURES)) {
    it(`${name} compiles, renders and survives every data probe`, () => {
      const program = build(source);
      const state = initialState(program);
      const initial = evaluate(program, state);
      expect(formatDiagnostics(initial.diagnostics)).toBe("");
      const report = probeInteractions(program, state, initial);
      expect(report.failures.map((f) => `${f.probe.describe}: ${formatDiagnostics(f.diagnostics)}`)).toEqual([]);
    });
  }

  it("mutation-form runs end to end through a DataRuntime", async () => {
    const program = build(DATA_FIXTURES["mutation-form"]!);
    let state: UiState = { ...initialState(program), title: "Printer jam" };
    const rows = [{ title: "old", status: "open" }];
    const calls: string[] = [];
    const host: DataHost = {
      query: async (tool) => (calls.push(tool), [...rows]),
      mutate: async (tool, args) => {
        calls.push(`${tool}:${JSON.stringify(args)}`);
        rows.push({ title: String((args as { title: string }).title), status: "open" });
        return { ok: true };
      },
    };
    const runtime = new DataRuntime({ program, host, getState: () => state, setState: (p) => (state = { ...state, ...p }) });
    runtime.start();
    const card = evaluate(program, state, undefined, runtime.snapshot()).roots[0] as UiNode;
    const button = (card.props.children as UiNode[]).find((n) => n.type === "Button")!;
    expect(await runtime.run(button.props.action as Action[])).toBe(true);
    expect(calls).toEqual(["list_tickets", 'create_ticket:{"title":"Printer jam"}', "list_tickets"]);
    expect(state.title).toBe("");
    const after = evaluate(program, state, undefined, runtime.snapshot());
    const children = (after.roots[0] as UiNode).props.children as UiNode[];
    expect(children.map((n) => n.type)).toEqual(["Input", "Button", "Badge", "Table"]);
    expect((children[3]!.props.rows as unknown[]).length).toBe(2);
    runtime.dispose();
  });
});
