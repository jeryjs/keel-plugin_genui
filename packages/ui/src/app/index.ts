// The ```app renderer as Keel sees it. Eager and tiny: the iframe, bootstrap and bridge live in the
// lazy ./frame chunk. The app runs once the fence is complete: its </html> arrived, or the element
// is still mounted after SETTLE_MS without a newer streaming re-render replacing it.
import type { HostAdapter } from "../host";
import { attachShadowRoot, SETTLE_MS } from "../block";
import { hash } from "../store";

export const APP_CLASS = "genui-app";

export function renderApp(code: string, host: HostAdapter): HTMLElement {
  const el = document.createElement("div");
  el.className = APP_CLASS;
  const root = attachShadowRoot(el, "");
  const done = /<\/html>\s*$/i.test(code);
  // msgId (once mounted) + the code: one storage per app block, stable across remounts.
  const storeKey = () => "app:" + (el.closest("[data-msg-id]")?.getAttribute("data-msg-id") ?? "") + ":" + hash(code);
  void import("./frame").then(({ mountApp }) => {
    const draw = mountApp(root, el, code, host, storeKey, done);
    if (!done) setTimeout(() => el.isConnected && draw(true), SETTLE_MS);
  }, (e: unknown) => {
    root.textContent = "Couldn't load the app runtime: " + String(e);
  });
  return el;
}
