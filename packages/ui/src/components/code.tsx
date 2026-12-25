// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified
// Code/Diff use a ~1 KB regex highlighter (keywords, strings, comments,
// numbers) instead of shiki/prism. Diagram asks the host for Mermaid
// (HostAdapter.mermaid) and otherwise shows the source and its details list.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useHost, useRuntime } from "../host";
import { Icon } from "../icons";
import { Markdown } from "../markdown";
import { RenderNodes, register } from "../render";
import { finiteNumber, isNode, isObject, list, nodes, optionalText, text, type Props } from "../values";

const KEYWORDS = new Set("abstract as async await break case catch class const continue def default defer del do elif else enum export extends false fn for from func function go if impl import in interface let loop match mod module mut new nil none null of package pass pub raise return self static struct super switch this throw trait true try type undefined use var void where while with yield".split(" "));
const TOKEN = /(\/\/[^\n]*|#(?![{\[])[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\b\d[\d_.]*(?:e[+-]?\d+)?\b|\b[A-Za-z_]\w*\b)/g;

export function highlight(code: string, language: string | null): ComponentChildren[] {
  const hashComments = language !== null && /^(py|python|sh|bash|shell|zsh|ruby|rb|yaml|yml|toml|r|perl|ps1|powershell|dockerfile|make)$/i.test(language);
  const out: ComponentChildren[] = [];
  let last = 0;
  let key = 0;
  for (const match of code.matchAll(TOKEN)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (token.startsWith("#") && !hashComments) continue;
    if (index > last) out.push(code.slice(last, index));
    const cls = token.startsWith("//") || token.startsWith("/*") || token.startsWith("#") ? "k-c" : /^["'`]/.test(token) ? "k-s" : /^\d/.test(token) ? "k-n" : KEYWORDS.has(token) ? "k-k" : null;
    out.push(cls === null ? token : <span key={key++} class={cls}>{token}</span>);
    last = index + token.length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

function CopyButton({ text: value }: { text: string }) {
  const host = useHost();
  return <button type="button" class="g-iconbtn g-copy" aria-label="Copy" onClick={async () => host.notify((await host.copy(value)) ? "Copied" : "Couldn't copy")}><Icon name="copy" size={14} /></button>;
}

export function Code({ props }: { props: Props }) {
  const code = text(props.code);
  const language = optionalText(props.language);
  return (
    <div class="g-codebox">
      {language ? <span class="g-codelang">{language}</span> : null}
      <CopyButton text={code} />
      <pre class="g-pre"><code>{highlight(code, language)}</code></pre>
    </div>
  );
}

/** Lines of a file the host read (props.text / props.lines once the bridge loads it); until then the path and range. */
export function Snippet({ props }: { props: Props }) {
  const host = useHost();
  const runtime = useRuntime();
  const path = text(props.path);
  const from = finiteNumber(props.from) ?? 1;
  const to = finiteNumber(props.to);
  const file = runtime.file(path, true);
  if (file !== undefined && !file.ok) return <p class="g-err">Couldn't read {path}: {file.error}</p>;
  const body = optionalText(props.text) ?? (Array.isArray(props.lines) ? props.lines.map(text).join("\n") : null) ?? (file?.ok ? snippetLines(text(file.value), from, to) : null);
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1] ?? null;
  return (
    <div class="g-codebox">
      <button type="button" class="g-filelink g-codepath" disabled={host.openFile === null} onClick={() => void host.openFile?.(path, from)}>
        <Icon name="file-text" size={13} />{path}:{from}{to !== null ? "-" + to : ""}
      </button>
      {body === null ? <div class="g-pending" /> : (
        <pre class="g-pre g-lined"><code>{body.split("\n").map((line, i) => <span key={i} class="g-ln" data-n={from + i}>{highlight(line, ext)}{"\n"}</span>)}</code></pre>
      )}
    </div>
  );
}

/** Lines Snippet shows at most (mirrors lang's MAX_SNIPPET_LINES). */
const MAX_SNIPPET_LINES = 400;

/** Lines from..to (1-based, inclusive) of a file's text, capped at MAX_SNIPPET_LINES. */
export function snippetLines(content: string, from: number, to: number | null): string {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const first = Math.max(1, Math.floor(from));
  const last = Math.min(lines.length, to === null ? lines.length : Math.floor(to), first + MAX_SNIPPET_LINES - 1);
  return lines.slice(first - 1, last).join("\n");
}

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

export function Diagram({ props }: { props: Props }) {
  const host = useHost();
  const source = text(props.mermaid);
  const details = isObject(props.details) && !isNode(props.details) ? Object.entries(props.details) : [];
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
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
        <div class="g-diagram" dangerouslySetInnerHTML={{ __html: svg }} onClick={(e) => {
          const g = (e.target as Element).closest("[id]");
          const hit = g && details.find(([id]) => g.id === id || g.id.includes("-" + id + "-") || g.id.endsWith("-" + id));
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

register({ Code, Snippet, Diff, Diagram });
