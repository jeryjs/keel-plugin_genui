// A tiny, safe markdown renderer for Text/Callout/notes: builds Preact nodes,
// never HTML strings, so nothing in a spec can inject markup. Covers what
// replies use: paragraphs, headings, -/* and 1. lists, > quotes, ``` code,
// **bold**, *italic*, `code`, ~~strike~~, [links](https://…) and bare URLs.
import type { ComponentChildren, VNode } from "preact";
import { useHost } from "./host";

type Inline = string | VNode;

const INLINE = /(\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\s][^*]*)\*|_([^_\s][^_]*)_|~~([^~]+)~~|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?]))/;

function Link({ href, children }: { href: string; children: ComponentChildren }) {
  const host = useHost();
  if (!/^https?:\/\//i.test(href)) return <span>{children}</span>;
  return (
    <a
      class="g-link"
      href={href}
      onClick={(event) => {
        event.preventDefault();
        host.openUrl(href);
      }}
    >
      {children}
    </a>
  );
}

export function inline(source: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let rest = source;
  let index = 0;
  while (rest.length > 0) {
    const match = depth > 4 ? null : INLINE.exec(rest);
    if (match === null) {
      out.push(rest);
      break;
    }
    if (match.index > 0) out.push(rest.slice(0, match.index));
    const key = index++;
    const [whole, , bold1, bold2, it1, it2, strike, code, linkText, href, url] = match;
    if (bold1 !== undefined || bold2 !== undefined) out.push(<strong key={key}>{inline(bold1 ?? bold2 ?? "", depth + 1)}</strong>);
    else if (it1 !== undefined || it2 !== undefined) out.push(<em key={key}>{inline(it1 ?? it2 ?? "", depth + 1)}</em>);
    else if (strike !== undefined) out.push(<s key={key}>{inline(strike, depth + 1)}</s>);
    else if (code !== undefined) out.push(<code key={key} class="g-icode">{code}</code>);
    else if (linkText !== undefined && href !== undefined) out.push(<Link key={key} href={href}>{inline(linkText, depth + 1)}</Link>);
    else if (url !== undefined) out.push(<Link key={key} href={url}>{url}</Link>);
    else out.push(whole);
    rest = rest.slice(match.index + whole.length);
  }
  return out;
}

/** Inline text with line breaks kept. */
function lines(source: string): Inline[] {
  const out: Inline[] = [];
  source.split("\n").forEach((line, index) => {
    if (index > 0) out.push(<br key={"br" + index} />);
    out.push(...inline(line));
  });
  return out;
}

/** `inline`: marks only (bold, italic, code, links), no block wrapper, for titles, labels and cells. */
export function Markdown({ text, class: className, inline: bare }: { text: string; class?: string; inline?: boolean }) {
  if (bare) return <>{lines(text)}</>;
  const blocks: VNode[] = [];
  const src = text.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  let key = 0;
  while (i < src.length) {
    const line = src[i] ?? "";
    if (line.trim() === "") {
      i++;
      continue;
    }
    const fence = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < src.length && !(src[i] ?? "").trim().startsWith(fence[1] ?? "```")) body.push(src[i++] ?? "");
      i++;
      blocks.push(<pre key={key++} class="g-pre"><code>{body.join("\n")}</code></pre>);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push(<div key={key++} class={"g-h g-h" + Math.min(3, heading[1]?.length ?? 1)}>{inline(heading[2] ?? "")}</div>);
      i++;
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      while (i < src.length && /^\s*([-*+]|\d+[.)])\s+/.test(src[i] ?? "")) {
        items.push((src[i] ?? "").replace(/^\s*([-*+]|\d+[.)])\s+/, ""));
        i++;
      }
      const children = items.map((item, n) => {
        const task = /^\[([ xX])\]\s+(.*)$/.exec(item);
        return task ? (
          <li key={n} class="g-task">
            <input type="checkbox" disabled checked={task[1] !== " "} /> {inline(task[2] ?? "")}
          </li>
        ) : (
          <li key={n}>{inline(item)}</li>
        );
      });
      blocks.push(ordered ? <ol key={key++}>{children}</ol> : <ul key={key++}>{children}</ul>);
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (i < src.length && /^\s*>/.test(src[i] ?? "")) quote.push((src[i++] ?? "").replace(/^\s*>\s?/, ""));
      blocks.push(<blockquote key={key++}>{lines(quote.join("\n"))}</blockquote>);
      continue;
    }
    const para: string[] = [];
    while (i < src.length && (src[i] ?? "").trim() !== "" && !/^(#{1,6}\s|\s*([-*+]|\d+[.)])\s|\s*>|\s*(`{3}|~{3}))/.test(src[i] ?? "")) para.push(src[i++] ?? "");
    blocks.push(<p key={key++}>{lines(para.join("\n"))}</p>);
  }
  return <div class={"g-md" + (className ? " " + className : "")}>{blocks}</div>;
}
