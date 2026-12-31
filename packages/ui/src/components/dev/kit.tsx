// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/components/perfKit.tsx, inputs.tsx and
// display.tsx helpers as one small Preact kit the dev chunk shares (g-* theme classes,
// no Tailwind, no motion). Its CSS ships with the chunk, so the eager bundle stays small.
import type { ComponentChildren } from "preact";
import { useHost, useRuntime } from "../../host";
import { cn, formatNumber } from "../../values";
import type { AnsiColor, AnsiSegment } from "../../parsers/test-results";

const CSS = `
.d-col{display:flex;flex-direction:column;gap:12px;min-width:0}
.d-head{display:flex;justify-content:space-between;align-items:flex-start;gap:8px 12px;flex-wrap:wrap}
.d-headl{display:flex;flex-direction:column;gap:2px;min-width:0}
.d-title{margin:0;font-size:15px;font-weight:600;line-height:22px;overflow-wrap:anywhere}
.d-sub{font-size:12px;line-height:18px;color:var(--g-dim);font-variant-numeric:tabular-nums}
.d-acts{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.d-rows{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.d-gap{gap:8px}
.d-row{display:flex;gap:8px;align-items:baseline;min-width:0;flex-wrap:wrap}
.d-grow{flex:1;min-width:0;overflow-wrap:anywhere}
.d-num{font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--g-dim);font-size:12px}
.d-big{font-size:28px;font-weight:600;line-height:34px;font-variant-numeric:tabular-nums}
.d-box{border:1px solid var(--g-border);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;min-width:0}
.d-box.bad{border-color:color-mix(in srgb,var(--g-bad) 35%,var(--g-border))}
.d-pre{margin:0;font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;line-height:18px;white-space:pre-wrap;overflow-wrap:anywhere;background:var(--g-code-bg);color:var(--g-code);border-radius:6px;padding:8px 10px;max-height:360px;overflow:auto}
.d-log{max-height:420px;overflow:auto;background:var(--g-code-bg);border-radius:6px;padding:6px 0;font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;line-height:18px}
.d-ll{display:flex;gap:10px;padding:0 10px;white-space:pre-wrap;overflow-wrap:anywhere}
.d-ln{flex:none;width:3.5em;text-align:right;color:var(--g-faint);user-select:none}
.d-ll.l-error,.d-ll.l-fatal{background:color-mix(in srgb,var(--g-bad) 9%,transparent)}
.d-ll.l-warn{background:color-mix(in srgb,var(--g-warn) 9%,transparent)}
.a-red,.c-bad{color:var(--g-bad)}.a-green,.c-good{color:var(--g-good)}.a-yellow,.c-warn{color:var(--g-warn)}.a-blue,.a-cyan,.c-info{color:var(--g-info)}.a-magenta{color:var(--g-accent)}
.a-dim,.d-q{color:var(--g-dim)}.a-b{font-weight:600}.a-inv{background:var(--g-elev2)}
mark.d-mark{background:color-mix(in srgb,var(--g-warn) 35%,transparent);color:inherit;border-radius:2px}
.d-bar{height:6px;border-radius:999px;background:var(--g-elev2);overflow:hidden;flex:none}
.d-bar>div{height:100%;border-radius:999px;background:var(--g-accent)}
.t-good{background:var(--g-good)!important}.t-warn{background:var(--g-warn)!important}.t-bad{background:var(--g-bad)!important}.t-info{background:var(--g-info)!important}.t-neutral{background:var(--g-faint)!important}
.d-fold{display:flex;flex-direction:column;gap:4px}
.d-fold>button{display:flex;gap:8px;align-items:baseline;width:100%;border:0;background:none;padding:4px 0;cursor:pointer;text-align:left;color:var(--g-text);font-size:13px}
.d-fold>button::before{content:"\\203A";color:var(--g-dim);display:inline-block;width:10px;transition:transform .15s}
.d-fold>button[aria-expanded=true]::before{transform:rotate(90deg)}
.d-indent{padding-left:18px}
.d-seg{display:inline-flex;border:1px solid var(--g-border);border-radius:6px;overflow:hidden}
.d-seg>button{border:0;background:none;padding:2px 10px;font-size:12px;line-height:20px;cursor:pointer;color:var(--g-dim)}
.d-seg>button[aria-pressed=true]{background:var(--g-elev2);color:var(--g-text)}
.d-tablewrap{overflow-x:auto}
.d-table{width:100%;border-collapse:collapse;font-size:13px}
.d-table th{text-align:left;font-weight:500;color:var(--g-dim);font-size:12px;padding:4px 8px;border-bottom:1px solid var(--g-border);white-space:nowrap}
.d-table td{padding:6px 8px;border-bottom:1px solid var(--g-border-soft);vertical-align:middle}
.d-table thead th{position:sticky;top:0;background:var(--g-bg)}
.d-table .d-win{background:color-mix(in srgb,var(--g-good) 9%,transparent)}.d-table th.d-win{color:var(--g-good);font-weight:600}
.d-wt{display:inline-flex;align-items:center;gap:2px;border:1px solid var(--g-border);border-radius:6px;padding:0 2px}.d-wt>.g-iconbtn{padding:1px 6px;line-height:18px}
.d-lead{border-color:color-mix(in srgb,var(--g-good) 45%,var(--g-border));box-shadow:0 0 0 1px color-mix(in srgb,var(--g-good) 25%,transparent)}
.d-table .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.d-track{position:relative;height:16px;min-width:120px}
.d-track>div{position:absolute;top:3px;bottom:3px;min-width:2px;border-radius:3px;background:var(--g-accent)}
.d-tiles{position:relative;width:100%;aspect-ratio:2/1;border-radius:8px;overflow:hidden;background:var(--g-elev)}
.d-tile{position:absolute;box-sizing:border-box;border:1px solid var(--g-bg);overflow:hidden;padding:2px 4px;font-size:11px;line-height:14px;color:#fff;text-align:left;background:none}
button.d-tile{cursor:zoom-in}
.d-search{flex:1;min-width:120px;max-width:280px}
`;
export const Style = () => <style>{CSS}</style>;

export type DevTone = "good" | "warn" | "bad" | "info" | "neutral";

export const ANSI_CLASS: Readonly<Record<AnsiColor, string>> = { red: "a-red", green: "a-green", yellow: "a-yellow", blue: "a-blue", magenta: "a-magenta", cyan: "a-cyan", dim: "a-dim" };

export function plural(n: number, word: string, many = word + "s"): string {
  return `${formatNumber(n)} ${n === 1 ? word : many}`;
}

export function Pill({ tone = "neutral", children }: { tone?: DevTone; children: ComponentChildren }) {
  return <span class={cn("g-pill", tone !== "neutral" && "p-" + tone)}>{children}</span>;
}

export function Dot({ tone }: { tone: DevTone }) {
  return <span class={"g-dot t-" + tone} aria-hidden />;
}

/** A card's head: title, a quiet line under it, actions on the right. */
export function Head({ title, sub, actions }: { title: ComponentChildren; sub?: ComponentChildren; actions?: ComponentChildren }) {
  return (
    <div class="d-head">
      <div class="d-headl"><h3 class="d-title">{title}</h3>{sub ? <div class="d-sub">{sub}</div> : null}</div>
      {actions ? <div class="d-acts">{actions}</div> : null}
    </div>
  );
}

/** A workspace file, opened in the host's viewer where it has one. \`text\` is shown as is. */
export function FileRef({ path, line, column, text }: { path: string; line?: number | null; column?: number | null; text?: string }) {
  const host = useHost();
  const clean = path.replace(/^file:\/\//, "");
  const label = text ?? clean + (line ? `:${line}${column ? ":" + column : ""}` : "");
  if (host.openFile === null) return <span class="g-mono g-small d-q">{label}</span>;
  const open = host.openFile;
  return (
    <button type="button" class="g-filelink g-mono g-small" title={"Open " + clean} onClick={async (e) => {
      e.stopPropagation();
      if (!(await open(clean, line ?? undefined))) host.notify("Couldn't open " + clean, "error");
    }}>{label}</button>
  );
}

export function UrlLink({ url, children }: { url: string; children: ComponentChildren }) {
  const host = useHost();
  if (!/^https?:\/\//i.test(url)) return <span>{children}</span>;
  return <button type="button" class="g-link" style={{ border: 0, background: "none", padding: 0, cursor: "pointer" }} onClick={() => host.openUrl(url)}>{children}</button>;
}

/** Drafts \`text\` into the reply (Queue), the single action path every dev card uses. */
export function QueueButton({ text, label, primary = false }: { text: string; label: string; primary?: boolean }) {
  const runtime = useRuntime();
  return (
    <button type="button" class={cn("g-btn", primary && "v-primary")} disabled={runtime.sent.length > 0}
      onClick={() => void runtime.run([{ kind: "action", type: "queue", text }])}>{label}</button>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const host = useHost();
  return <button type="button" class="g-quiet" onClick={async () => host.notify((await host.copy(text)) ? "Copied" : "Couldn't copy", "info")}>{label}</button>;
}

/** "N more items": pages a long list in. */
export function More({ hidden, noun, onMore }: { hidden: number; noun: string; onMore(): void }) {
  return hidden <= 0 ? null : <button type="button" class="g-quiet" onClick={onMore}>{plural(hidden, "more " + noun, "more " + noun + "s")}</button>;
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange(v: T): void; label: string }) {
  return (
    <div class="d-seg" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}

/** A disclosure row that mounts its body only while open. */
export function Fold({ open, onToggle, summary, children }: { open: boolean; onToggle(): void; summary: ComponentChildren; children: ComponentChildren }) {
  return (
    <div class="d-fold">
      <button type="button" aria-expanded={open} onClick={onToggle}>{summary}</button>
      {open ? <div class="d-indent">{children}</div> : null}
    </div>
  );
}

export function Bar({ share, tone }: { share: number; tone?: DevTone }) {
  return <div class="d-bar" style={{ width: "72px" }} aria-hidden><div class={tone ? "t-" + tone : undefined} style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} /></div>;
}

export function Ansi({ segments }: { segments: readonly AnsiSegment[] }) {
  return <>{segments.map((s, i) => (s.color === null && !s.bold && !s.inverse ? s.text : <span key={i} class={cn(s.color && ANSI_CLASS[s.color], s.bold && "a-b", s.inverse && "a-inv")}>{s.text}</span>))}</>;
}
