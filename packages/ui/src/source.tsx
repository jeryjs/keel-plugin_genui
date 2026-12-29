// The `</>` toggle on every rendered ui / app card. Eager and tiny: the panel (source + Copy) is a lazy chunk.
// Open/closed lives in the block store, so a remount (scrolling back, a streaming re-render) keeps it.
import type { FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { HostAdapter } from "./host";
import { blockRecord } from "./store";

export const SOURCE_CSS = ":host{position:relative}" +
  ".g-srct{position:absolute;top:4px;right:6px;z-index:3;padding:0 5px;border:0;border-radius:4px;background:none;font:600 11px/16px var(--font-mono,monospace);color:var(--text-faint,#8c959f);opacity:.5;cursor:pointer}" +
  ":host(:hover) .g-srct,.g-srct:focus-visible,.g-srct[aria-pressed=true]{opacity:1}" +
  ".g-srct:hover,.g-srct[aria-pressed=true]{background:var(--bg-elev,#f6f8fa);color:var(--text,#1f2328)}";

type Panel = FunctionComponent<{ code: string; host: HostAdapter }>;
let panel: Panel | null = null;

export function SourceToggle({ code, recordKey, host }: { code: string; recordKey: string; host: HostAdapter }) {
  const [open, setOpen] = useState(() => blockRecord(recordKey).showSource);
  const [, bump] = useState(0);
  useEffect(() => {
    if (open && panel === null) void import("./source-panel").then((m) => { panel = m.SourcePanel; bump((n) => n + 1); });
  }, [open]);
  const toggle = () => {
    blockRecord(recordKey).showSource = !open;
    setOpen(!open);
  };
  const Shown = open ? panel : null;
  return (
    <>
      <button type="button" class="g-srct" aria-label="Source" aria-pressed={open} title={open ? "Hide source" : "Show source"} onClick={toggle}>{"</>"}</button>
      {Shown ? <Shown code={code} host={host} /> : null}
    </>
  );
}
