// The `</>` toggle on every rendered ui / app card: shows the fence's source under the card, with Copy.
// Open/closed lives in the block store, so a remount (scrolling back, a streaming re-render) keeps it.
import { useState } from "preact/hooks";
import type { HostAdapter } from "./host";
import { blockRecord } from "./store";

const MONO = "var(--font-mono,ui-monospace,monospace)";
export const SOURCE_CSS = ":host{position:relative}" +
  ".g-srct{position:absolute;top:4px;right:6px;z-index:3;padding:0 5px;border:0;border-radius:4px;background:none;font:600 11px/16px " + MONO + ";color:var(--text-faint,#8c959f);opacity:.5;cursor:pointer}" +
  ":host(:hover) .g-srct,.g-srct:focus-visible,.g-srct[aria-pressed=true]{opacity:1}" +
  ".g-srct:hover,.g-srct[aria-pressed=true]{background:var(--bg-elev,#f6f8fa);color:var(--text,#1f2328)}" +
  ".g-srct:focus-visible{outline:2px solid var(--accent,#3b82f6);outline-offset:1px}" +
  ".g-src{position:relative;margin-top:8px}" +
  ".g-src pre{margin:0;max-height:420px;overflow:auto;padding:10px 12px;border:1px solid var(--border,#d0d7de);border-radius:6px;background:var(--code-bg,#f6f8fa);color:var(--code-text,inherit);font:12px/1.55 " + MONO + ";white-space:pre}" +
  ".g-srcc{position:absolute;top:6px;right:6px;padding:1px 8px;font-size:11px;border:1px solid var(--border,#d0d7de);border-radius:4px;background:var(--bg,#fff);color:var(--text,#1f2328);cursor:pointer}";

export function SourceToggle({ code, recordKey, host }: { code: string; recordKey: string; host: HostAdapter }) {
  const [open, setOpen] = useState(() => blockRecord(recordKey).showSource);
  const toggle = () => {
    const next = !open;
    blockRecord(recordKey).showSource = next;
    setOpen(next);
  };
  const copy = () => void host.copy(code).then((ok) => host.notify(ok ? "Source copied" : "Couldn't copy the source", ok ? "info" : "error"));
  return (
    <>
      <button type="button" class="g-srct" aria-label="Source" aria-pressed={open} title={open ? "Hide source" : "Show source"} onClick={toggle}>{"</>"}</button>
      {open ? (
        <div class="g-src">
          <pre>{code}</pre>
          <button type="button" class="g-srcc" onClick={copy}>Copy</button>
        </div>
      ) : null}
    </>
  );
}
