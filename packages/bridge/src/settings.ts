// The plugin's settings: one source for defaults, ranges and how each value is
// read from Keel's host.getSettings(). The server enforces cardTools and
// maxResultKb; the client receives the effective values over the bridge
// (op "settings" + a push on change) and never reads Keel internals.

export type InstructionMode = "always" | "command" | "off";
export type CardToolsMode = "read" | "all" | "off";

export interface Settings {
  /** always: reference on ui_examples' promptGuidelines; command: only via /genui; off: tools unregistered. */
  readonly instructions: InstructionMode;
  /** Registers ui_check (ui_examples is always registered and carries the reference). */
  readonly checkTool: boolean;
  /** A finished reply's ```ui blocks that still fail are sent back to the model once (spec 10). */
  readonly autoRepair: boolean;
  /** Records metrics per finished reply for the Usage tab (spec 11). */
  readonly usageStats: boolean;
  /** ```app iframes may fetch/load https resources. */
  readonly appNetwork: boolean;
  /** Server-side Map/ImageSearch/Gallery lookups. */
  readonly webLookups: boolean;
  /** Which bridge tools Query/Mutation may call. */
  readonly cardTools: CardToolsMode;
  /** Entrance/motion and Scene/Shader animation. */
  readonly animations: boolean;
  /** Bridge result size cap, KB. */
  readonly maxResultKb: number;
  /** Max live WebGL contexts. */
  readonly liveContexts: number;
}

export const DEFAULT_SETTINGS: Settings = {
  instructions: "always",
  checkTool: false,
  autoRepair: true,
  usageStats: true,
  appNetwork: false,
  webLookups: true,
  cardTools: "all",
  animations: true,
  maxResultKb: 512,
  liveContexts: 6,
};

export const RANGES = { maxResultKb: [64, 4096], liveContexts: [1, 12] } as const;
const INSTRUCTION_MODES: readonly InstructionMode[] = ["always", "command", "off"];
const CARD_TOOLS_MODES: readonly CardToolsMode[] = ["read", "all", "off"];

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);
function num(value: unknown, [min, max]: readonly [number, number], fallback: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

/** Effective settings from Keel's raw values: unknown or invalid values fall back to defaults, numbers are clamped. */
export function readSettings(raw: Readonly<Record<string, unknown>> | null | undefined): Settings {
  const r = raw ?? {};
  const d = DEFAULT_SETTINGS;
  return {
    instructions: oneOf(r.instructions, INSTRUCTION_MODES, d.instructions),
    checkTool: bool(r.checkTool, d.checkTool),
    autoRepair: bool(r.autoRepair, d.autoRepair),
    usageStats: bool(r.usageStats, d.usageStats),
    appNetwork: bool(r.appNetwork, d.appNetwork),
    webLookups: bool(r.webLookups, d.webLookups),
    cardTools: oneOf(r.cardTools, CARD_TOOLS_MODES, d.cardTools),
    animations: bool(r.animations, d.animations),
    maxResultKb: num(r.maxResultKb, RANGES.maxResultKb, d.maxResultKb),
    liveContexts: num(r.liveContexts, RANGES.liveContexts, d.liveContexts),
  };
}

/** A host's current effective settings (defaults where the host has none: tests, previews). */
export function settingsOf(host: { getSettings?(): Record<string, unknown> }): Settings {
  try {
    return readSettings(host.getSettings?.());
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/**
 * Why cardTools refuses `tool` (null when allowed). `isReadOnly` is the bridge's
 * own side-effect classification. Web lookups stay governed by webLookups alone.
 */
export function cardToolRefusal(mode: CardToolsMode, tool: string, readOnly: boolean): string | null {
  if (mode === "all" || tool.startsWith("web.")) return null;
  if (mode === "off") return `Card tools are off (Generative UI settings → Card tools), so "${tool}" can't run`;
  return readOnly ? null : `Card tools are set to read-only (Generative UI settings → Card tools), so "${tool}" can't run`;
}