// The client's copy of the plugin settings that change rendering. The plugin
// fills it from the server (bridge op "settings" + push); defaults apply until
// then and outside Keel. Kept tiny: it is in the eager bundle.
export interface UiSettings {
  /** Off: no entrance/motion; Scene/Shader draw one still frame. */
  readonly animations: boolean;
  /** ```app iframes may reach https (connect-src/img-src). */
  readonly appNetwork: boolean;
  /** Max live WebGL contexts (1–12). */
  readonly liveContexts: number;
}

export const DEFAULT_UI_SETTINGS: UiSettings = { animations: true, appNetwork: false, liveContexts: 6 };

let current: UiSettings = DEFAULT_UI_SETTINGS;
const listeners = new Set<(s: UiSettings) => void>();
/** Block hosts whose motion follows the setting (pruned once disconnected). */
const hosts = new Set<HTMLElement>();

export const uiSettings = (): UiSettings => current;

/** Applies effective values (unknown keys ignored, bad values keep the current one). */
export function setUiSettings(next: Partial<Record<keyof UiSettings, unknown>>): void {
  const { animations: a, appNetwork: n, liveContexts: l } = next;
  const merged: UiSettings = {
    animations: typeof a == "boolean" ? a : current.animations,
    appNetwork: typeof n == "boolean" ? n : current.appNetwork,
    liveContexts: typeof l == "number" && l === l ? Math.max(1, Math.min(12, Math.round(l))) : current.liveContexts,
  };
  if (JSON.stringify(merged) == JSON.stringify(current)) return;
  current = merged;
  hosts.forEach((el) => (el.isConnected ? mark(el) : hosts.delete(el)));
  listeners.forEach((f) => f(merged));
}

export function onUiSettings(listener: (s: UiSettings) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Marks a block host so its shadow CSS turns motion off (:host([data-motion=off])), and keeps it in sync. */
export function trackMotion(el: HTMLElement): void {
  hosts.add(el);
  mark(el);
}

const mark = (el: HTMLElement) => (current.animations ? el.removeAttribute("data-motion") : el.setAttribute("data-motion", "off"));

/** True when motion should not run: the setting is off or the system asks for reduced motion. */
export const motionOff = (): boolean => !current.animations || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;