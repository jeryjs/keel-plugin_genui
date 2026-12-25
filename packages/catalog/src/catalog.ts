// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// Component signatures, split from upstream catalog.ts (the language-level part
// is @genui/lang spec.ts).
import { callSignature, type ComponentSpec } from "@genui/lang";
import { SUMMARIES } from "./summaries";

/** Instruction-prompt grouping; one line per group. */
export type ComponentGroup = "Layout" | "Content" | "Media" | "Data" | "Inputs" | "Widgets" | "Project" | "Dev" | "Manage" | "Evidence" | "3D";

export interface CatalogComponentSpec extends ComponentSpec {
  readonly group: ComponentGroup;
}

const TONES = ["neutral", "good", "warn", "bad", "info"] as const;

const tone = { name: "tone", kind: "enum", optional: true, values: TONES } as const;
const label = { name: "label", kind: "string", optional: true } as const;
const children = { name: "children", kind: "nodes" } as const;
/** Where a Table's, Chart's or Metric's numbers come from; a quiet caption under it. */
const source = { name: "source", kind: "string", optional: true, unlisted: true } as const;
// Ported from paseo-plugin-genui (Apache-2.0): per-item Comment / Edit controls whose text is queued into the draft reply.
const comments = { name: "comments", kind: "boolean", optional: true } as const;
const editable = { name: "editable", kind: "boolean", optional: true } as const;

export const COMPONENTS = {
  Card: {
    group: "Layout",
    params: [{ name: "title", kind: "string", nullable: true }, children],
  },
  Row: {
    group: "Layout",
    params: [children],
  },
  Stack: {
    group: "Layout",
    params: [children],
  },
  Grid: {
    group: "Layout",
    params: [children, { name: "columns", kind: "number", optional: true }],
  },
  Tabs: {
    group: "Layout",
    params: [{ name: "labels", kind: "list" }, children],
  },
  Details: {
    group: "Layout",
    params: [{ name: "title", kind: "string" }, children, { name: "open", kind: "boolean", optional: true }],
  },
  Divider: {
    group: "Layout",
    params: [],
  },
  Text: {
    group: "Content",
    params: [{ name: "text", kind: "text" }, tone],
  },
  Callout: {
    group: "Content",
    params: [{ name: "text", kind: "text" }, tone, { name: "title", kind: "string", optional: true }],
  },
  Metric: {
    group: "Content",
    params: [
      { name: "label", kind: "string" },
      { name: "value", kind: "string" },
      { name: "note", kind: "string", optional: true },
      tone,
      source,
    ],
  },
  Badge: {
    group: "Content",
    params: [{ name: "text", kind: "string" }, tone],
  },
  Icon: {
    group: "Content",
    params: [{ name: "name", kind: "string" }, tone],
  },
  KeyValue: {
    group: "Content",
    params: [{ name: "pairs", kind: "any" }],
  },
  Image: {
    group: "Content",
    params: [{ name: "src", kind: "string" }, { name: "alt", kind: "string", optional: true }],
  },
  File: {
    group: "Content",
    params: [
      { name: "path", kind: "string" },
      { name: "line", kind: "number", optional: true },
    ],
  },
  Table: {
    group: "Data",
    params: [
      { name: "columns", kind: "list" },
      { name: "rows", kind: "list" },
      source,
      comments,
    ],
  },
  Chart: {
    group: "Data",
    params: [
      { name: "type", kind: "enum", values: ["bar", "line", "area", "pie", "scatter", "radar", "funnel", "heatmap", "histogram", "box"] },
      { name: "labels", kind: "list" },
      { name: "series", kind: "series" },
      { name: "unit", kind: "string", optional: true },
      { name: "stacked", kind: "boolean", optional: true },
      source,
    ],
  },
  Sparkline: {
    group: "Data",
    params: [{ name: "values", kind: "list" }, tone],
  },
  Progress: {
    group: "Data",
    params: [
      { name: "value", kind: "number" },
      { name: "max", kind: "number", optional: true },
      label,
      tone,
    ],
  },
  Steps: {
    group: "Data",
    params: [{ name: "items", kind: "list" }, comments, editable],
  },
  Timeline: {
    group: "Data",
    params: [{ name: "items", kind: "list" }],
  },
  Tree: {
    group: "Data",
    params: [{ name: "items", kind: "list" }],
  },
  Code: {
    group: "Data",
    params: [
      { name: "code", kind: "string" },
      { name: "language", kind: "string", optional: true },
    ],
  },
  Snippet: {
    group: "Data",
    params: [
      { name: "path", kind: "string" },
      { name: "from", kind: "number", optional: true },
      { name: "to", kind: "number", optional: true },
    ],
  },
  Diff: {
    group: "Data",
    params: [{ name: "patch", kind: "string" }],
  },
  Diagram: {
    group: "Data",
    params: [
      { name: "mermaid", kind: "string" },
      { name: "details", kind: "any", optional: true },
    ],
  },
  Slider: {
    group: "Inputs",
    params: [
      { name: "value", kind: "binding", holds: "number" },
      { name: "min", kind: "number" },
      { name: "max", kind: "number" },
      { name: "step", kind: "number", optional: true },
      label,
    ],
  },
  Stepper: {
    group: "Inputs",
    params: [
      { name: "value", kind: "binding", holds: "number" },
      { name: "min", kind: "number", optional: true },
      { name: "max", kind: "number", optional: true },
      { name: "step", kind: "number", optional: true },
      label,
    ],
  },
  Toggle: {
    group: "Inputs",
    params: [
      { name: "value", kind: "binding", holds: "boolean" },
      { name: "label", kind: "string" },
    ],
  },
  Choice: {
    group: "Inputs",
    params: [{ name: "value", kind: "binding", holds: "scalar" }, { name: "options", kind: "list" }, label],
  },
  Radio: {
    group: "Inputs",
    params: [{ name: "value", kind: "binding", holds: "scalar" }, { name: "options", kind: "list" }, label],
  },
  Select: {
    group: "Inputs",
    params: [{ name: "value", kind: "binding", holds: "scalar" }, { name: "options", kind: "list" }, label],
  },
  Checklist: {
    group: "Inputs",
    params: [{ name: "value", kind: "binding", holds: "list" }, { name: "options", kind: "list" }, label],
  },
  ListEditor: {
    group: "Inputs",
    params: [
      { name: "value", kind: "binding", holds: "list" },
      label,
      { name: "placeholder", kind: "string", optional: true },
    ],
  },
  Input: {
    group: "Inputs",
    params: [
      { name: "value", kind: "binding", holds: "text" },
      label,
      { name: "placeholder", kind: "string", optional: true },
    ],
  },
  TextArea: {
    group: "Inputs",
    params: [
      { name: "value", kind: "binding", holds: "text" },
      label,
      { name: "placeholder", kind: "string", optional: true },
    ],
  },
  DateInput: {
    group: "Inputs",
    params: [{ name: "value", kind: "binding", holds: "text" }, label],
  },
  Rating: {
    group: "Inputs",
    params: [
      { name: "value", kind: "binding", holds: "number" },
      { name: "max", kind: "number", optional: true },
      label,
    ],
  },
  Button: {
    group: "Inputs",
    params: [
      { name: "label", kind: "string" },
      { name: "action", kind: "actions", optional: true },
      {
        name: "variant",
        kind: "enum",
        optional: true,
        values: ["primary", "secondary", "destructive"],
      },
      { name: "icon", kind: "string", optional: true },
    ],
  },
  Form: {
    group: "Inputs",
    params: [children, { name: "submit", kind: "string", optional: true, legacy: true }],
  },
  Timer: {
    group: "Widgets",
    params: [{ name: "seconds", kind: "number", optional: true }, label],
  },
  Quiz: {
    group: "Widgets",
    params: [{ name: "questions", kind: "list" }],
  },
  Flashcards: {
    group: "Widgets",
    params: [{ name: "cards", kind: "list" }],
  },
  // Added from ChatGPT's catalog (see README "Components").
  ImageSearch: {
    group: "Media",
    params: [
      { name: "query", kind: "string" },
      { name: "alt", kind: "string", optional: true },
      { name: "aspect", kind: "enum", optional: true, values: ["wide", "square", "tall"] },
    ],
  },
  Gallery: {
    group: "Media",
    params: [
      { name: "images", kind: "list" },
      { name: "columns", kind: "number", optional: true },
    ],
  },
  Map: {
    group: "Media",
    params: [
      { name: "places", kind: "list" },
      { name: "route", kind: "boolean", optional: true },
      { name: "tour", kind: "boolean", optional: true },
    ],
  },
  Hotspots: {
    group: "Media",
    params: [
      { name: "image", kind: "string" },
      { name: "points", kind: "list" },
    ],
  },
  Entity: {
    group: "Content",
    params: [
      { name: "name", kind: "string" },
      { name: "kind", kind: "enum", optional: true, values: ["product", "place", "person", "org", "link", "other"] },
      { name: "image", kind: "string", optional: true },
      { name: "facts", kind: "any", optional: true },
      { name: "url", kind: "string", optional: true },
      { name: "note", kind: "text", optional: true },
    ],
  },
  Sources: {
    group: "Content",
    params: [{ name: "links", kind: "list" }],
  },
  List: {
    group: "Content",
    params: [{ name: "items", kind: "list" }, comments, editable],
  },
  Calendar: {
    group: "Data",
    params: [
      { name: "events", kind: "list" },
      { name: "month", kind: "string", optional: true },
    ],
  },
  Gauge: {
    group: "Data",
    params: [
      { name: "value", kind: "number" },
      { name: "min", kind: "number", optional: true },
      { name: "max", kind: "number", optional: true },
      label,
      tone,
    ],
  },
  CalendarHeatmap: {
    group: "Data",
    params: [{ name: "days", kind: "any" }, label, tone],
  },
  SegmentedBar: {
    group: "Data",
    params: [
      { name: "parts", kind: "list" },
      { name: "unit", kind: "string", optional: true },
    ],
  },
  Carousel: {
    group: "Layout",
    params: [children],
  },
  OptionCards: {
    group: "Inputs",
    params: [{ name: "value", kind: "binding" }, { name: "options", kind: "list" }, label, comments],
  },
  Swatches: {
    group: "Inputs",
    params: [
      { name: "colors", kind: "list" },
      { name: "value", kind: "binding", holds: "text", optional: true },
      label,
    ],
  },
  EditableTable: {
    group: "Inputs",
    params: [{ name: "value", kind: "binding", holds: "list" }, { name: "columns", kind: "list" }, label],
  },
  Other: {
    group: "Inputs",
    params: [
      { name: "label", kind: "string", optional: true },
      { name: "placeholder", kind: "string", optional: true },
    ],
  },
  FollowUps: {
    group: "Inputs",
    params: [{ name: "prompts", kind: "list" }],
  },
  Walkthrough: {
    group: "Widgets",
    params: [{ name: "steps", kind: "list" }],
  },
  // Project: the first four read BB's own state for the reply's thread, so the
  // model writes no data at all; Tests and Json take Load() of a report.
  Changes: {
    group: "Project",
    params: [
      { name: "target", kind: "string", optional: true },
      { name: "paths", kind: "list", optional: true },
    ],
  },
  Commits: {
    group: "Project",
    params: [{ name: "limit", kind: "number", optional: true }],
  },
  PullRequest: {
    group: "Project",
    params: [],
  },
  Threads: {
    group: "Project",
    params: [{ name: "ids", kind: "list", optional: true }],
  },
  Tests: {
    group: "Project",
    params: [{ name: "results", kind: "any" }, { name: "title", kind: "string", optional: true }],
  },
  Json: {
    group: "Project",
    params: [{ name: "value", kind: "any" }, label],
  },
  // Dev: what tools print, read from the file the agent saved (Load), never
  // retyped: logs, errors, findings, CI runs, coverage, dependencies, timings.
  Logs: {
    group: "Dev",
    params: [
      { name: "output", kind: "any" },
      { name: "command", kind: "string", optional: true },
      { name: "exit", kind: "number", optional: true },
    ],
  },
  StackTrace: {
    group: "Dev",
    params: [{ name: "trace", kind: "any" }, { name: "title", kind: "string", optional: true }],
  },
  Findings: {
    group: "Dev",
    params: [{ name: "items", kind: "any" }, { name: "title", kind: "string", optional: true }, comments, editable],
  },
  Coverage: {
    group: "Dev",
    params: [{ name: "report", kind: "any" }],
  },
  Dependencies: {
    group: "Dev",
    params: [{ name: "report", kind: "any" }],
  },
  Pipeline: {
    group: "Dev",
    params: [{ name: "run", kind: "any" }],
  },
  Benchmark: {
    group: "Dev",
    params: [{ name: "results", kind: "any" }, { name: "unit", kind: "string", optional: true }],
  },
  Waterfall: {
    group: "Dev",
    params: [{ name: "spans", kind: "any" }, { name: "unit", kind: "string", optional: true }],
  },
  Treemap: {
    group: "Dev",
    params: [{ name: "items", kind: "any" }, { name: "unit", kind: "string", optional: true }],
  },
  // Manage: planning and tracking, plus BB's own environments.
  Board: {
    group: "Manage",
    params: [{ name: "items", kind: "any" }, { name: "columns", kind: "list", optional: true }],
  },
  Roadmap: {
    group: "Manage",
    params: [{ name: "items", kind: "list" }],
  },
  Status: {
    group: "Manage",
    params: [{ name: "items", kind: "list" }],
  },
  Plan: {
    group: "Manage",
    params: [{ name: "steps", kind: "list" }, { name: "submit", kind: "string", optional: true, legacy: true }, comments, editable],
  },
  Decision: {
    group: "Manage",
    params: [
      { name: "options", kind: "list" },
      { name: "criteria", kind: "list", inferred: true },
      comments,
    ],
  },
  Estimate: {
    group: "Manage",
    params: [{ name: "tasks", kind: "list" }, { name: "unit", kind: "string", optional: true }],
  },
  Environments: {
    group: "Manage",
    params: [],
  },
  // Evidence: what is actually proven, running, or heard, as opposed to what
  // an agent says. Grounded in the user's own BB history (acceptance claims
  // without proof, visual parity disputes, wrong installed builds, speech).
  Acceptance: {
    group: "Evidence",
    params: [{ name: "criteria", kind: "any" }, { name: "columns", kind: "list", optional: true }],
  },
  Compare: {
    group: "Evidence",
    params: [{ name: "images", kind: "list" }],
  },
  Transcript: {
    group: "Evidence",
    params: [{ name: "tracks", kind: "any" }, { name: "audio", kind: "string", optional: true }],
  },
  Provenance: {
    group: "Evidence",
    params: [{ name: "stages", kind: "list" }, { name: "expected", kind: "any", optional: true }],
  },
  // 3D: Zeron's ui.scene and ui.shader. The full object and uniform reference
  // is in the gallery examples' notes (ui_examples), not the instructions.
  Scene: {
    group: "3D",
    params: [
      { name: "objects", kind: "function" },
      { name: "height", kind: "number", optional: true },
      { name: "camera", kind: "any", optional: true },
      { name: "orbit", kind: "boolean", optional: true },
      { name: "spin", kind: "number", optional: true },
      { name: "animate", kind: "boolean", optional: true },
    ],
  },
  Shader: {
    group: "3D",
    params: [
      { name: "code", kind: "string" },
      { name: "height", kind: "number", optional: true },
      { name: "buffers", kind: "list", optional: true },
      { name: "inputs", kind: "any", optional: true },
      { name: "textures", kind: "list", optional: true },
      { name: "blend", kind: "enum", optional: true, values: ["light", "alpha", "opaque"] },
      { name: "bloom", kind: "number", optional: true },
      { name: "orbit", kind: "boolean", optional: true },
      { name: "spin", kind: "number", optional: true },
      { name: "camera", kind: "any", optional: true },
      { name: "animate", kind: "boolean", optional: true },
    ],
  },
} as const satisfies Record<string, CatalogComponentSpec>;

export type ComponentName = keyof typeof COMPONENTS;

/** `Sig: summary`, as the reference lists a component. Summaries live in summaries.ts so the browser bundle, which never builds prompts, tree-shakes them away. */
export function componentSignature(name: ComponentName): string {
  const sig = callSignature(name, COMPONENTS[name] as ComponentSpec);
  const summary: string | undefined = SUMMARIES[name];
  return summary === undefined ? sig : `${sig}: ${summary}`;
}

