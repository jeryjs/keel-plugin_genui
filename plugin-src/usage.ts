// Usage telemetry (spec 11): one metrics-only entry per finished reply, kept in
// Keel's plugin storage (last MAX_ENTRIES). The reply text comes from repair.ts's
// replyTracker (run_end.text is stale on KEEL). No reply text is stored, except a
// 120-char preview on replies flagged as "probably should have had a card".
import { COMPONENTS } from "@genui/catalog";
import { settingsOf } from "@genui/bridge";
import { blockDiagnostics, closedFences, hash } from "./repair";

export const STORAGE_KEY = "usage";
export const MAX_ENTRIES = 2000;
export const PREVIEW_CHARS = 120;
const DAY = 86_400_000;

export interface BlockStat {
  /** Compiles and first-renders with no errors (after the eager fixes). */
  readonly clean: boolean;
  /** auto-fixed: warnings. */
  readonly fixes: number;
  /** Auto-repair asked the model to resend this block. */
  readonly repair: boolean;
}

export interface UsageEntry {
  readonly t: number;
  readonly conv: string;
  readonly engine: string;
  readonly chars: number;
  readonly ui: number;
  readonly app: number;
  readonly components: Readonly<Record<string, number>>;
  readonly blocks: readonly BlockStat[];
  /** Why the reply probably should have had a card; absent when not flagged. */
  readonly flag?: string;
  /** This reply answered an auto-repair request (not the user's prompt). */
  readonly repairReply?: true;
  readonly preview?: string;
}

export interface UsageStorage {
  get(key: string, fallback?: unknown): unknown;
  set(key: string, value: unknown): unknown;
}

export interface UsageHost {
  getSettings?(): Record<string, unknown>;
  storage?: UsageStorage;
  getActiveConversation?(options?: { clientId?: string }): unknown;
  log(level: "info" | "error", ...args: unknown[]): void;
}

/**
 * Why a reply with no block probably wanted one, or null: a markdown table, a numbered
 * list of 4+ items, 3+ fences of tool output, or more than 1,500 chars.
 */
export function cardFlag(text: string): string | null {
  const fences = closedFences(text);
  if (fences.some((f) => f.lang === "ui" || f.lang === "app")) return null;
  // Prose only: fenced bodies are not tables or lists.
  const prose = stripFences(text);
  if (/^\s*\|.*\|\s*$\n^\s*\|?\s*:?-{3,}/m.test(prose)) return "table";
  let run = 0;
  let best = 0;
  for (const line of prose.split(/\r?\n/)) {
    if (/^\s*\d+[.)]\s+\S/.test(line)) best = Math.max(best, ++run);
    else if (line.trim() !== "" && !/^\s{2,}\S/.test(line)) run = 0;
  }
  if (best >= 4) return "numbered list";
  if (fences.length >= 3) return "tool output";
  if (text.length > 1500) return "long";
  return null;
}

function stripFences(text: string): string {
  const out: string[] = [];
  let open: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(`{3,})/.exec(line);
    if (open === null && m) open = m[1]!;
    else if (open !== null && /^\s*`{3,}\s*$/.test(line) && line.trim().length >= open.length) open = null;
    else if (open === null) out.push(line);
  }
  return out.join("\n");
}

const NAMES = new Set(Object.keys(COMPONENTS));

/** Component calls in a block's source (works for blocks that don't compile too). */
export function componentCounts(body: string, into: Record<string, number> = {}): Record<string, number> {
  const code = body.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
  for (const m of code.matchAll(/(?<![\w.$])([A-Z]\w*)\s*\(/g)) if (NAMES.has(m[1]!)) into[m[1]!] = (into[m[1]!] ?? 0) + 1;
  return into;
}

/** The metrics for one finished reply. `repaired`: hashes of ui block bodies auto-repair asked about. */
export function measure(text: string, meta: { t: number; conversationId: string; engine: string; repaired?: ReadonlySet<string>; repairReply?: boolean }): UsageEntry {
  const fences = closedFences(text);
  const ui = fences.filter((f) => f.lang === "ui");
  const components: Record<string, number> = {};
  const blocks = ui.map(({ body }) => {
    componentCounts(body, components);
    const diags = blockDiagnostics(body);
    return {
      clean: !diags.some((d) => d.severity === "error"),
      fixes: diags.filter((d) => d.severity === "warning" && d.message.startsWith("auto-fixed:")).length,
      repair: meta.repaired?.has(hash(body)) ?? false,
    };
  });
  const flag = cardFlag(text);
  return {
    t: meta.t,
    conv: hash("conv:" + meta.conversationId),
    engine: meta.engine,
    chars: text.length,
    ui: ui.length,
    app: fences.filter((f) => f.lang === "app").length,
    components,
    blocks,
    ...(meta.repairReply ? { repairReply: true as const } : {}),
    ...(flag ? { flag, preview: text.replace(/\s+/g, " ").trim().slice(0, PREVIEW_CHARS) } : {}),
  };
}

export function readEntries(storage: UsageStorage | undefined): UsageEntry[] {
  try {
    const v = storage?.get(STORAGE_KEY, []);
    return Array.isArray(v) ? (v as UsageEntry[]) : [];
  } catch {
    return [];
  }
}

export interface UsageSummary {
  readonly enabled: boolean;
  readonly replies: number;
  readonly withCard: number;
  readonly week: { readonly replies: number; readonly withCard: number };
  readonly blocks: number;
  readonly clean: number;
  readonly fixes: number;
  readonly repairs: number;
  readonly topComponents: readonly (readonly [string, number])[];
  readonly engines: Readonly<Record<string, number>>;
  readonly flagged: readonly { readonly t: number; readonly engine: string; readonly flag: string; readonly chars: number; readonly preview: string }[];
  readonly since: number | null;
}

export const hasCard = (e: UsageEntry) => e.ui + e.app > 0;

/** What the Usage tab shows. */
export function summarize(entries: readonly UsageEntry[], now: number, enabled = true): UsageSummary {
  const week = entries.filter((e) => e.t >= now - 7 * DAY);
  const comps: Record<string, number> = {};
  const engines: Record<string, number> = {};
  let blocks = 0, clean = 0, fixes = 0, repairs = 0;
  for (const e of entries) {
    engines[e.engine] = (engines[e.engine] ?? 0) + 1;
    for (const [k, v] of Object.entries(e.components)) comps[k] = (comps[k] ?? 0) + v;
    for (const b of e.blocks) {
      blocks++;
      if (b.clean) clean++;
      fixes += b.fixes;
      if (b.repair) repairs++;
    }
  }
  return {
    enabled,
    replies: entries.length,
    withCard: entries.filter(hasCard).length,
    week: { replies: week.length, withCard: week.filter(hasCard).length },
    blocks, clean, fixes, repairs,
    topComponents: Object.entries(comps).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12),
    engines,
    flagged: entries.filter((e) => e.flag).slice(-50).reverse().map((e) => ({ t: e.t, engine: e.engine, flag: e.flag!, chars: e.chars, preview: e.preview ?? "" })),
    since: entries[0]?.t ?? null,
  };
}

function engineOf(host: UsageHost, clientId: unknown): string {
  try {
    const conv = host.getActiveConversation?.(typeof clientId === "string" ? { clientId } : undefined) as { engine?: unknown } | null;
    return typeof conv?.engine === "string" && conv.engine !== "" ? conv.engine : "unknown";
  } catch {
    return "unknown";
  }
}

/** The recorder: `record` stores one reply (when usageStats is on); `usage` serves op "usage". */
export function usageStats(host: UsageHost, now: () => number = Date.now) {
  /** Read-modify-writes run one at a time, so concurrent replies never drop each other. */
  let queue: Promise<unknown> = Promise.resolve();
  const update = (change: (entries: UsageEntry[]) => UsageEntry[]): Promise<void> => {
    const run = queue.then(async () => {
      await host.storage?.set(STORAGE_KEY, change(readEntries(host.storage)));
    });
    queue = run.catch((e: unknown) => host.log("error", "genui usage:", e));
    return queue as Promise<void>;
  };

  async function record(event: { conversationId?: unknown; clientId?: unknown }, text: string, opts: { repaired?: ReadonlySet<string>; repairReply?: boolean } = {}): Promise<UsageEntry | null> {
    if (!settingsOf(host).usageStats || !host.storage || typeof event.conversationId !== "string") return null;
    if (text.trim() === "") return null;
    const entry = measure(text, { t: now(), conversationId: event.conversationId, engine: engineOf(host, event.clientId), ...opts });
    await update((entries) => {
      const next = [...entries, entry];
      return next.length > MAX_ENTRIES ? next.slice(next.length - MAX_ENTRIES) : next;
    });
    return entry;
  }

  async function usage(req: { clear?: boolean; raw?: boolean }): Promise<unknown> {
    if (req.clear) await update(() => []);
    else await queue;
    const entries = readEntries(host.storage);
    return req.raw ? entries : summarize(entries, now(), settingsOf(host).usageStats);
  }

  return { record, usage };
}