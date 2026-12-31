// Render-time fixes (spec 13 §2): deterministic rewrites of the parsed spec for
// mistakes models repeat (mined from phase 9/11/12 diagnostics and .scratch/e2e).
// Each reports an `auto-fixed:` warning; nothing here invents content. The browser
// loads this lazily (only for a finished block that fails); the server's strict
// compile (auto-repair, ui_check) always applies it.
import { ACTIONS, compile as compileWith, DATA_SOURCES, didYouMean, FUNCTIONS, type Catalog, type ComponentSpec, type Diagnostic, type DiagnosticList, type Expr, type NamedArg, type ParamSpec, type Pos, type Statement } from "@genui/lang";
import { COMPONENTS } from "./catalog";

type Kind = "text" | "number" | "boolean" | "list" | "object";
type Call = Extract<Expr, { type: "call" }>;
type Method = Extract<Expr, { type: "method" }>;

/** Names models use for catalog components. `bold`: the first arg becomes a bold title; `tone`/`chart`: a preset arg; `link`: a Button with OpenUrl. */
type Alias = { readonly to: string; readonly bold?: true; readonly tone?: string; readonly chart?: string; readonly link?: true };
export const COMPONENT_ALIASES: Readonly<Record<string, Alias>> = {
  Column: { to: "Stack" }, VStack: { to: "Stack" }, Section: { to: "Stack" },
  HStack: { to: "Row" }, Columns: { to: "Row" },
  Paragraph: { to: "Text" }, Label: { to: "Text" },
  Heading: { to: "Text", bold: true }, Title: { to: "Text", bold: true },
  H1: { to: "Text", bold: true }, H2: { to: "Text", bold: true }, H3: { to: "Text", bold: true },
  Alert: { to: "Callout" }, Notice: { to: "Callout" },
  Note: { to: "Callout", tone: "info" }, Info: { to: "Callout", tone: "info" }, Tip: { to: "Callout", tone: "info" },
  Warning: { to: "Callout", tone: "warn" }, Error: { to: "Callout", tone: "bad" }, Danger: { to: "Callout", tone: "bad" }, Success: { to: "Callout", tone: "good" },
  Img: { to: "Image" }, Picture: { to: "Image" },
  // Toggle becomes Checklist when given options.
  Checkbox: { to: "Toggle" }, Switch: { to: "Toggle" },
  Dropdown: { to: "Select" }, Picker: { to: "Select" },
  TextInput: { to: "Input" }, TextField: { to: "Input" }, Textbox: { to: "Input" },
  Textarea: { to: "TextArea" },
  Tag: { to: "Badge" }, Chip: { to: "Badge" }, Pill: { to: "Badge" },
  Stat: { to: "Metric" }, KPI: { to: "Metric" },
  ProgressBar: { to: "Progress" },
  Accordion: { to: "Details" }, Collapse: { to: "Details" }, Collapsible: { to: "Details" },
  Link: { to: "Button", link: true },
  BarChart: { to: "Chart", chart: "bar" }, LineChart: { to: "Chart", chart: "line" }, PieChart: { to: "Chart", chart: "pie" },
  AreaChart: { to: "Chart", chart: "area" }, ScatterChart: { to: "Chart", chart: "scatter" },
  Mermaid: { to: "Diagram" }, CodeBlock: { to: "Code" },
  Separator: { to: "Divider" }, Hr: { to: "Divider" }, HR: { to: "Divider" },
};
/** Param → named args read as it, when the component has that param, lacks the alias and the slot is free. */
export const ARG_ALIASES: Readonly<Record<string, readonly string[]>> = {
  action: ["onClick", "onPress", "onTap", "onSelect"],
  tone: ["color", "colour", "status", "severity", "intent"],
  label: ["title"],
  title: ["label", "heading"],
  text: ["content", "body", "message"],
  src: ["url", "href", "source", "image"],
};
export const TONE_SYNONYMS: Readonly<Record<string, string>> = {
  success: "good", ok: "good", positive: "good", green: "good",
  danger: "bad", error: "bad", negative: "bad", critical: "bad", red: "bad",
  warning: "warn", caution: "warn", yellow: "warn", orange: "warn",
  information: "info", blue: "info",
  default: "neutral", muted: "neutral", gray: "neutral", grey: "neutral",
};
/** Close matches per `Component.param` enum. */
export const ENUM_TABLES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "Chart.type": { bars: "bar", column: "bar", columns: "bar", doughnut: "pie", donut: "pie", lines: "line", areas: "area", scatterplot: "scatter", points: "scatter" },
  "Button.variant": { danger: "destructive", delete: "destructive", default: "secondary", outline: "secondary", ghost: "secondary", main: "primary" },
};
/** `Math.x()` with the same meaning as the built-in `x()`. */
const EXACT_MATH = new Set(["round", "floor", "ceil", "abs", "sqrt", "pow", "min", "max", "sin", "cos", "tan", "asin", "acos", "atan", "atan2"]);
const ALLOWED = new Set(["map", "filter", "find", "some", "every", "join", "slice", "includes", "indexOf", "split", "trim", "toUpperCase", "toLowerCase", "startsWith", "endsWith", "toFixed"]);
const IN_ORDER = "write the list in the order it should show";
const IN_PLACE = "lists can't change in place: write the whole list, or Set($list, [...]) in an action";
/** JS methods with no equivalent: a precise message instead of the generic one. */
export const NO_METHOD: Readonly<Record<string, string>> = {
  sort: `\`.sort()\` is not available: ${IN_ORDER}`,
  reverse: `\`.reverse()\` is not available: ${IN_ORDER}`,
  localeCompare: `\`.localeCompare()\` is not available (there is no sorting): ${IN_ORDER}`,
  push: IN_PLACE, splice: IN_PLACE, shift: IN_PLACE, unshift: IN_PLACE,
  reduce: "`.reduce()` is not available: use sum(list), min(list) or max(list)",
  forEach: "`.forEach()` is not available: use .map(x => ...)",
  toLocaleString: "`.toLocaleString()` is not available: use fmt(x, digits)",
  replace: "`.replace()` is not available: use text.split(a).join(b)",
  concat: "`.concat()` is not available: write one list",
};
const NO_GLOBAL: Readonly<Record<string, string>> = {
  JSON: "`JSON` is not available: write the data as a literal, or Load(path) a .json file",
  Date: "`Date` is not available: write dates as text",
  console: "`console` is not available",
};
const LABELLED_CHARTS = new Set(["bar", "line", "area", "pie", "radar", "funnel"]);
const NUMBER_OPS = new Set(["-", "*", "/", "%", "**", "<", "<=", ">", ">="]);
const LIST_METHODS = new Set(["map", "filter", "find", "some", "every", "join", "indexOf"]);

const SPECS: ReadonlyMap<string, ComponentSpec> = new Map([...Object.entries(COMPONENTS), ...Object.entries(ACTIONS)] as [string, ComponentSpec][]);
const lit = (value: string | number | boolean | null, pos: Pos): Expr => ({ type: "literal", value, pos });
const template = (part: Expr, before = "", after = ""): Expr => ({ type: "template", quasis: [before, after], parts: [part], pos: part.pos });
const intOf = (x: Expr | undefined): number | null => (x?.type === "literal" && typeof x.value === "number" && Number.isInteger(x.value) ? x.value : x?.type === "unary" && x.op === "-" && x.operand.type === "literal" && typeof x.operand.value === "number" && Number.isInteger(x.operand.value) ? -x.operand.value : null);
const strOf = (x: Expr | undefined): string | null => (x?.type === "literal" && typeof x.value === "string" ? x.value : null);
const isNum = (x: Expr) => (x.type === "literal" && (typeof x.value === "number" || x.value === null)) || (x.type === "unary" && x.op === "-" && x.operand.type === "literal");
const show = (x: Expr): string => (x.type === "literal" ? JSON.stringify(x.value) : x.type === "list" ? "[]" : x.type === "object" ? "{}" : "a value");

function defaultFor(kind: Kind, pos: Pos): Expr {
  if (kind === "number") return lit(0, pos);
  if (kind === "boolean") return lit(false, pos);
  if (kind === "list") return { type: "list", items: [], pos };
  if (kind === "object") return { type: "object", entries: [], pos };
  return lit("", pos);
}

function enumFix(component: string, param: ParamSpec, value: string): string | undefined {
  const values = param.values ?? [];
  const low = value.toLowerCase();
  const to = (param.name === "tone" ? TONE_SYNONYMS[low] : undefined) ?? ENUM_TABLES[`${component}.${param.name}`]?.[low] ?? values.find((v) => v.toLowerCase() === low);
  return to !== undefined && values.includes(to) ? to : undefined;
}

type ListExpr = Extract<Expr, { type: "list" }>;
type ObjExpr = Extract<Expr, { type: "object" }>;
const bold = (x: Expr): Expr => (strOf(x) !== null ? lit(`**${strOf(x)}**`, x.pos) : template(x, "**", "**"));
/** Capitalised callees that aren't components: never renamed to a close component name. */
const OTHER_CALLEES: ReadonlySet<string> = new Set([...Object.keys(FUNCTIONS), ...Object.keys(DATA_SOURCES)]);
const TAB_LABEL = ["label", "title", "name", "tab"];
const TAB_BODY = ["content", "children", "body", "panel", "view"];

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length]!;
}

/** The one catalog name within edit distance 2 (case-insensitive), else undefined. */
export function closestComponent(name: string): string | undefined {
  if (name.length === 0 || name[0] !== name[0]!.toUpperCase() || OTHER_CALLEES.has(name)) return undefined;
  const low = name.toLowerCase();
  const exact = [...SPECS.keys()].find((c) => c.toLowerCase() === low);
  if (exact !== undefined) return exact;
  const near = [...SPECS.keys()].filter((c) => {
    const d = distance(low, c.toLowerCase());
    return d <= 2 && d < name.length;
  });
  return near.length === 1 ? near[0] : undefined;
}

class Fixer {
  readonly hidden: Statement[] = [];
  readonly reads = new Map<string, { pos: Pos; kind: Kind }>();
  readonly bound = new Set<string>();
  private auto = 0;
  constructor(private readonly d: DiagnosticList, private readonly states: ReadonlySet<string>, private readonly named: ReadonlySet<string>) {}

  fix(pos: Pos, what: string): void {
    this.d.report(pos, "auto-fixed: " + what, "warning");
  }

  expr(e: Expr, ctx: Kind): Expr {
    switch (e.type) {
      case "literal":
      case "ident":
        return e;
      case "state":
        if (!this.reads.has(e.name)) this.reads.set(e.name, { pos: e.pos, kind: ctx });
        return e;
      case "template":
        return { ...e, parts: e.parts.map((p) => this.expr(p, "text")) };
      case "list":
        return { ...e, items: e.items.map((i) => this.expr(i, "text")) };
      case "object":
        return { ...e, entries: e.entries.map((en) => ({ ...en, value: this.expr(en.value, "text") })) };
      case "unary":
        return { ...e, operand: this.expr(e.operand, e.op === "!" ? "boolean" : "number") };
      case "binary": {
        const k: Kind = NUMBER_OPS.has(e.op) || (e.op === "+" && (isNum(e.left) || isNum(e.right))) ? "number" : e.op === "&&" || e.op === "||" || e.op === "??" ? ctx : "text";
        return { ...e, left: this.expr(e.left, k), right: this.expr(e.right, k) };
      }
      case "conditional":
        return { ...e, test: this.expr(e.test, "boolean"), then: this.expr(e.then, ctx), else: this.expr(e.else, ctx) };
      case "member":
        return { ...e, object: this.expr(e.object, e.name === "length" ? "list" : "object") };
      case "index":
        return { ...e, object: this.expr(e.object, "list"), index: this.expr(e.index, "number") };
      case "arrow":
        return { ...e, body: this.expr(e.body, ctx) };
      case "method":
        return this.method(e, ctx);
      case "call":
        return this.call(e, ctx);
    }
  }

  private method(e: Method, ctx: Kind): Expr {
    const { object: obj, args, pos } = e;
    if (obj.type === "ident" && !this.named.has(obj.name)) {
      const asCall = (obj.name === "Math" && EXACT_MATH.has(e.name)) || (obj.name === "Object" && ["keys", "values", "entries"].includes(e.name) && args.length === 1);
      if (asCall && e.named.length === 0) {
        this.fix(pos, `read \`${obj.name}.${e.name}()\` as \`${e.name}()\``);
        return this.expr({ type: "call", name: e.name, args, named: [], pos }, ctx);
      }
      const why = NO_GLOBAL[obj.name];
      if (why !== undefined) {
        this.d.report(pos, why);
        return lit(null, pos);
      }
    }
    const m = (name: string, margs: readonly Expr[], on: Expr = obj): Expr => ({ type: "method", object: on, name, args: margs, named: [], pos });
    let out: Expr | null = null;
    const [a, b] = args;
    if (e.named.length === 0) {
      if (e.name === "toString" && args.length === 0) out = template(obj);
      else if (e.name === "pop" && args.length === 0) out = { type: "index", object: m("slice", [lit(-1, pos)]), index: lit(0, pos), pos };
      else if (e.name === "charAt" && args.length === 1 && (intOf(a) ?? -1) >= 0) out = m("slice", [a!, lit(intOf(a)! + 1, pos)]);
      else if (e.name === "substring" && (intOf(a) ?? -1) >= 0 && (args.length === 1 || (args.length === 2 && (intOf(b) ?? -1) >= intOf(a)!))) out = m("slice", args);
      else if (e.name === "replaceAll" && args.length === 2 && strOf(a) && strOf(b) !== null) out = m("join", [b!], m("split", [a!]));
    }
    if (out !== null) {
      this.fix(pos, `read \`.${e.name}()\` as its equivalent`);
      return this.expr(out, ctx);
    }
    const why = NO_METHOD[e.name];
    if (why !== undefined && !ALLOWED.has(e.name)) {
      this.d.report(pos, why);
      return lit(null, pos);
    }
    const on: Kind = LIST_METHODS.has(e.name) ? "list" : e.name === "toFixed" ? "number" : "text";
    return { ...e, object: this.expr(obj, on), args: args.map((x) => this.expr(x, "text")), named: e.named.map((n) => ({ ...n, value: this.expr(n.value, "text") })) };
  }

  private call(e: Call, ctx: Kind): Expr {
    const own = this.named.has(e.name);
    if (!own && e.name === "String" && e.args.length === 1 && e.named.length === 0) {
      this.fix(e.pos, "read `String(x)` as `${x}`");
      return this.expr(template(e.args[0]!), ctx);
    }
    let name = e.name;
    const args = [...e.args];
    let named: NamedArg[] = [...e.named];
    const alias = !own && !SPECS.has(name) ? COMPONENT_ALIASES[name] : undefined;
    if (alias !== undefined) {
      const asList = alias.to === "Toggle" && (named.some((n) => n.name === "options") || args.slice(1).some((a) => a.type === "list"));
      const to = asList ? "Checklist" : alias.to;
      this.fix(e.pos, `read \`${name}\` as \`${to}\`${alias.bold ? " (bold)" : ""}${alias.tone ? ` with tone "${alias.tone}"` : ""}${alias.chart ? ` with type "${alias.chart}"` : ""}${alias.link ? " with OpenUrl" : ""}`);
      const was = name;
      name = to;
      const first = args[0];
      if (alias.bold && first !== undefined) args[0] = bold(first);
      if (alias.tone && args.length < 2 && !named.some((n) => n.name === "tone" || ARG_ALIASES.tone!.includes(n.name))) named.push({ name: "tone", value: lit(alias.tone, e.pos), pos: e.pos });
      if (alias.chart && !named.some((n) => n.name === "type")) args.unshift(lit(alias.chart, e.pos));
      if (alias.link) this.link(args, named, e.pos);
      const head = args[0];
      if ((to === "Stack" || to === "Row") && args.length === 2 && args[1]!.type === "list" && head !== undefined && (strOf(head) !== null || head.type === "template")) {
        const heading: Expr = { type: "call", name: "Text", args: [bold(head)], named: [], pos: head.pos };
        const list = args[1] as ListExpr;
        const items: Expr[] = to === "Stack" ? [heading, ...list.items] : [heading, { type: "call", name: "Row", args: [list], named: [], pos: e.pos }];
        this.fix(head.pos, `read the ${was} title as a bold Text above it`);
        return this.expr({ type: "call", name: "Stack", args: [{ type: "list", items, pos: list.pos }], named, pos: e.pos }, ctx);
      }
    } else if (!own && !SPECS.has(name)) {
      const near = closestComponent(name);
      if (near !== undefined) {
        this.fix(e.pos, `read \`${name}\` as \`${near}\` (the closest component name)`);
        name = near;
      }
    }
    const spec = own ? undefined : SPECS.get(name);
    if (spec === undefined) return { ...e, name, args: args.map((x) => this.expr(x, "text")), named: named.map((n) => ({ ...n, value: this.expr(n.value, "text") })) };
    const params = spec.params;
    const index = (p: string) => params.findIndex((x) => x.name === p);
    const filled = (p: string) => (index(p) >= 0 && index(p) < args.length) || named.some((n) => n.name === p);

    if (name === "Tabs") this.tabs(args);

    // Named-arg aliases (case is fixed by the validator).
    named = named.map((arg) => {
      if (params.some((p) => p.name.toLowerCase() === arg.name.toLowerCase())) return arg;
      for (const [to, from] of Object.entries(ARG_ALIASES)) {
        if (!from.includes(arg.name) || index(to) < 0 || filled(to)) continue;
        if (to === "tone") {
          const v = strOf(arg.value);
          if (v === null || enumFix(name, params[index(to)]!, v) === undefined && !params[index(to)]!.values?.includes(v)) continue;
        }
        this.fix(arg.pos, `read \`${arg.name}:\` as \`${to}:\``);
        return { ...arg, name: to };
      }
      return arg;
    });

    const get = (i: number): Expr | undefined => (i < args.length ? args[i] : named.find((n) => n.name === params[i]!.name)?.value);
    const set = (i: number, v: Expr) => {
      if (i < args.length) args[i] = v;
      else {
        const j = named.findIndex((n) => n.name === params[i]!.name);
        if (j >= 0) named[j] = { ...named[j]!, value: v };
        else named.push({ name: params[i]!.name, value: v, pos: e.pos });
      }
    };
    params.forEach((p, i) => {
      const v = get(i);
      if (p.kind === "enum" && v !== undefined) {
        const s = strOf(v);
        const to = s !== null && !(p.values ?? []).includes(s) ? enumFix(name, p, s) : undefined;
        if (to !== undefined) {
          this.fix(v.pos, `read ${name} ${p.name} ${JSON.stringify(s)} as ${JSON.stringify(to)}`);
          set(i, lit(to, v.pos));
        }
      } else if (p.kind === "actions" && v !== undefined) {
        const send = (x: Expr): Expr => {
          if (strOf(x) === null) return x;
          this.fix(x.pos, `read ${name} action ${JSON.stringify(strOf(x))} as Send(${JSON.stringify(strOf(x))})`);
          return { type: "call", name: "Send", args: [x], named: [], pos: x.pos };
        };
        set(i, v.type === "list" ? { ...v, items: v.items.map(send) } : send(v));
      } else if (p.kind === "binding" && (v === undefined ? !p.optional : v.type === "literal" || v.type === "list")) {
        this.bind(name, params, i, v, get, set, filled, e.pos);
      }
    });
    if (name === "Chart") this.chart(params, get, set);

    const ctxOf = (p: ParamSpec | undefined): Kind => (p?.kind === "number" ? "number" : p?.kind === "boolean" ? "boolean" : p?.kind === "list" || p?.kind === "series" ? "list" : "text");
    const slot = (v: Expr, p: ParamSpec | undefined): Expr => {
      if (p?.kind === "binding" && v.type === "state") {
        this.bound.add(v.name);
        return v;
      }
      return this.expr(v, ctxOf(p));
    };
    return { ...e, name, args: args.map((x, i) => slot(x, params[i])), named: named.map((n) => ({ ...n, value: slot(n.value, params[index(n.name)]) })) };
  }

  /** Link(label, url) → Button(label, OpenUrl(url)). */
  private link(args: Expr[], named: NamedArg[], pos: Pos): void {
    const take = (keys: readonly string[]): Expr | undefined => {
      const j = named.findIndex((n) => keys.includes(n.name));
      return j < 0 ? undefined : named.splice(j, 1)[0]!.value;
    };
    const label = args[0] ?? take(["label", "text", "title"]);
    let url = (args[1] !== undefined && args[1].type !== "call" ? args[1] : undefined) ?? take(["url", "href", "to", "src", "link"]);
    if (url === undefined && args.length === 1 && /^https?:\/\//.test(strOf(args[0]) ?? "")) url = args[0];
    if (url === undefined || label === undefined) return;
    args.splice(0, args.length, label, { type: "call", name: "OpenUrl", args: [url], named: [], pos });
  }

  /** Tabs given as [{label, content}] or {label: panel}; label and panel counts made to match. */
  private tabs(args: Expr[]): void {
    const panel = (v: Expr): Expr => (v.type === "list" ? { type: "call", name: "Stack", args: [v], named: [], pos: v.pos } : v);
    const first = args[0];
    if (args.length === 1 && first?.type === "list" && first.items.length > 0 && first.items.every((i) => i.type === "object")) {
      const pairs = first.items.map((i) => {
        const en = (i as ObjExpr).entries;
        const label = en.find((x) => TAB_LABEL.includes(x.key))?.value;
        const body = en.find((x) => TAB_BODY.includes(x.key))?.value;
        return label !== undefined && body !== undefined ? { label, body } : null;
      });
      if (pairs.every((p) => p !== null)) {
        const ok = pairs as { label: Expr; body: Expr }[];
        args.splice(0, 1, { type: "list", items: ok.map((p) => p.label), pos: first.pos }, { type: "list", items: ok.map((p) => panel(p.body)), pos: first.pos });
        this.fix(first.pos, "Tabs were [{label, content}]; read them as labels and panels");
      }
    } else if (args.length === 1 && first?.type === "object" && first.entries.length > 0) {
      args.splice(0, 1, { type: "list", items: first.entries.map((en) => lit(en.key, en.pos)), pos: first.pos }, { type: "list", items: first.entries.map((en) => panel(en.value)), pos: first.pos });
      this.fix(first.pos, "Tabs were {label: panel}; read them as labels and panels");
    }
    const labels = args[0];
    const panels = args[1];
    if (labels?.type === "list" && panels?.type === "list" && labels.items.length !== panels.items.length) {
      const n = labels.items.length;
      const m = panels.items.length;
      args[0] = { ...labels, items: n < m ? [...labels.items, ...Array.from({ length: m - n }, (_, k) => lit(`Tab ${n + k + 1}`, labels.pos))] : labels.items.slice(0, m) };
      this.fix(labels.pos, `Tabs had ${n} labels for ${m} panels; ${n < m ? "added labels for the extra panels" : "dropped the labels with no panel"}`);
    }
  }

  /** An input with no `$state`: a hidden state seeded with the literal, else the first option; a text literal that isn't an option becomes the label. */
  private bind(name: string, params: readonly ParamSpec[], i: number, literal: Expr | undefined, get: (i: number) => Expr | undefined, set: (i: number, v: Expr) => void, filled: (p: string) => boolean, pos: Pos): void {
    const p = params[i]!;
    const at = literal?.pos ?? pos;
    const optionsAt = params.findIndex((x) => x.name === "options");
    const options = optionsAt >= 0 ? get(optionsAt) : undefined;
    const optionValues = options?.type === "list" ? options.items.map((o) => (o.type === "object" ? o.entries.find((en) => en.key === "value")?.value : o)).filter((o): o is Expr => o?.type === "literal") : [];
    const fits = (x: Expr | undefined): x is Expr => {
      if (x === undefined) return false;
      if (p.holds === "list") return x.type === "list";
      if (x.type !== "literal" || x.value === null) return false;
      const t = typeof x.value;
      return p.holds === "text" ? t === "string" : p.holds === "number" ? t === "number" : p.holds === "boolean" ? t === "boolean" : t !== "object";
    };
    const isOption = fits(literal) && optionValues.some((o) => o.type === "literal" && literal.type === "literal" && o.value === literal.value);
    const asLabel = strOf(literal) !== null && !isOption && params.some((x) => x.name === "label") && !filled("label");
    let seed: Expr;
    if (fits(literal) && !asLabel && (optionValues.length === 0 || isOption)) seed = literal;
    else if (optionValues.length > 0 && p.holds !== "list") seed = optionValues[0]!;
    else if (p.holds === "number") {
      const min = params.findIndex((x) => x.name === "min");
      seed = min >= 0 && intOf(get(min)) !== null ? lit(intOf(get(min))!, at) : lit(0, at);
    } else seed = defaultFor(p.holds === "boolean" ? "boolean" : p.holds === "list" ? "list" : "text", at);
    let hiddenName = `_auto${++this.auto}`;
    while (this.states.has(hiddenName) || this.named.has(hiddenName)) hiddenName = `_auto${++this.auto}`;
    this.hidden.push({ kind: "state", name: hiddenName, value: { ...seed, pos: at } as Expr, pos: at });
    set(i, { type: "state", name: hiddenName, pos: at });
    if (asLabel) set(params.findIndex((x) => x.name === "label"), literal!);
    this.fix(at, `${name} ${p.name} had no $state; bound it to a hidden one starting at ${show(seed)}${asLabel ? `, with ${JSON.stringify(strOf(literal))} as its label` : ""}`);
  }

  /** Chart series given as [{name, data}] become {name: data}; lengths follow the labels. */
  private chart(params: readonly ParamSpec[], get: (i: number) => Expr | undefined, set: (i: number, v: Expr) => void): void {
    const si = params.findIndex((p) => p.name === "series");
    const li = params.findIndex((p) => p.name === "labels");
    let series = get(si);
    if (series === undefined) return;
    if (series.type === "list" && series.items.length > 0) {
      const named = series.items.map((item) => {
        if (item.type !== "object") return null;
        const keys = item.entries.map((en) => en.key);
        const label = strOf(item.entries.find((en) => en.key === "name")?.value);
        const data = item.entries.find((en) => en.key === "data" || en.key === "values")?.value;
        return label !== null && data?.type === "list" && keys.length === 2 ? { key: label, value: data, pos: item.pos } : null;
      });
      if (named.every((n) => n !== null)) {
        series = { type: "object", entries: named as { key: string; value: Expr; pos: Pos }[], pos: series.pos };
        this.fix(series.pos, "Chart series were [{name, data}]; read them as {name: [numbers]}");
        set(si, series);
      }
    }
    // Only where each label indexes one value (box, histogram, scatter, heatmap hold raw samples or pairs).
    const type = strOf(get(params.findIndex((p) => p.name === "type")));
    const labels = get(li);
    if (labels?.type !== "list" || labels.items.length === 0 || type === null || !LABELLED_CHARTS.has(type)) return;
    const want = labels.items.length;
    const fit = (list: Extract<Expr, { type: "list" }>, label: string): Expr => {
      if (!list.items.every(isNum) || list.items.length === want) return list;
      const n = list.items.length;
      this.fix(list.pos, `Chart series ${label} had ${n} values for ${want} labels; ${n < want ? "padded with empty values" : "dropped the extra values"}`);
      return { ...list, items: n < want ? [...list.items, ...Array.from({ length: want - n }, () => lit(null, list.pos))] : list.items.slice(0, want) };
    };
    if (series.type === "list") set(si, fit(series, "values"));
    else if (series.type === "object") set(si, { ...series, entries: series.entries.map((en) => (en.value.type === "list" ? { ...en, value: fit(en.value, JSON.stringify(en.key)) } : en)) });
  }
}

/** The rewrite hook for `compile`: fixes the parsed statements in place of a round-trip. */
export function fixStatements(statements: readonly Statement[], diagnostics: DiagnosticList): readonly Statement[] {
  const states = new Set(statements.flatMap((s) => (s.kind === "state" ? [s.name] : [])));
  const named = new Set(statements.flatMap((s) => (s.kind === "named" ? [s.name] : [])));
  const f = new Fixer(diagnostics, states, named);
  const body = statements.map((s): Statement => ({ ...s, value: f.expr(s.value, "text") }));
  const extra: Statement[] = [...f.hidden];
  for (const [name, read] of f.reads) {
    // A close match to a declared state is a typo the model should see, not a new state.
    if (states.has(name) || named.has(name) || f.bound.has(name) || didYouMean(name, states) !== "") continue;
    const value = defaultFor(read.kind, read.pos);
    extra.push({ kind: "state", name, value, pos: read.pos });
    f.fix(read.pos, `\`$${name}\` was never declared; declared it starting at ${show(value)}`);
  }
  return extra.length > 0 ? [...extra, ...body] : body;
}

const FENCE = /^\s*`{3,}\s*ui[^\n]*\n([\s\S]*?)\n\s*`{3,}\s*$/;

/** Raw newlines inside "…" / '…' strings, kept as \n escapes (phase 16: a long Table cell wrapped mid-string). */
export function joinBrokenStrings(source: string): string | null {
  let out = "";
  let quote: string | null = null;
  let changed = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (quote === null) {
      if (c === "/" && source[i + 1] === "/") {
        const end = source.indexOf("\n", i);
        const stop = end < 0 ? source.length : end;
        out += source.slice(i, stop);
        i = stop - 1;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") quote = c;
      out += c;
    } else if (c === "\\") {
      out += c + (source[i + 1] ?? "");
      i++;
    } else if (c === quote) {
      quote = null;
      out += c;
    } else if (c === "\n" && quote !== "`") {
      out += "\\n";
      changed = true;
    } else out += c;
  }
  return changed && quote === null ? out : null;
}

/** `${x}` written outside a template (as in Metric("n", ${$n})): read as a template. */
export function wrapBareTemplates(source: string): string | null {
  let out = "";
  let quote: string | null = null;
  let changed = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (quote !== null) {
      if (c === "\\") { out += c + (source[i + 1] ?? ""); i++; continue; }
      if (c === quote) quote = null;
      out += c;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { quote = c; out += c; continue; }
    if (c === "$" && source[i + 1] === "{") {
      let depth = 0;
      let j = i + 1;
      for (; j < source.length; j++) {
        if (source[j] === "{") depth++;
        else if (source[j] === "}" && --depth === 0) break;
        else if (source[j] === "\n") break;
      }
      if (source[j] === "}") {
        out += "`" + source.slice(i, j + 1) + "`";
        i = j;
        changed = true;
        continue;
      }
    }
    out += c;
  }
  return changed ? out : null;
}

const ARROW_BODY = /=>\s*\{\s*(?:const|let|var|return)\b/;
const ARROW_HINT = "arrow functions take one expression, not a { … } body with const/return: write (x) => expr, and name shared values on their own lines (name = expr)";

const note = (message: string): Diagnostic => ({ severity: "warning", line: 1, column: 1, message: "auto-fixed: " + message });

/** `compile` with the render-time fixes, including a ```ui fence nested inside the block. */
export function compileFixed(source: string, catalog: Catalog): ReturnType<typeof compileWith> {
  const nested = FENCE.exec(source);
  const notes: Diagnostic[] = nested ? [note("removed a ```ui fence nested inside the block")] : [];
  let code = nested ? nested[1]! : source;
  let out = compileWith(code, catalog, fixStatements);
  // Source-level repairs, only for a block that fails, and only kept when they make it compile.
  if (out.program === null) {
    const tries: [string | null, string][] = [
      [joinBrokenStrings(code), "joined a string that was broken across lines"],
      [wrapBareTemplates(code), "read `${x}` outside backticks as a template"],
    ];
    for (const [next, what] of tries) {
      if (next === null) continue;
      const again = compileWith(next, catalog, fixStatements);
      if (again.program !== null || again.diagnostics.filter((d) => d.severity === "error").length < out.diagnostics.filter((d) => d.severity === "error").length) {
        code = next;
        out = again;
        notes.push(note(what));
        if (out.program !== null) break;
      }
    }
  }
  if (out.program === null) {
    const m = ARROW_BODY.exec(code);
    if (m) {
      const line = code.slice(0, m.index).split("\n").length;
      const column = m.index - code.lastIndexOf("\n", m.index - 1);
      // The parser's own message ("expected `:` after the object key") hides the cause: say it first.
      return { program: null, diagnostics: [{ severity: "error", line, column, message: ARROW_HINT }, ...notes, ...out.diagnostics] };
    }
  }
  return notes.length === 0 ? out : { ...out, diagnostics: [...notes, ...out.diagnostics] };
}
