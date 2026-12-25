// Ported from ComicBit/bb-plugin-genui ui/components/Json.tsx (Apache-2.0), modified:
// Preact + the dev kit; rows come from json-logic so big values page in.
import { useMemo, useState } from "preact/hooks";
import type { Value } from "@genui/lang";
import { ErrorLine } from "../../render";
import { optionalText, type Props } from "../../values";
import { CHILD_PAGE, copyText, defaultOpen, jsonKind, sizeText, STRING_PREVIEW, visibleRows, type ValueRow } from "./json-logic";
import { CopyButton, Head, Style } from "./kit";

export function Json({ props }: { props: Props }) {
  const value = props.value as Value | undefined;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => (value === undefined ? new Set() : defaultOpen(value)));
  const [pages, setPages] = useState<Readonly<Record<string, number>>>({});
  const [full, setFull] = useState<ReadonlySet<string>>(new Set());
  const rows = useMemo(() => (value === undefined ? [] : visibleRows(value, (id) => open.has(id), (id) => pages[id] ?? CHILD_PAGE)), [value, open, pages]);
  if (value === undefined) return <ErrorLine message="Json needs a value" />;
  const toggle = (id: string) => setOpen((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });
  const kind = jsonKind(value);
  return (
    <div class="d-col">
      <Style />
      <Head title={optionalText(props.label) ?? "JSON"} sub={sizeText(value) || kind} actions={<CopyButton text={copyText(value)} />} />
      <div class="d-log g-mono" role="tree">
        {rows.map((row) => row.type === "more"
          ? <div key={row.id} class="d-ll" style={{ paddingLeft: 10 + row.depth * 14 + "px" }}><button type="button" class="g-quiet" onClick={() => setPages((p) => ({ ...p, [row.parent]: row.shown + CHILD_PAGE }))}>{row.remaining} more</button></div>
          : <JsonLine key={row.id} row={row} open={open.has(row.id)} full={full.has(row.id)} onToggle={() => toggle(row.id)} onFull={() => setFull((p) => new Set([...p, row.id]))} />)}
      </div>
    </div>
  );
}

function JsonLine({ row, open, full, onToggle, onFull }: { row: ValueRow; open: boolean; full: boolean; onToggle(): void; onFull(): void }) {
  const container = row.kind === "object" || row.kind === "array";
  const key = row.key === null ? null : typeof row.key === "number" ? <span class="d-q">{row.key}: </span> : <span class="c-info">{row.key}: </span>;
  let body;
  if (container) body = <span class="d-q">{row.kind === "array" ? "[" : "{"}{open ? "" : " " + sizeText(row.value) + " "}{open ? "" : row.kind === "array" ? "]" : "}"}</span>;
  else if (row.kind === "string") {
    const s = row.value as string;
    const cut = !full && s.length > STRING_PREVIEW;
    body = <span class="c-good">"{cut ? s.slice(0, STRING_PREVIEW) : s}{cut ? <button type="button" class="g-quiet" onClick={onFull}>…</button> : null}"</span>;
  } else body = <span class={row.kind === "null" ? "d-q" : row.kind === "boolean" ? "c-warn" : "c-info"}>{String(row.value)}</span>;
  return (
    <div class="d-ll" role="treeitem" aria-expanded={row.children > 0 ? open : undefined} title={row.id} style={{ paddingLeft: 10 + row.depth * 14 + "px" }}>
      {row.children > 0 ? <button type="button" class="g-quiet" aria-label={open ? "Collapse" : "Expand"} onClick={onToggle}>{open ? "▾" : "▸"}</button> : <span style={{ width: "12px", flex: "none" }} />}
      <span class="d-grow">{key}{body}</span>
    </div>
  );
}
