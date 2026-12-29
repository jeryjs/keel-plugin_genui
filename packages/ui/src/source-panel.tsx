// The source panel under a card (lazy chunk, loaded the first time a `</>` toggle opens).
import type { HostAdapter } from "./host";

const MONO = "var(--font-mono,ui-monospace,monospace)";
const CSS = ".g-srct:focus-visible{outline:2px solid var(--accent,#3b82f6);outline-offset:1px}" +
  ".g-src{position:relative;margin-top:8px}" +
  ".g-src pre{margin:0;max-height:420px;overflow:auto;padding:10px 12px;border:1px solid var(--border,#d0d7de);border-radius:6px;background:var(--code-bg,#f6f8fa);color:var(--code-text,inherit);font:12px/1.55 " + MONO + ";white-space:pre}" +
  ".g-srcc{position:absolute;top:6px;right:6px;padding:1px 8px;font-size:11px;border:1px solid var(--border,#d0d7de);border-radius:4px;background:var(--bg,#fff);color:var(--text,#1f2328);cursor:pointer}";

export function SourcePanel({ code, host }: { code: string; host: HostAdapter }) {
  const copy = () => void host.copy(code).then((ok) => host.notify(ok ? "Source copied" : "Couldn't copy the source", ok ? "info" : "error"));
  return (
    <div class="g-src">
      <style>{CSS}</style>
      <pre>{code}</pre>
      <button type="button" class="g-srcc" onClick={copy}>Copy</button>
    </div>
  );
}
