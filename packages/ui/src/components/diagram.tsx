// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// Diff and Diagram (lazy chunk, split from code.tsx to keep the first load small).
// Diagram asks the host for Mermaid (HostAdapter.mermaid) and otherwise shows
// the source and its details list.
import { useEffect, useRef, useState } from "preact/hooks";
import { useHost } from "../host";
import { Markdown } from "../markdown";
import { RenderNodes } from "../render";
import { isNode, isObject, list, nodes, text, type Props } from "../values";

/** Ships with this lazy chunk (not the eager theme). */
export const CSS = `
.g-diff span{display:block}.d-a{background:color-mix(in srgb,var(--g-good) 14%,transparent)}.d-d{background:color-mix(in srgb,var(--g-bad) 12%,transparent)}.d-h{color:var(--g-accent)}
.g-diagram{overflow-x:auto}.g-diagram svg{max-width:100%;height:auto}
`;

export function Diff({ props }: { props: Props }) {
  const lines = text(props.patch).replace(/\r\n?/g, "\n").split("\n");
  const file = lines.find((l) => l.startsWith("+++ "))?.slice(4).replace(/^b\//, "") ?? lines.find((l) => l.startsWith("--- "))?.slice(4).replace(/^a\//, "") ?? null;
  const add = lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length;
  const del = lines.filter((l) => l.startsWith("-") && !l.startsWith("---")).length;
  return (
    <div class="g-codebox">
      <div class="g-inline g-small g-codepath">
        <span class="g-mono">{file ?? "diff"}</span>
        <span class="t-good">+{add}</span><span class="t-bad">−{del}</span>
      </div>
      <pre class="g-pre g-diff"><code>
        {lines.filter((l) => !l.startsWith("+++") && !l.startsWith("---") && !l.startsWith("diff ") && !l.startsWith("index ")).map((l, i) => (
          <span key={i} class={l.startsWith("@@") ? "d-h" : l.startsWith("+") ? "d-a" : l.startsWith("-") ? "d-d" : undefined}>{l + "\n"}</span>
        ))}
      </code></pre>
    </div>
  );
}

/** Node ids in a mermaid source, in order of first appearance. */
export function mermaidIds(source: string): string[] {
  const ids: string[] = [];
  for (const m of source.matchAll(/(?:^|[\s;>|-])([A-Za-z_][\w-]*)\s*(?=[\[({>]|-->|-\.->|==>|---|;|$)/gm)) {
    const id = m[1]!;
    if (!/^(flowchart|graph|subgraph|end|TD|TB|LR|RL|BT|participant|sequenceDiagram|classDef|class|style)$/.test(id) && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** A mermaid element id that belongs to node `id` (mermaid wraps it: flowchart-id-0). */
const isNodeId = (gid: string, id: string) => gid === id || gid.includes("-" + id + "-") || gid.endsWith("-" + id);

export function Diagram({ props }: { props: Props }) {
  const host = useHost();
  const source = text(props.mermaid);
  const details = isObject(props.details) && !isNode(props.details) ? Object.entries(props.details) : [];
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Nodes with details are clickable: .g-click gives them the pointer cursor.
  useEffect(() => {
    for (const g of box.current?.querySelectorAll(".node[id]") ?? []) if (details.some(([id]) => isNodeId(g.id, id))) g.classList.add("g-click");
  });
  useEffect(() => {
    if (!host.mermaid) return;
    let live = true;
    host.mermaid(source).then((out) => { if (live) { setSvg(out); setFailed(out === null); } }, () => live && setFailed(true));
    return () => { live = false; };
  }, [source, host]);
  const detail = details.find(([id]) => id === open)?.[1];
  return (
    <div class="g-col">
      {svg !== null ? (
        // The host's mermaid output (strict security level) is trusted SVG; clicks map node ids to details.
        <div ref={box} class="g-diagram" dangerouslySetInnerHTML={{ __html: svg }} onClick={(e) => {
          const g = (e.target as Element).closest("[id]");
          const hit = g && details.find(([id]) => isNodeId(g.id, id));
          if (hit) setOpen(open === hit[0] ? null : hit[0]);
        }} />
      ) : (
        <pre class="g-pre">{failed || !host.mermaid ? source : "…"}</pre>
      )}
      {details.length > 0 ? (
        <div class="g-chips">{details.map(([id]) => <button key={id} type="button" class="g-chip" aria-pressed={open === id} onClick={() => setOpen(open === id ? null : id)}>{id}</button>)}</div>
      ) : null}
      {detail === undefined ? null : (
        <div class="g-tile">{typeof detail === "string" ? <Markdown text={detail} /> : <RenderNodes nodes={Array.isArray(detail) ? nodes(detail) : isNode(detail) ? [detail] : list(detail as never).length ? nodes(detail as never) : []} />}</div>
      )}
    </div>
  );
}

