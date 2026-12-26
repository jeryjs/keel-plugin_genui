// Auto-repair (spec 10). Pattern ported from anh-chu/paseo-plugin-genui (Apache-2.0), modified:
// once a reply has finished, its ```ui blocks that still fail after the eager
// render-time fixes are sent back to the model ONCE, with the exact diagnostics.
// Triggered by Keel's run_end run event: it fires only when the reply is done
// (never while streaming) and carries the reply's final text, which excludes
// reasoning; only that reply is read, never older ones.
import { compile } from "@genui/catalog/strict";
import { evaluate, formatDiagnostics, initialState, type Diagnostic } from "@genui/lang";
import { composePush, settingsOf } from "@genui/bridge";

export const REPAIR_MARKER = "[genui auto-repair]";
/**
 * Delivery order (spec 13 §1c): (a) a hidden route — none exists in Keel 0.138 (every
 * plugin route is a visible user turn, see the spec's findings), so it is skipped;
 * (b) host.prompt (pi); (c) the reply's tab composes and submits it (KEEL, bridged engines).
 */
export const DELIVERY_ORDER = ["prompt", "compose"] as const;
/** Keel's host.prompt refuses text longer than this (same cap as /genui). */
const PROMPT_LIMIT = 8000;
/** Most repair attempts remembered; the oldest are forgotten first. */
export const MAX_ATTEMPTS = 500;

export interface RepairHost {
  getSettings?(): Record<string, unknown>;
  prompt(conversationId: string, req: { text: string }): Promise<{ ok: boolean; error?: string }>;
  sendTo(clientId: string, payload: unknown): void;
  log(level: "info" | "error", ...args: unknown[]): void;
  getActiveConversation?(options?: { clientId?: string }): unknown;
}

const messageText = (content: unknown): string =>
  typeof content === "string" ? content : Array.isArray(content) ? content.map((p) => (typeof (p as { text?: unknown })?.text === "string" ? (p as { text: string }).text : "")).join("") : "";

/** The conversation's latest user message, from Keel's snapshot; null when the snapshot can't tell. */
export function lastUserText(host: RepairHost, conversationId: string, clientId: unknown): string | null {
  try {
    const snap = host.getActiveConversation?.(typeof clientId === "string" ? { clientId } : undefined) as { conversationId?: unknown; messages?: unknown } | null;
    if (!snap || snap.conversationId !== conversationId || !Array.isArray(snap.messages)) return null;
    for (let i = snap.messages.length - 1; i >= 0; i--) {
      const m = snap.messages[i] as { role?: unknown; content?: unknown } | null;
      if (m?.role === "user") return messageText(m.content);
    }
    return null;
  } catch {
    return null;
  }
}

/** One block the model was asked to fix. */
export interface RepairAttempt {
  readonly conversationId: string;
  readonly block: number;
  readonly hash: string;
  readonly diagnostics: string;
  readonly via: "prompt" | "compose" | "failed";
}

/** The reply's closed fences, in order, with their info-string language ("" when none). */
export function closedFences(text: string): { lang: string; body: string }[] {
  const out: { lang: string; body: string }[] = [];
  let open: { fence: string; lang: string; body: string[] } | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (open === null) {
      const m = /^\s*(`{3,})\s*([\w-]*)/.exec(line);
      if (m) open = { fence: m[1]!, lang: m[2] ?? "", body: [] };
    } else if (/^\s*`{3,}\s*$/.test(line) && line.trim().length >= open.fence.length) {
      out.push({ lang: open.lang, body: open.body.join("\n") });
      open = null;
    } else open.body.push(line);
  }
  return out;
}

/** Bodies of the reply's closed ```ui fences, in order; other fences are skipped whole. */
export function closedUiFences(text: string): string[] {
  return closedFences(text).filter((f) => f.lang === "ui").map((f) => f.body);
}

/** Everything a block reports on compile, $state initializers and first render (errors and auto-fixed warnings). */
export function blockDiagnostics(body: string): Diagnostic[] {
  const { program, diagnostics } = compile(body);
  if (program === null) return diagnostics;
  const start: Diagnostic[] = [];
  const state = initialState(program, undefined, start);
  return [...diagnostics, ...start, ...evaluate(program, state).diagnostics];
}

/** Errors a block still shows after the eager fixes (compile, $state initializers, first render). */
export function blockErrors(body: string): Diagnostic[] {
  return blockDiagnostics(body).filter((d) => d.severity === "error");
}

/** The follow-up asking for corrected blocks. */
export function repairText(failures: readonly { block: number; diagnostics: string }[]): string {
  const head = `${REPAIR_MARKER} These \`\`\`ui blocks still fail after auto-fixes:`;
  const tail = "Resend only the corrected ```ui blocks, in order. No explanation.";
  const room = PROMPT_LIMIT - head.length - tail.length - 16;
  const body = failures.map((f) => `Block ${f.block}:\n${f.diagnostics}`).join("\n\n");
  return [head, body.length > room ? body.slice(0, room - 1) + "…" : body, tail].join("\n\n");
}

export function hash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) h = Math.imul(h ^ input.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/**
 * The text of each finished reply. Keel 0.138's KEEL engine emits run_end before it
 * stores the final message, so run_end.text is the previous reply there; the run's own
 * message_delta events are the reliable source. Reset when a tool starts, so it holds
 * the last message's text, as run_end.text does elsewhere. Shared by repair and usage.
 */
export function replyTracker() {
  const streamed = new Map<string, string>();
  /** Feeds one run event; on run_end returns that reply's final text, else null. */
  return function onEvent(event: unknown): string | null {
    const ev = (event ?? {}) as RunEnd;
    if (typeof ev.conversationId !== "string") return null;
    if (ev.type === "run_start" || ev.type === "tool_start") {
      streamed.delete(ev.conversationId);
      return null;
    }
    if (ev.type === "message_delta") {
      if (typeof ev.delta === "string") streamed.set(ev.conversationId, (streamed.get(ev.conversationId) ?? "") + ev.delta);
      return null;
    }
    if (ev.type !== "run_end") return null;
    const live = streamed.get(ev.conversationId);
    streamed.delete(ev.conversationId);
    return live !== undefined && live.trim() !== "" ? live : typeof ev.text === "string" ? ev.text : "";
  };
}

export interface RunEnd { type?: unknown; conversationId?: unknown; clientId?: unknown; text?: unknown; delta?: unknown; isError?: unknown; stopReason?: unknown }

/** The run-event handler plus its attempt ledger. */
export function autoRepair(host: RepairHost) {
  const asked = new Map<string, RepairAttempt>();
  /** Conversations whose next reply answers a repair request: that reply is never repaired. */
  const answering = new Set<string>();
  /** Per conversation: whether its last finished reply answered a repair request (read once). */
  const replied = new Map<string, boolean>();
  const track = replyTracker();
  const remember = (key: string, attempt: RepairAttempt) => {
    asked.set(key, attempt);
    while (asked.size > MAX_ATTEMPTS) asked.delete(asked.keys().next().value!);
  };

  /** Handles one run event; resolves to the request text it sent, or null. */
  async function onRunEvent(event: unknown, finished?: string | null): Promise<string | null> {
    const ev = (event ?? {}) as RunEnd;
    const replyText = finished !== undefined ? finished : track(event);
    if (replyText === null || ev.type !== "run_end" || typeof ev.conversationId !== "string") return null;
    const conversationId = ev.conversationId;
    // host.prompt can report ok without the request reaching the session (seen on pi), so a
    // pending flag only marks this reply when its turn really is the [genui] request; the
    // snapshot not telling keeps the old behaviour. Either way the flag is cleared here.
    const pending = answering.delete(conversationId);
    const user = pending ? lastUserText(host, conversationId, ev.clientId) : null;
    const repairReply = pending && (user === null || user.trimStart().startsWith(REPAIR_MARKER));
    replied.set(conversationId, repairReply);
    while (replied.size > MAX_ATTEMPTS) replied.delete(replied.keys().next().value!);
    if (repairReply) return null;
    if (pending) host.log("info", "genui auto-repair: the repair request never reached the chat; this reply is handled as a normal one");
    const settings = settingsOf(host);
    if (!settings.autoRepair || settings.instructions === "off") return null;
    if (ev.isError === true || ev.stopReason === "aborted" || ev.stopReason === "error") return null;
    const failures: { block: number; diagnostics: string; key: string; hash: string }[] = [];
    closedUiFences(replyText).forEach((body, index) => {
      const h = hash(body);
      const key = `${conversationId}:${h}`;
      if (asked.has(key)) return;
      const errors = blockErrors(body);
      if (errors.length > 0) failures.push({ block: index + 1, diagnostics: formatDiagnostics(errors), key, hash: h });
    });
    if (failures.length === 0) return null;
    const text = repairText(failures);
    let via: RepairAttempt["via"] = "prompt";
    let refused: string | undefined;
    try {
      const sent = await host.prompt(conversationId, { text });
      if (!sent.ok) {
        refused = sent.error ?? "refused";
        // Keel 0.138's host.prompt only reaches pi conversations; elsewhere the tab sends it (as /genui does).
        if (typeof ev.clientId !== "string") throw new Error(sent.error ?? "host.prompt refused");
        host.sendTo(ev.clientId, composePush(text));
        via = "compose";
      }
      answering.add(conversationId);
    } catch (error) {
      via = "failed";
      host.log("error", "genui auto-repair:", error);
    }
    if (via !== "failed") host.log("info", `genui auto-repair: asked for ${failures.length} block(s) via ${via}${refused ? ` (host.prompt: ${refused})` : ""}`);
    for (const f of failures) remember(f.key, { conversationId, block: f.block, hash: f.hash, diagnostics: f.diagnostics, via });
    return via === "failed" ? null : text;
  }

  return {
    onRunEvent,
    attempts: (): RepairAttempt[] => [...asked.values()],
    /** True while the conversation's next reply answers a repair request. */
    answering: (conversationId: string): boolean => answering.has(conversationId),
    /** Whether the conversation's last finished reply answered a repair request; cleared once read. */
    answeredRepair(conversationId: string): boolean {
      const r = replied.get(conversationId) ?? false;
      replied.delete(conversationId);
      return r;
    },
  };
}
