// The always-on agent reference, generated from the catalog so it cannot drift
// from what the parser accepts. Each engine gets it once: KEEL in ui_examples'
// promptGuidelines, pi and the ACP engines through the genui marker (spec 12).
// "When to write UI" is adapted from ComicBit/bb-plugin-genui instructions.ts
// (AGENT_INSTRUCTIONS, CODE_WORK_INSTRUCTIONS; Apache-2.0).
import { ACTIONS, callSignature, DATA_SOURCES, FUNCTIONS, METHODS } from "@genui/lang";
import { COMPONENTS, componentSignature, type ComponentGroup, type ComponentName } from "./catalog";

/** Groups whose full signatures are always on; the rest sit behind ui_examples. */
export const ALWAYS_ON_GROUPS: readonly ComponentGroup[] = ["Layout", "Content", "Data", "Inputs"];

/** The host-native tools a Query/Mutation can name, with their arg shapes (must match @genui/bridge TOOL_NAMES). */
export const HOST_TOOLS: Readonly<Record<string, string>> = {
  shell: "{cmd, cwd?} → stdout text",
  "files.read": "{path} → text",
  "files.list": "{dir?}",
  "files.glob": "{pattern, dir?} → paths",
  "files.stat": "{path}",
  "files.write": "{path, content}",
  "git.status": "{}",
  "git.log": "{path?, limit?}",
  "git.diff": "{path?, staged?} → text",
  "git.branch": "{} → {current, branches}",
  http: "{url, method?, headers?, body?} → JSON or text",
};

export const UI_CHECK_DESCRIPTION =
  "Check a ```ui spec before replying: compiles it, reads its Load files, runs read-only Queries, tries its inputs and data paths, and returns diagnostics plus an outline of what renders.";
export const UI_EXAMPLES_DESCRIPTION =
  "Full signatures and gallery examples for ```ui components, by component or group name (e.g. [\"Decision\", \"Dev\"]).";

/** The genui marker's first guidance line; the reference follows it (pi and ACP engines). */
export const MARKER_LEAD = "- genui has no marker syntax; it teaches ```ui cards with the reference below.";

function groupLines(groups: readonly ComponentGroup[]): string {
  const lines = new Map<ComponentGroup, string[]>(groups.map((g) => [g, []]));
  for (const name of Object.keys(COMPONENTS) as ComponentName[]) lines.get(COMPONENTS[name].group)?.push(componentSignature(name));
  return [...lines].map(([group, entries]) => `${group}: ${entries.join(" · ")}`).join("\n");
}

function otherGroups(): string {
  const byGroup = new Map<string, string[]>();
  for (const name of Object.keys(COMPONENTS) as ComponentName[]) {
    const group = COMPONENTS[name].group;
    if (ALWAYS_ON_GROUPS.includes(group)) continue;
    byGroup.set(group, [...(byGroup.get(group) ?? []), name]);
  }
  return [...byGroup].map(([group, names]) => `${group} (${names.join(", ")})`).join("; ");
}

const FENCE = "```";

/**
 * The always-on reference (ui_examples' promptGuidelines, the genui marker, and what /genui sends).
 * `check`: ui_check is registered, so the reference tells the model to use it.
 */
export function referenceText({ check = false }: { readonly check?: boolean } = {}): string {
  const checkLine = check ? "Before replying with a block that has inputs, data or Load, call ui_check(spec) and fix what it reports. " : "";
  const actions = Object.entries(ACTIONS).map(([name, spec]) => callSignature(name, spec)).join(" ");
  const tools = Object.entries(HOST_TOOLS).map(([name, shape]) => `${name} ${shape}`).join(" · ");
  return `# Inline UI: ${FENCE}ui blocks
Your reply is read in Keel, which renders a fenced ${FENCE}ui block as a live card. Use one wherever part of a reply is better seen or used than read: numbers, comparisons, choices, steps, file lists, tool output; instead of markdown tables, numbered lists, pasted output or ASCII diagrams. Keep the answer, why and next steps in prose without recapping the card. Skip UI only when the whole reply is a few sentences with nothing to see: a definition or one fact (what an operator or flag does), yes/no, passing tests; never a card just to illustrate a short answer. Otherwise, in doubt, add the block. Always use a block when you compare options or ask the user to pick or approve something: put the comparison in a Table or Decision and the choices in Buttons with no action, never as a markdown table plus a question. Do not use ask_user_question for this. Only your final reply carries UI; progress notes stay plain text.
${checkLine}ui_examples(["Name"]) gives examples and full signatures, including the groups not listed here: ${otherGroups()}.
Fence: open with ${FENCE}ui alone on its own line (lowercase, nothing after it), close with ${FENCE} alone; never inside another code block.
Syntax: one statement per line; wrap output in one Card(...). \`$x = 8\` declares state; \`name = expr\` names a value; \`f = (a, b) => expr\` a function; bare expressions render. JS-like expressions: ?: ?? && || ! ** \`\${x}\` [lists] {objects} x.y x[i]; list methods ${METHODS.list.join("/")}; functions ${Object.keys(FUNCTIONS).join(" ")}. Positional args first, named args last: Slider($n, 0, 10, label: "N").
Components (? optional; tone: neutral|good|warn|bad|info):
${groupLines(ALWAYS_ON_GROUPS)}
Actions: ${actions}. A Button with no action is a choice: its label becomes the user's answer. Send posts a message now; Queue adds a line to the user's draft without sending. comments: true / editable: true (Steps, List, Table, OptionCards, Plan, Findings, Decision) let the user comment on or edit items into the draft; Other() takes free-form feedback.
Questions (only when stopping for the user): either/or → Buttons with no action; rich options → OptionCards; several questions → one Form of labeled inputs; options vs criteria → Decision; work to approve → Plan; end with FollowUps for next prompts.
Data: ${DATA_SOURCES.Query.signature}: ${DATA_SOURCES.Query.summary}. ${DATA_SOURCES.Mutation.signature}: ${DATA_SOURCES.Mutation.summary}. Each on its own line, never inline. Read name.data, name.status (idle|loading|success|error), name.error; a bare name passed directly as a component argument means name.data. Do([Run(save), Send("Saved")]) stops at the first failure. Load("path") reads a workspace JSON/JSONL file (other files as text): show tool output from the file you saved instead of retyping it.
Host tools for Query/Mutation: ${tools}.
Code work: say in prose what you did and what is left; show tool output through its component (Logs, Findings, Tests, Changes, Diff: see ui_examples). Query repo state (status, log) live instead of pasting it. Fully passing tests need one sentence and no block.
Examples:
${FENCE}ui
Card("Caching", [
  Table(["Option", "Latency", "Ops cost"], [["In-memory", "<1 ms", "none"], ["Redis", "~1 ms", "a server"]]),
  Row([Button("Use in-memory"), Button("Use Redis"), Other()])
])
${FENCE}
${FENCE}ui
$seats = 10
$plan = "Pro"
price = $plan == "Pro" ? 29 : 12
Card("Estimate", [
  Row([Choice($plan, ["Basic", "Pro"]), Slider($seats, 1, 50, label: "Seats")]),
  Metric("Total a month", "$" + fmt(price * $seats))
])
${FENCE}
${FENCE}ui
st = Query("git.status", {})
Card("Working tree", [st.status == "error" ? Callout(st.error, tone: "bad") : KeyValue(st.data)])
${FENCE}
${FENCE}ui
$q = ""
files = Query("files.glob", {pattern: "src/**/*.ts"}, [])
shown = files.data.filter((p) => p.includes($q))
Card("TypeScript files", [
  Input($q, label: "Filter"),
  files.status == "error" ? Callout(files.error, tone: "bad") : Table(["Path"], shown.map((p) => [p]))
])
${FENCE}`;
}

/**
 * The most any engine pays for on every turn (checkTool on): KEEL gets both tool
 * descriptions plus the reference as promptGuidelines; ACP engines get both
 * descriptions over the bridge plus the marker (lead line + reference). The
 * larger of the two.
 */
export function alwaysOnText(): string {
  const tools = [UI_CHECK_DESCRIPTION, UI_EXAMPLES_DESCRIPTION];
  const keel = [...tools, referenceText({ check: true })].join("\n");
  const acp = [...tools, MARKER_LEAD, referenceText()].join("\n");
  return keel.length >= acp.length ? keel : acp;
}
