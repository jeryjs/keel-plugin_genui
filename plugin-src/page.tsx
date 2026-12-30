// The Plugin page (lazy chunk): a gallery of every component with live
// examples, and a playground. Data comes from the server over the bridge
// (op "gallery", op "check"); cards render with the real renderer and bridge.
// Deep links for tests and docs: #ui-gallery/<Component>, #ui-playground, #ui-usage.
// The Usage tab (spec 11) is its own lazy chunk.
import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { BridgeClient } from "@genui/bridge/client";
import { attachShadowRoot, browserAdapter, renderApp, renderBlock, type HostAdapter } from "@genui/ui";
import { renderMermaid, syncSettings } from "./host";

/** Drafts text into Keel's composer (no send); false when there is no composer. */
export function insertIntoChat(text: string): boolean {
  return (globalThis as { __piWebUiHost?: { compose?(i: { text: string }): boolean } }).__piWebUiHost?.compose?.({ text }) === true;
}

interface PageContext {
  send(payload: unknown): void;
  onData(handler: (payload: unknown) => void): () => void;
}
interface Component { name: string; group: string; signature: string; examples: string[] }
interface Gallery { groups: string[]; components: Component[]; examples: Record<string, string> }
interface Check { text: string; isError: boolean }
type Settings = Record<string, unknown>;

export type Route = { tab: "gallery"; component: string | null } | { tab: "playground" } | { tab: "usage" };

/** `#ui-gallery/Map` → Map, `#ui-playground` → playground; anything else is the gallery. */
export function parseRoute(hash: string): Route {
  const h = decodeURIComponent(hash.replace(/^#/, ""));
  if (h === "ui-playground") return { tab: "playground" };
  if (h === "ui-usage") return { tab: "usage" };
  const m = /^ui-gallery(?:\/(.+))?$/.exec(h);
  return { tab: "gallery", component: m?.[1] ?? null };
}

export function routeHash(route: Route): string {
  return route.tab === "playground" ? "#ui-playground" : route.tab === "usage" ? "#ui-usage" : route.component ? "#ui-gallery/" + encodeURIComponent(route.component) : "#ui-gallery";
}

/** Components matching a search (name, group or signature) and group filter. */
export function filterComponents(list: readonly Component[], query: string, group: string | null): Component[] {
  const q = query.trim().toLowerCase();
  return list.filter((c) => (group === null || c.group === group) && (q === "" || c.name.toLowerCase().includes(q) || c.signature.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)));
}

export const fenced = (source: string, app = false) => "```" + (app ? "app" : "ui") + "\n" + source.trim() + "\n```";

const CSS = `
:host{display:block;height:100%;color:var(--text,#1f2328);background:var(--bg,#fff);font:14px/1.45 var(--font-sans,system-ui,sans-serif)}
*{box-sizing:border-box}
button,input,select,textarea{font:inherit;color:inherit}
button{cursor:pointer;border:1px solid var(--border,#d0d7de);background:var(--bg-elev,#f6f8fa);border-radius:6px;padding:3px 10px}
button:hover{border-color:var(--accent,#3b82f6)}
:focus-visible{outline:2px solid var(--accent,#3b82f6);outline-offset:1px}
/* Keel's page container sizes to content, so bound the page to the viewport and scroll the panes inside. */
.p{display:flex;flex-direction:column;height:clamp(480px,calc(100vh - 160px),1400px);container-type:inline-size}
.bar{display:flex;gap:8px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--border,#d0d7de);flex-wrap:wrap}
.tabs{display:flex;gap:4px}.tabs [aria-selected=true]{background:var(--accent,#3b82f6);color:var(--accent-contrast,#fff);border-color:transparent}
.strip{margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--text-dim,#57606a)}
.chip{border:1px solid var(--border,#d0d7de);border-radius:99px;padding:1px 8px}.chip b{color:var(--text,#1f2328);font-weight:600}
.body{flex:1;display:flex;min-height:0}
.side{width:clamp(180px,34%,300px);flex:none;display:flex;flex-direction:column;border-right:1px solid var(--border,#d0d7de);min-height:0}
.side input{margin:8px;padding:5px 8px;border:1px solid var(--border,#d0d7de);border-radius:6px;background:var(--bg,#fff)}
.groups{display:flex;flex-wrap:wrap;gap:4px;padding:0 8px 8px}
.groups button{font-size:12px;padding:1px 8px;border-radius:99px}.groups [aria-pressed=true]{background:var(--accent-soft,rgba(59,130,246,.14));border-color:var(--accent,#3b82f6)}
.list{flex:1;overflow:auto;margin:0;padding:0 4px 8px;list-style:none}
.list li{padding:6px 8px;border-radius:6px;cursor:pointer}
.list li[aria-selected=true]{background:var(--accent-soft,rgba(59,130,246,.14))}
.list li:hover{background:var(--bg-elev,#f6f8fa)}
.list .n{font-weight:600}.list .g{font-size:11px;color:var(--text-dim,#57606a);margin-left:6px}
.list .s{font-size:12px;color:var(--text-dim,#57606a);overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.main{flex:1;overflow:auto;padding:12px 16px;min-width:0}
.sig{font:12px/1.5 var(--font-mono,ui-monospace,monospace);background:var(--bg-elev,#f6f8fa);border-radius:6px;padding:8px 10px;margin:0 0 12px;white-space:pre-wrap}
.ex{border:1px solid var(--border,#d0d7de);border-radius:10px;padding:10px;margin-bottom:14px}
.exh{display:flex;gap:6px;align-items:center;margin-bottom:8px;font-size:12px;color:var(--text-dim,#57606a)}.exh span{margin-right:auto}
pre.src{font:12px/1.5 var(--font-mono,ui-monospace,monospace);background:var(--bg-elev,#f6f8fa);border-radius:6px;padding:8px 10px;overflow:auto;margin:0 0 8px}
.empty{color:var(--text-dim,#57606a);padding:24px}
.play{flex:1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:12px;padding:12px;min-height:0}
@container (max-width:640px){.play{grid-template-columns:1fr;overflow:auto}.play textarea{min-height:200px}.strip{display:none}}
.play textarea{width:100%;height:100%;min-height:320px;resize:none;padding:10px;border:1px solid var(--border,#d0d7de);border-radius:8px;background:var(--bg,#fff);font:13px/1.5 var(--font-mono,ui-monospace,monospace)}
.pl{display:flex;flex-direction:column;gap:8px;min-height:0}.pr{overflow:auto;min-width:0}
.acts{display:flex;gap:6px;align-items:center}.acts span{margin-left:auto;font-size:12px;color:var(--text-dim,#57606a)}
.diag{font:12px/1.5 var(--font-mono,ui-monospace,monospace);white-space:pre-wrap;border-radius:6px;padding:8px 10px;margin:0;max-height:180px;overflow:auto;background:var(--bg-elev,#f6f8fa)}
.diag.bad{color:var(--danger,#cf222e)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
`;

const STARTER = `$n = 3
Card("Playground", [
  Text("Edit the source on the left; the card renders as you type."),
  Slider($n, 1, 10, label: "Count"),
  Metric("Items", $n, tone: "info")
])`;

/** The Usage tab, loaded on first open (keeps it out of the page chunk). */
function LazyUsage({ client }: { client: BridgeClient }) {
  const [mod, setMod] = useState<typeof import("./usage-tab") | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void import("./usage-tab").then(setMod, (e: unknown) => setError(String(e))), []);
  if (error !== null) return <p class="empty" role="alert">{error}</p>;
  if (mod === null) return <p class="empty" role="status">Loading usage…</p>;
  return <><style>{mod.USAGE_CSS}</style><mod.UsageTab client={client as never} /></>;
}

/** A live card: the real renderer, remounted when the code changes. */
function Live({ code, app, host }: { code: string; app: boolean; host: HostAdapter }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = app ? renderApp(code, host, { source: false }) : renderBlock(code, undefined, host, { source: false });
    box.current?.replaceChildren(el);
  }, [code, app, host]);
  return <div ref={box} />;
}

function Example({ name, source, host, copy }: { name: string; source: string; host: HostAdapter; copy(text: string): void }) {
  const [showSource, setShowSource] = useState(false);
  const app = name.startsWith("app:");
  return (
    <section class="ex" aria-label={"Example " + name}>
      <div class="exh">
        <span>{name.replace(/^app:/, "")}</span>
        <button aria-pressed={showSource} onClick={() => setShowSource(!showSource)}>Source</button>
        <button onClick={() => copy(fenced(source, app))}>Copy</button>
      </div>
      {showSource ? <pre class="src">{source}</pre> : null}
      <Live code={source} app={app} host={host} />
    </section>
  );
}

function GalleryTab({ data, route, go, host, copy }: { data: Gallery; route: Extract<Route, { tab: "gallery" }>; go(r: Route): void; host: HostAdapter; copy(t: string): void }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const shown = useMemo(() => filterComponents(data.components, query, group), [data, query, group]);
  const current = data.components.find((c) => c.name.toLowerCase() === (route.component ?? "").toLowerCase()) ?? shown[0] ?? null;
  const counts = useMemo(() => new Map(data.groups.map((g) => [g, filterComponents(data.components, query, g).length])), [data, query]);
  const list = useRef<HTMLUListElement>(null);
  const onKey = (e: KeyboardEvent) => {
    const i = shown.findIndex((c) => c === current);
    const next = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? shown.length - 1 : null;
    if (next === null || shown.length === 0) return;
    e.preventDefault();
    const c = shown[Math.max(0, Math.min(shown.length - 1, next))]!;
    go({ tab: "gallery", component: c.name });
  };
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [current]);
  return (
    <div class="body">
      <nav class="side" aria-label="Components">
        <input type="search" placeholder={`Search ${data.components.length} components`} aria-label="Search components" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
        <div class="groups" role="group" aria-label="Group filter">
          <button aria-pressed={group === null} onClick={() => setGroup(null)}>All {filterComponents(data.components, query, null).length}</button>
          {data.groups.map((g) => (
            <button key={g} aria-pressed={group === g} onClick={() => setGroup(group === g ? null : g)}>{g} {counts.get(g)}</button>
          ))}
        </div>
        <ul class="list" role="listbox" aria-label="Component list" tabIndex={0} ref={list} onKeyDown={onKey}
          aria-activedescendant={current ? "c-" + current.name : undefined}>
          {shown.map((c) => (
            <li key={c.name} id={"c-" + c.name} role="option" aria-selected={c === current} onClick={() => go({ tab: "gallery", component: c.name })}>
              <span class="n">{c.name}</span><span class="g">{c.group}</span>
              <div class="s">{c.signature}</div>
            </li>
          ))}
          {shown.length === 0 ? <li class="empty" role="presentation">No match</li> : null}
        </ul>
      </nav>
      <main class="main" aria-live="polite">
        {current === null ? <p class="empty">Nothing to show.</p> : (
          <>
            <h2 style="margin:0 0 6px;font-size:18px">{current.name} <span class="g" style="font-size:12px;color:var(--text-dim)">{current.group}</span></h2>
            <pre class="sig">{current.signature}</pre>
            {current.examples.length === 0 ? <p class="empty">No gallery example yet.</p> : current.examples.map((n) => <Example key={n} name={n} source={data.examples[n] ?? ""} host={host} copy={copy} />)}
          </>
        )}
      </main>
    </div>
  );
}

function PlaygroundTab({ check, host, copy, insert }: { check(spec: string): Promise<Check>; host: HostAdapter; copy(t: string): void; insert(t: string): void }) {
  const [source, setSource] = useState(() => sessionStorage.getItem("genui:playground") ?? STARTER);
  const [report, setReport] = useState<Check | null>(null);
  useEffect(() => {
    try { sessionStorage.setItem("genui:playground", source); } catch { /* private mode */ }
    let live = true;
    const timer = setTimeout(() => {
      check(source).then((r) => live && setReport(r), (e: unknown) => live && setReport({ isError: true, text: String(e) }));
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [source]);
  const app = /^\s*(<!doctype|<html)/i.test(source);
  return (
    <div class="play">
      <div class="pl">
        <label class="sr" for="src">Card source</label>
        <textarea id="src" spellcheck={false} value={source} onInput={(e) => setSource((e.target as HTMLTextAreaElement).value)}
          onKeyDown={(e) => {
            if (e.key !== "Tab" || e.shiftKey || e.ctrlKey) return; // Tab inserts spaces; Esc then Tab leaves
            const t = e.target as HTMLTextAreaElement;
            if ((t as unknown as { dataset: DOMStringMap }).dataset.escaped === "1") return;
            e.preventDefault();
            t.setRangeText("  ", t.selectionStart, t.selectionEnd, "end");
            setSource(t.value);
          }}
          onKeyUp={(e) => ((e.target as HTMLTextAreaElement).dataset.escaped = e.key === "Escape" ? "1" : "")} />
        <div class="acts">
          <button onClick={() => copy(fenced(source, app))}>Copy</button>
          <button onClick={() => insert(fenced(source, app))}>Insert into chat</button>
          <button onClick={() => setSource(STARTER)}>Reset</button>
          <span>{report === null ? "checking…" : report.isError ? "ui_check: problems" : "ui_check: ok"}</span>
        </div>
        {report !== null ? <pre class={"diag" + (report.isError ? " bad" : "")} role="status">{report.text}</pre> : null}
      </div>
      <div class="pr" aria-label="Live render"><Live code={source} app={app} host={host} /></div>
    </div>
  );
}

const LABELS: Record<string, string> = { instructions: "Instructions", cardTools: "Card tools", webLookups: "Web lookups", appNetwork: "App network", animations: "Animations", maxResultKb: "Max result", liveContexts: "3D views" };
const show = (k: string, v: unknown) => (typeof v === "boolean" ? (v ? "on" : "off") : k === "maxResultKb" ? v + " KB" : String(v));

function Page({ client, host }: { client: BridgeClient; host: HostAdapter }) {
  const [data, setData] = useState<Gallery | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  const [toast, setToast] = useState("");
  useEffect(() => {
    client.request({ op: "gallery" }).then((d) => setData(d as Gallery), (e: unknown) => setError(String(e)));
    client.settings().then((s) => setSettings(s as Settings), () => {});
    const off = client.onSettings((s) => setSettings(s as Settings));
    const onHash = () => setRoute(parseRoute(location.hash));
    addEventListener("hashchange", onHash);
    return () => {
      off();
      removeEventListener("hashchange", onHash);
    };
  }, [client]);
  const go = (r: Route) => {
    setRoute(r);
    history.replaceState(history.state, "", routeHash(r));
  };
  const say = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(""), 1800);
  };
  const copy = (t: string) => void host.copy(t).then((ok) => say(ok ? "Copied" : "Clipboard refused"));
  const insert = (t: string) => say(insertIntoChat(t) ? "Inserted into the chat composer" : "No chat composer open");
  const check = (spec: string) => client.request({ op: "check", spec }) as Promise<Check>;
  return (
    <div class="p">
      <div class="bar">
        <div class="tabs" role="tablist" aria-label="Generative UI">
          <button role="tab" aria-selected={route.tab === "gallery"} onClick={() => go({ tab: "gallery", component: route.tab === "gallery" ? route.component : null })}>Gallery</button>
          <button role="tab" aria-selected={route.tab === "playground"} onClick={() => go({ tab: "playground" })}>Playground</button>
          <button role="tab" aria-selected={route.tab === "usage"} onClick={() => go({ tab: "usage" })}>Usage</button>
        </div>
        <span class="sr" role="status">{toast}</span>
        {toast ? <span style="font-size:12px;color:var(--accent)">{toast}</span> : null}
        <div class="strip" aria-label="Effective settings (change them in Settings → Plugins → Generative UI)" title="Change in Settings → Plugins → Generative UI">
          {settings === null ? <span>settings…</span> : Object.keys(LABELS).map((k) => <span key={k} class="chip">{LABELS[k]}: <b>{show(k, settings[k])}</b></span>)}
        </div>
      </div>
      {route.tab === "usage" ? <LazyUsage client={client} />
        : route.tab === "playground" ? <PlaygroundTab check={check} host={host} copy={copy} insert={insert} />
        : error !== null ? <p class="empty" role="alert">Couldn't load the gallery: {error}</p>
        : data === null ? <p class="empty" role="status">Loading gallery…</p>
        : <GalleryTab data={data} route={route} go={go} host={host} copy={copy} />}
    </div>
  );
}

/** Mounts the page into Keel's plugin-page element; returns cleanup. */
export function mountPage(el: HTMLElement, ctx: PageContext): () => void {
  el.textContent = "";
  const root = attachShadowRoot(el, CSS);
  const mount = document.createElement("div");
  mount.style.height = "100%";
  root.appendChild(mount);
  const client = new BridgeClient((p) => ctx.send(p), (h) => ctx.onData(h));
  syncSettings(client);
  const host = browserAdapter({
    data: client,
    send: async (text) => {
      const verdict = (await client.send(text)) as { delivered?: boolean; error?: string } | null;
      if (verdict?.delivered === false) throw new Error(verdict.error ?? "Couldn't send");
    },
    queue: (text) => {
      if (!insertIntoChat(text)) throw new Error("No composer to queue into");
    },
    mermaid: renderMermaid,
  });
  render(<Page client={client} host={host} />, mount);
  return () => {
    render(null, mount);
    client.dispose();
  };
}
