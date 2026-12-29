// The ```app renderer as Keel sees it. Eager and tiny: the iframe, bootstrap and bridge live in the
// lazy ./frame chunk. The app runs once the fence is complete: its </html> arrived, or the element
// is still mounted after SETTLE_MS without a newer streaming re-render replacing it.
import { h, render } from "preact";
import type { HostAdapter } from "../host";
import { attachShadowRoot, SETTLE_MS, type RenderOptions } from "../block";
import { hash, resolveKeyAfterMount } from "../store";
import { SourceToggle, SOURCE_CSS } from "../source";

export const APP_CLASS = "genui-app";

export function renderApp(code: string, host: HostAdapter, options: RenderOptions = {}): HTMLElement {
  const el = document.createElement("div");
  el.className = APP_CLASS;
  const source = options.source !== false;
  const root = attachShadowRoot(el, source ? SOURCE_CSS : "");
  const done = /<\/html>\s*$/i.test(code);
  // msgId (once mounted) + the code: one storage per app block, stable across remounts.
  const storeKey = () => "app:" + (el.closest("[data-msg-id]")?.getAttribute("data-msg-id") ?? "") + ":" + hash(code);
  // The `</>` toggle: drawn once mounted (its record is keyed by message), kept after the frame.
  const bar = document.createElement("div");
  if (source) {
    root.appendChild(bar);
    resolveKeyAfterMount(el, () => render(h(SourceToggle, { code, recordKey: storeKey(), host }), bar));
  }
  void import("./frame").then(({ mountApp }) => {
    const draw = mountApp(root, el, code, host, storeKey, done);
    if (bar.parentNode === root) root.appendChild(bar);
    if (!done) setTimeout(() => el.isConnected && draw(true), SETTLE_MS);
  }, (e: unknown) => {
    root.textContent = "Couldn't load the app runtime: " + String(e);
  });
  return el;
}
