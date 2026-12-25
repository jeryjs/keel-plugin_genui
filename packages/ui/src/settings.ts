// The client's copy of the plugin settings that change rendering. The plugin
// fills it from the server (bridge op "settings" + push); defaults apply until
// then and outside Keel. Kept tiny: it is in the eager bundle.
export interface UiSettings {
  /** Off: no entrance/motion; Scene/Shader draw one still frame. */
  readonly animations: boolean;
  /** ```app iframes may reach https (connect-src/img-src). */
  readonly appNetwork: boolean;
  /** Max live WebGL contexts. */
  readonly liveContexts: number;
}

export const DEFAULT_UI_SETTINGS: UiSettings = { animations: true, appNetwork: false, liveContexts: 6 };

let current: UiSettings = DEFAULT_UI_SETTINGS;
const listeners = new Set<(s: UiSettings) => void>();
/** Block hosts whose motion follows the setting (pruned once disconnected). */
const hosts = new Set<HTMLElement>();

export function uiSettings(): UiSettings {
  return current;
}

/** Applies effective values (unknown keys ignored, bad values keep the current one). */
export function setUiSettings(next: Partial<Record<keyof UiSettings, unknown>>): void {
  const merged: UiSettings = {
    animations: typeof next.animations === "boolean" ? next.animations : current.animations,
    appNetwork: typeof next.appNetwork === "boolean" ? next.appNetwork : current.appNetwork,
    liveContexts: typeof next.liveContexts === "number" && Number.isFinite(next.liveContexts) ? Math.max(1, Math.min(12, Math.round(next.liveContexts))) : current.liveContexts,
  };
  if (merged.animations === current.animations && merged.appNetwork === current.appNetwork && merged.liveContexts === current.liveContexts) return;
  current = merged;
  for (const el of hosts) {
    if (el.isConnected) markMotion(el);
    else hosts.delete(el);
  }
  for (const listener of [...listeners]) listener(current);
}

export function onUiSettings(listener: (s: UiSettings) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Marks a block host so its shadow CSS turns motion off (:host([data-motion=off])), and keeps it in sync. */
export function trackMotion(el: HTMLElement): void {
  hosts.add(el);
  markMotion(el);
}

function markMotion(el: HTMLElement): void {
  if (current.animations) delete el.dataset.motion;
  else el.dataset.motion = "off";
}

/** True when motion should not run: the setting is off or the system asks for reduced motion. */
export function motionOff(): boolean {
  return !current.animations || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
}
