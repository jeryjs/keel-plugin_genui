// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: ui/appDocument.ts.
// The document a ```app block runs in: our CSP (no network at all), base styles, the host's theme
// as CSS variables, and an ES5 bootstrap that runs before the model's HTML: height reports, errors,
// in-memory localStorage saved to the host, refused dialogs, forms that never navigate, and
// genui.answer(text), which only works from the user's own click or key press.
export const APP_STORAGE_CAP = 256 * 1024;
export const MAX_ANSWER_LENGTH = 2000;
export const APP_SANDBOX = "allow-scripts";
export const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'";
/** The CSP with the App network setting on: https fetches and images, nothing else changes. */
export const CSP_NETWORK = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob: https:; font-src data: https:; media-src data: blob: https:; connect-src https:; form-action 'none'";

/** App variable → Keel theme variables tried in order. */
const THEME: ReadonlyArray<readonly [string, ...string[]]> = [
  ["--background", "--bg"], ["--foreground", "--text"], ["--muted", "--bg-elev"], ["--muted-foreground", "--text-dim"],
  ["--border", "--border"], ["--card", "--bg-elev", "--bg"], ["--primary", "--accent"], ["--primary-foreground", "--accent-contrast"],
  ["--accent", "--accent"], ["--warning", "--warning"], ["--destructive", "--danger"], ["--font-mono", "--font-mono"],
];
const FALLBACK: Record<string, string> = { "--background": "#fff", "--foreground": "#1f2328", "--muted": "#f6f8fa", "--muted-foreground": "#57606a", "--border": "#d0d7de", "--card": "#f6f8fa", "--primary": "#3b82f6", "--primary-foreground": "#fff", "--accent": "#3b82f6", "--warning": "#b7791f", "--destructive": "#cf222e", "--success": "#1a7f37" };

/** The host's theme as the app's :root variables, read from `element`'s computed style. */
export function themeCss(element: Element | null): string {
  const style = element !== null && typeof getComputedStyle === "function" ? getComputedStyle(element) : null;
  const vars = THEME.map(([name, ...from]) => {
    const value = from.map((v) => style?.getPropertyValue(v).trim() ?? "").find((v) => v !== "") ?? FALLBACK[name];
    return value === undefined || /[;{}<]/.test(value) ? "" : `${name}:${value};`;
  }).join("");
  const scheme = style?.getPropertyValue("color-scheme").trim();
  return `:root{--success:#1a7f37;${vars}${scheme && /^[a-z ]+$/.test(scheme) ? `color-scheme:${scheme};` : ""}}`;
}

const BASE = `*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;background:transparent}
html{color:var(--foreground);font-family:ui-sans-serif,system-ui,sans-serif;font-size:14px;line-height:1.5}
code,pre{font-family:var(--font-mono,ui-monospace,monospace)}
img,video,canvas,svg{max-width:100%}
button,input,select,textarea{font:inherit;color:inherit;margin:0}
button{cursor:pointer;padding:6px 12px;border:1px solid var(--border);border-radius:8px;background:var(--background)}
button:hover{background:var(--muted)}
input,select,textarea{padding:6px 10px;border:1px solid var(--border);border-radius:8px;background:var(--background)}
input[type=range],input[type=checkbox],input[type=radio]{accent-color:var(--accent);padding:0}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}`;

const BOOT = `(function(){
var host=window.parent,standalone=config.standalone===true,last=-1,gesture=false;
function post(m){if(standalone)return;m.source="genui-app";host.postMessage(m,"*");}
function measure(){var b=document.body,h=Math.ceil(Math.max(document.documentElement.getBoundingClientRect().height,b?b.scrollHeight:0));if(h!==last){last=h;post({type:"height",height:h});}}
if(typeof ResizeObserver==="function"){var ro=new ResizeObserver(measure);ro.observe(document.documentElement);document.addEventListener("DOMContentLoaded",function(){if(document.body)ro.observe(document.body);measure();});}
addEventListener("load",measure);
addEventListener("error",function(e){post({type:"error",message:String(e.message||"Script error")});});
addEventListener("unhandledrejection",function(e){var r=e.reason;post({type:"error",message:"Unhandled rejection: "+String(r&&r.message||r)});});
addEventListener("securitypolicyviolation",function(e){post({type:"error",message:"Blocked by the sandbox (apps have no network): "+(e.blockedURI||e.effectiveDirective)});});
var CAP=${APP_STORAGE_CAP};
function memory(initial,changed){var items={},size=0;
Object.keys(initial||{}).forEach(function(k){if(typeof initial[k]==="string"){items[k]=initial[k];size+=k.length+initial[k].length;}});
var s={getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(items,k)?items[k]:null;},
setItem:function(k,v){k=String(k);v=String(v);var old=Object.prototype.hasOwnProperty.call(items,k)?k.length+items[k].length:0,next=size-old+k.length+v.length;if(next>CAP)throw new DOMException("This app's storage is full (256 KB).","QuotaExceededError");items[k]=v;size=next;changed(items);},
removeItem:function(k){k=String(k);if(!Object.prototype.hasOwnProperty.call(items,k))return;size-=k.length+items[k].length;delete items[k];changed(items);},
clear:function(){items={};size=0;changed(items);},
key:function(i){var ks=Object.keys(items);return i>=0&&i<ks.length?ks[i]:null;}};
Object.defineProperty(s,"length",{get:function(){return Object.keys(items).length;}});return s;}
var timer=0,unsaved=null;
function save(){clearTimeout(timer);if(unsaved===null)return;var copy={};for(var k in unsaved)copy[k]=unsaved[k];unsaved=null;post({type:"storage",items:copy});}
function install(n,v){try{Object.defineProperty(window,n,{value:v,configurable:true});}catch(e){}}
install("localStorage",memory(config.storage,function(items){unsaved=items;clearTimeout(timer);timer=setTimeout(save,250);}));
install("sessionStorage",memory({},function(){}));
addEventListener("pagehide",save);
function refuse(w){post({type:"blocked",what:w});}
if(!standalone){window.alert=function(){refuse("alert");};window.confirm=function(){refuse("confirm");return false;};window.prompt=function(){refuse("prompt");return null;};window.open=function(){refuse("open");return null;};}
addEventListener("submit",function(e){e.preventDefault();},true);
function mark(){gesture=true;setTimeout(function(){gesture=false;},0);}
addEventListener("click",mark,true);addEventListener("keydown",mark,true);
addEventListener("keydown",function(e){if(e.key==="Escape"&&!e.defaultPrevented)post({type:"escape"});});
window.genui={reducedMotion:config.still||matchMedia("(prefers-reduced-motion: reduce)").matches,
answer:function(text){if(standalone)return false;if(!gesture){refuse("answer");return false;}post({type:"answer",text:String(text)});return true;}};
})();`;

const escapeScript = (s: string) => s.replace(/<\/(script)/gi, "<\\/$1");

export interface AppConfig {
  readonly storage: Readonly<Record<string, string>>;
  readonly standalone: boolean;
  readonly theme: string;
  /** App network setting: https allowed (CSP_NETWORK). */
  readonly network?: boolean;
  /** Animations setting off: genui.reducedMotion is true. */
  readonly still?: boolean;
}

/** The full srcdoc: head first (CSP before anything else), then the model's HTML as written. */
export function appDocument(html: string, config: AppConfig): string {
  const settings = escapeScript(JSON.stringify({ storage: config.storage, standalone: config.standalone, still: config.still === true }));
  const head = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${config.network === true ? CSP_NETWORK : CSP}"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<style>${BASE}</style><style id="genui-theme">${config.theme.replace(/<\//g, "<\\/")}</style>`
    + `<script>var config=${settings};${BOOT}</script>`;
  const body = html.replace(/^\s*<!doctype[^>]*>/i, "");
  // The head goes in before the model's own <head> content so our CSP and bootstrap run first.
  if (/<head[^>]*>/i.test(body)) return "<!doctype html>" + body.replace(/<head[^>]*>/i, (m) => m + head);
  if (/<html[^>]*>/i.test(body)) return "<!doctype html>" + body.replace(/<html[^>]*>/i, (m) => m + "<head>" + head + "</head>");
  return `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
}

export type BlockedCall = "alert" | "confirm" | "prompt" | "open" | "answer";
export type AppMessage =
  | { readonly type: "height"; readonly height: number }
  | { readonly type: "error"; readonly message: string }
  | { readonly type: "storage"; readonly items: Readonly<Record<string, string>> }
  | { readonly type: "blocked"; readonly call: BlockedCall }
  | { readonly type: "answer"; readonly text: string | null }
  | { readonly type: "escape" };

/** Accepts only `{source: "genui-app", type, ...fields}` with exactly the type's fields: the frame runs model code. */
export function parseAppMessage(data: unknown): AppMessage | null {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const r = data as Record<string, unknown>;
  if (r.source !== "genui-app") return null;
  const keys = Object.keys(r).length;
  if (r.type === "escape") return keys === 2 ? { type: "escape" } : null;
  if (keys !== 3) return null;
  switch (r.type) {
    case "height":
      return typeof r.height === "number" && Number.isFinite(r.height) && r.height >= 0 ? { type: "height", height: r.height } : null;
    case "error":
      return typeof r.message === "string" ? { type: "error", message: r.message.slice(0, 500) } : null;
    case "storage": {
      const items = r.items;
      if (typeof items !== "object" || items === null || Array.isArray(items)) return null;
      const proto = Object.getPrototypeOf(items);
      if (proto !== Object.prototype && proto !== null) return null;
      const entries = Object.entries(items as Record<string, unknown>);
      if (!entries.every((e): e is [string, string] => typeof e[1] === "string")) return null;
      const size = entries.reduce((n, [k, v]) => n + k.length + v.length, 0);
      return size <= APP_STORAGE_CAP ? { type: "storage", items: Object.fromEntries(entries) } : null;
    }
    case "blocked": {
      const call = (["alert", "confirm", "prompt", "open", "answer"] as const).find((c) => c === r.what);
      return call === undefined ? null : { type: "blocked", call };
    }
    case "answer": {
      if (typeof r.text !== "string") return null;
      const text = r.text.trim().slice(0, MAX_ANSWER_LENGTH).trim();
      return { type: "answer", text: text === "" ? null : text };
    }
    default:
      return null;
  }
}

export function blockedNote(call: BlockedCall): string {
  if (call === "answer") return "genui.answer only works from a click or key press.";
  if (call === "open") return "This app called window.open(), which apps can't use.";
  return `This app called ${call}(), which apps can't show: it should draw that in its page.`;
}
