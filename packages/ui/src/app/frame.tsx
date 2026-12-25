// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/AppBlock.tsx.
// A ```app block (lazy chunk): the model's HTML in a sandboxed iframe (allow-scripts only, opaque
// origin, CSP with no network), run once the fence is complete. genui.answer(text) drafts into the
// composer (Queue); localStorage is kept per block in the block store; Full screen and Download.
import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { HostAdapter } from "../host";
import { blockRecord } from "../store";
import { uiSettings } from "../settings";
import { APP_SANDBOX, appDocument, blockedNote, parseAppMessage, themeCss } from "./document";

const CSS = `
:host{display:block;width:100%}
.a-wrap{display:flex;flex-direction:column;gap:6px;min-width:0}
.a-frame{position:relative;border:1px solid var(--border,#d0d7de);border-radius:10px;overflow:hidden;background:var(--bg,#fff)}
.a-frame:fullscreen{border-radius:0;overflow:auto}
.a-frame iframe{display:block;width:100%;border:0;background:transparent}
.a-frame:fullscreen iframe{height:100%!important}
.a-bar{display:flex;gap:6px;justify-content:flex-end;align-items:center;font-size:12px;color:var(--text-dim,#57606a)}
.a-bar span{margin-right:auto}
.a-bar button{font:inherit;font-size:12px;padding:3px 9px;border:1px solid var(--border,#d0d7de);border-radius:6px;background:var(--bg,#fff);color:var(--text,#1f2328);cursor:pointer}
.a-note{margin:0;font-size:12px;color:var(--text-dim,#57606a)}
.a-err{margin:0;font-size:12px;color:var(--danger,#cf222e)}
.a-pending{height:120px;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--text-dim,#57606a)}
`;
const MAX_HEIGHT = 2400;

function AppFrame({ html, storeKey, host, theme }: { html: string; storeKey: string; host: HostAdapter; theme: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const record = blockRecord(storeKey);
  const [height, setHeight] = useState(160);
  const [errors, setErrors] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  // srcdoc is built once per run; storage writes don't rebuild (they'd reload the app).
  const doc = useMemo(() => appDocument(html, { storage: record.appStorage ?? {}, standalone: false, theme, network: uiSettings().appNetwork, still: !uiSettings().animations }), [html]);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (frame.current === null || event.source !== frame.current.contentWindow) return;
      const msg = parseAppMessage(event.data);
      if (msg === null) return;
      if (msg.type === "height") setHeight(Math.min(MAX_HEIGHT, Math.max(40, msg.height)));
      else if (msg.type === "error") setErrors((e) => (e.includes(msg.message) || e.length >= 4 ? e : [...e, msg.message]));
      else if (msg.type === "storage") blockRecord(storeKey).appStorage = { ...msg.items };
      else if (msg.type === "blocked") setNote(blockedNote(msg.call));
      else if (msg.type === "answer" && msg.text !== null) {
        try {
          void Promise.resolve(host.queue(msg.text)).catch((e: unknown) => host.notify(String(e), "error"));
        } catch (e) {
          host.notify(String(e), "error");
        }
      } else if (msg.type === "escape" && document.fullscreenElement) void document.exitFullscreen();
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [storeKey, host]);
  const download = () => {
    const file = appDocument(html, { storage: blockRecord(storeKey).appStorage ?? {}, standalone: true, theme, network: uiSettings().appNetwork });
    const url = URL.createObjectURL(new Blob([file], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = ((/<title>([^<]{1,60})<\/title>/i.exec(html)?.[1] ?? "app").trim().replace(/[^\w.-]+/g, "-") || "app") + ".html";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div class="a-wrap">
      <div ref={box} class="a-frame">
        <iframe ref={frame} title="App" sandbox={APP_SANDBOX} srcdoc={doc} style={{ height: height + "px" }} />
      </div>
      <div class="a-bar">
        <span>App · sandboxed, no network</span>
        <button type="button" onClick={() => void box.current?.requestFullscreen?.().catch(() => host.notify("Full screen was refused", "error"))}>Full screen</button>
        <button type="button" onClick={download}>Download</button>
      </div>
      {errors.map((m) => <p key={m} class="a-err">{m}</p>)}
      {note !== null ? <p class="a-note">{note}</p> : null}
    </div>
  );
}

/** Mounts into `root`: a placeholder while the fence streams, the app once `ready` says it is complete. */
export function mountApp(root: ShadowRoot | HTMLElement, el: HTMLElement, html: string, host: HostAdapter, storeKey: () => string, ready: boolean): (complete: boolean) => void {
  const style = document.createElement("style");
  style.textContent = CSS;
  root.appendChild(style);
  const mount = document.createElement("div");
  root.appendChild(mount);
  const draw = (complete: boolean) => {
    if (!complete) {
      const lines = html.split("\n").length;
      render(<div class="a-pending" role="status">Writing app… {lines} lines</div>, mount);
      return;
    }
    render(<AppFrame html={html} storeKey={storeKey()} host={host} theme={themeCss(el)} />, mount);
  };
  draw(ready);
  return draw;
}
