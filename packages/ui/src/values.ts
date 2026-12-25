// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// Defensive readers for evaluated props. The core normalizes params by kind,
// but plain objects in a spec can mimic node/action shapes, so every reader
// checks the shape it relies on instead of trusting the declared kind.
import type { Action, Binding, Scalar, UiNode, Value } from "@genui/lang";

export type Props = Readonly<Record<string, Value>>;

export function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isNode(value: unknown): value is UiNode {
  return isObject(value) && value.kind === "node" && typeof value.type === "string" && typeof value.key === "string" && isObject(value.props);
}

export function isBinding(value: unknown): value is Binding {
  return isObject(value) && value.kind === "binding" && typeof value.name === "string" && "value" in value;
}

/**
 * An action the renderer can run. Besides lang's send/set/openUrl/copy it
 * accepts the shapes later phases add (queue, run, reset, do), so a newer
 * compiler never breaks an older renderer: unknown types are ignored.
 */
export type AnyAction = Action | { readonly kind: "action"; readonly type: string; readonly [key: string]: unknown };

export function isAction(value: unknown): value is AnyAction {
  if (!isObject(value) || value.kind !== "action" || typeof value.type !== "string") return false;
  switch (value.type) {
    case "send":
    case "queue":
    case "copy":
      return typeof value.text === "string";
    case "openUrl":
      return typeof value.url === "string";
    case "set":
      return typeof value.name === "string" && "value" in value;
    default:
      return true;
  }
}

export function actions(value: Value | undefined): AnyAction[] {
  if (value === undefined || value === null) return [];
  return (Array.isArray(value) ? value : [value]).filter(isAction);
}

export function isScalar(value: unknown): value is Scalar {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/** A `string` param: scalars become strings, anything else is empty. */
export function text(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

export function optionalText(value: unknown): string | null {
  return value === undefined || value === null ? null : text(value);
}

export function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function list(value: Value | undefined): readonly Value[] {
  return Array.isArray(value) ? value : [];
}

export function nodes(value: Value | undefined): UiNode[] {
  return list(value).filter(isNode);
}

export type Tone = "neutral" | "good" | "warn" | "bad" | "info";
const TONES: readonly Tone[] = ["neutral", "good", "warn", "bad", "info"];

export function tone(value: unknown): Tone {
  return typeof value === "string" && (TONES as readonly string[]).includes(value) ? (value as Tone) : "neutral";
}

const NUMBER_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** Locale-independent grouping, up to 2 decimals (matches `fmt`). */
export function formatNumber(value: number): string {
  return NUMBER_FORMAT.format(value);
}

/** Joins class names, skipping falsy ones. */
export function cn(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ");
}

/** A value as one line of display text (table cells, key-value values). */
export function display(value: unknown): string {
  if (isScalar(value)) return value === null ? "" : text(value);
  if (Array.isArray(value)) return value.map(display).join(", ");
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    return "";
  }
}

export const ACCENT = "var(--g-accent)";
export const PALETTE = ["var(--g-accent)", "#8b5cf6", "#14b8a6", "#f59e0b", "#ec4899", "#64748b", "#22c55e", "#ef4444"];
/** Series colour shared by charts and segmented bars. */
export const seriesColor = (i: number) => PALETTE[i % PALETTE.length] ?? "var(--g-accent)";
