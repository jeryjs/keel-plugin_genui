// Keel server entry: answers block requests (queries, mutations, file reads,
// Send) and Plugin-page requests over the plugin message channel; registers
// ui_check and ui_examples per the `instructions` setting (always: the
// ```ui reference once per engine, in ui_examples' promptGuidelines for KEEL and
// the genui marker for pi and the ACP engines; command: bare,
// /genui teaches a chat; off: none) and the /genui and /genui-gallery commands.
import { serveBridge, type BridgeHost } from "@genui/bridge/server";
import { settingsOf, type InstructionMode } from "@genui/bridge";
import { MARKER_LEAD, referenceText, UI_CHECK_DESCRIPTION, UI_EXAMPLES_DESCRIPTION } from "@genui/catalog";
import gallery, { apps } from "virtual:gallery";
import { checkSpec, examples, type ToolResult } from "./tools";
import { galleryData, type GalleryData } from "./page-data";
import { composePush } from "@genui/bridge";
import { autoRepair, replyTracker } from "./repair";
import { usageStats, type UsageStorage } from "./usage";

interface AgentTool {
  name: string;
  description: string;
  parameters: unknown;
  promptGuidelines?: string[];
  execute(callId: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
}

/** Keel's inline-marker contract (plugin-registries.js registerPluginMarker). */
export interface Marker {
  name: string;
  label?: string;
  guidance: string[];
  apply(token: unknown, ctx: unknown, state: unknown, lang?: string): Promise<{ applied: boolean; error?: string }>;
}

interface Command {
  name: string;
  description?: string;
  argumentHint?: string;
  run(args: string, ctx: { clientId?: string }): unknown;
}

export type Host = BridgeHost & {
  log(level: "info" | "error", ...args: unknown[]): void;
  onMessage(handler: (payload: unknown, from?: string) => void): () => void;
  sendTo(clientId: string, payload: unknown): void;
  broadcast(payload: unknown): void;
  registerAgentTool(tool: AgentTool): () => void;
  registerCommand?(cmd: Command): () => void;
  registerMarker?(marker: Marker): () => void;
  steer?(conversationId: string, text: string): Promise<{ ok: boolean; error?: string }>;
  notify?(level: "info" | "warning" | "error", text: string): void;
  onRunEvent?(handler: (ev: unknown) => void): () => void;
  storage?: UsageStorage;
};

const result = (r: ToolResult) => ({ content: [{ type: "text", text: r.text }], isError: r.isError });

/**
 * The agent tools for a mode: ui_examples always (its promptGuidelines carry the
 * reference when `always`), ui_check only when `check` (the checkTool setting). None for `off`.
 */
export function agentTools(host: Host, mode: InstructionMode, check = false): AgentTool[] {
  if (mode === "off") return [];
  const examplesTool: AgentTool = {
    name: "ui_examples",
    // Only KEEL reads promptGuidelines (the ACP bridge passes the description alone,
    // and those engines get the reference from the genui marker), so each engine sees it once.
    description: UI_EXAMPLES_DESCRIPTION,
    ...(mode === "always" ? { promptGuidelines: [referenceText({ check })] } : {}),
    parameters: { type: "object", properties: { names: { type: "array", items: { type: "string" }, description: "Component or group names" } }, required: ["names"] },
    execute: async (_id, params) => result(examples(Array.isArray(params.names) ? params.names.map(String) : [], gallery)),
  };
  if (!check) return [examplesTool];
  return [
    {
      name: "ui_check",
      description: UI_CHECK_DESCRIPTION,
      parameters: { type: "object", properties: { spec: { type: "string", description: "The ```ui block's body, or an ```app block's HTML" } }, required: ["spec"] },
      execute: async (_id, params) => result(await checkSpec(host, typeof params.spec === "string" ? params.spec : "")),
    },
    examplesTool,
  ];
}

/**
 * pi and the ACP engines (agy, opencode, claude, codex) get every enabled marker's
 * guidance in their system prompt (marker-service.js buildGuidance; core-settings-adapter.js
 * for pi, universal/turn-send.js for ACP); KEEL never does. So `always` teaches them
 * through this marker. It defines no marker syntax: apply never runs unless the model
 * writes [[genui:…]], and then does nothing.
 */
export function genuiMarker(): Marker {
  return {
    name: "genui",
    label: "Generative UI reference",
    guidance: [MARKER_LEAD, referenceText()],
    apply: async () => ({ applied: false }),
  };
}

/** Engines `always` reaches without /genui: KEEL (promptGuidelines), pi and the ACP engines (marker). */
export const TAUGHT_ENGINES: ReadonlySet<string> = new Set(["keel", "pi", "agy", "opencode", "claude", "codex", "dsh"]);

/** /genui's one line where the reference is already in the system prompt (every taught engine). */
export const NUDGE = "Use ```ui cards in this chat; see the Inline UI reference in your instructions.";

/** /genui's one-line nudge for an engine that already has the reference. */
export function nudgeText(prompt: string, _engine?: string): string {
  const line = NUDGE;
  const ask = prompt.trim();
  return ask === "" ? line : `${line}\n\n${ask}`;
}

/** Keel's host.prompt refuses text longer than this. */
export const PROMPT_LIMIT = 8000;

/**
 * The message /genui sends: the reference, then the user's prompt when given.
 * Fits Keel's prompt cap: the reference's worked examples are dropped first, then the Code work paragraph
 * (ui_examples, still registered in command mode, gives them on demand).
 */
export function teachText(prompt: string, check = false): string {
  const ask = prompt.trim();
  const tail = ask === "" ? "Reply briefly that you'll use ```ui blocks from now on." : ask;
  const build = (reference: string) => `For the rest of this conversation, use the inline UI language below.\n\n${reference}\n\n---\n${tail}`;
  const full = build(referenceText({ check }));
  if (full.length <= PROMPT_LIMIT) return full;
  const reference = referenceText({ check });
  const cut = reference.lastIndexOf("\nExamples:");
  const pointer = "\nFor worked examples call ui_examples([\"Card\", \"Data\"]).";
  let lean = build((cut > 0 ? reference.slice(0, cut) : reference) + pointer);
  // Still over (a long prompt): drop the Code work paragraph too; fence, syntax and components always stay.
  const work = reference.indexOf("\nCode work:");
  if (lean.length > PROMPT_LIMIT && work > 0 && work < cut) lean = build(reference.slice(0, work) + pointer);
  if (lean.length > PROMPT_LIMIT) throw new Error(`Prompt too long for /genui: send it as a normal message after running /genui alone (${lean.length - PROMPT_LIMIT} characters over Keel's limit)`);
  return lean;
}

export const GALLERY_NOTICE = "Generative UI gallery: click the grid button in the top bar (or Settings → Plugins → Generative UI → Plugin page). Deep links: #ui-gallery/<Component>, #ui-playground.";

/** Keeps the agent tools registered to match the instructions and checkTool settings. Returns teardown. */
export function syncTools(host: Host): { sync(): void; stop(): void } {
  let mode: string | null = null;
  let offs: Array<() => void> = [];
  const stop = () => {
    for (const off of offs) off();
    offs = [];
  };
  return {
    sync() {
      const { instructions, checkTool } = settingsOf(host);
      const next = `${instructions}:${checkTool}`;
      if (next === mode) return;
      stop();
      mode = next;
      offs = agentTools(host, instructions, checkTool).map((tool) => host.registerAgentTool(tool));
      if (instructions === "always" && host.registerMarker) offs.push(host.registerMarker(genuiMarker()));
    },
    stop() {
      stop();
      mode = null;
    },
  };
}

export function commands(host: Host): Command[] {
  return [
    {
      name: "genui",
      description: "Nudge this chat to use ```ui cards (the full reference where nothing else teaches it, or with --full), then send the prompt if given",
      argumentHint: "[--full] [prompt]",
      run: async (args, ctx) => {
        const conversation = host.getActiveConversation(ctx.clientId ? { clientId: ctx.clientId } : undefined) as { conversationId?: unknown; engine?: unknown } | null;
        const id = typeof conversation?.conversationId === "string" ? conversation.conversationId : null;
        if (id === null) throw new Error("Open a chat first, then run /genui");
        const { instructions, checkTool } = settingsOf(host);
        const full = /^--full(\s|$)/.test(args.trim());
        const ask = full ? args.trim().slice(6) : args;
        const engine = typeof conversation?.engine === "string" ? conversation.engine : "";
        // Keel 0.138 has no per-chat system-prompt API for plugins, so /genui is a chat message:
        // one line where `always` already delivers the reference, the whole reference elsewhere.
        const text = !full && instructions === "always" && TAUGHT_ENGINES.has(engine) ? nudgeText(ask, engine) : teachText(ask, checkTool);
        const sent = await host.prompt(id, { text });
        if (sent.ok) return "";
        // Keel 0.138's host.prompt only reaches pi conversations; on other engines the
        // tab that ran the command sends it through its own composer instead.
        if (!ctx.clientId) throw new Error(sent.error ?? "Couldn't send to this chat");
        host.sendTo(ctx.clientId, composePush(text));
        return "";
      },
    },
    {
      name: "genui-gallery",
      description: "Where to find the Generative UI gallery and playground",
      run: () => GALLERY_NOTICE,
    },
  ];
}

/**
 * One finished reply: auto-repair first (so its attempts are known), then usage
 * records the reply. Both read the same text from the shared replyTracker.
 */
export async function onRun(ev: unknown, repair: ReturnType<typeof autoRepair>, usage: ReturnType<typeof usageStats>, track: ReturnType<typeof replyTracker>, host: Host): Promise<void> {
  const text = track(ev);
  if (text === null) return;
  const event = ev as { conversationId?: unknown; clientId?: unknown };
  try {
    await repair.onRunEvent(ev, text);
    const repairReply = typeof event.conversationId === "string" && repair.answeredRepair(event.conversationId);
    const repaired = new Set(repair.attempts().filter((a) => a.conversationId === event.conversationId).map((a) => a.hash));
    await usage.record(event, text, { repaired, repairReply });
  } catch (error) {
    host.log("error", "genui run_end:", error);
  }
}

export default {
  activate(host: Host) {
    let data: GalleryData | null = null;
    const usage = usageStats(host);
    const stopBridge = serveBridge(host, {
      gallery: () => (data ??= galleryData(gallery, apps)),
      check: async (spec) => checkSpec(host, spec),
      usage: (req) => usage.usage(req),
    });
    const tools = syncTools(host);
    tools.sync();
    const offSettings = host.onSettingsChanged?.(() => tools.sync()) ?? (() => {});
    const repair = autoRepair(host);
    const track = replyTracker();
    const offRepair = host.onRunEvent?.((ev) => void onRun(ev, repair, usage, track, host)) ?? (() => {});
    const offCommands = commands(host).map((cmd) => host.registerCommand?.(cmd) ?? (() => {}));
    host.log("info", "genui active");
    return () => {
      offSettings();
      offRepair();
      for (const off of offCommands) off();
      tools.stop();
      stopBridge();
      host.log("info", "genui stopped");
    };
  },
};
