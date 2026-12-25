// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: core/appLint.ts, reduced. Reads a
// ```app page without running it (no node:vm): finds script tags and flags what can't work in the
// sandbox: network APIs, remote scripts/styles/images, dialogs, 100vh heights, unclosed tags.
export const MAX_APP_CHARS = 100_000;

export interface AppProblem { readonly level: "error" | "warning"; readonly line: number; readonly message: string }

const NETWORK: ReadonlyArray<readonly [RegExp, string]> = [
  [/(?<![\w.$])(?:window\.)?fetch\s*\(/, "fetch() can't reach anything: apps have no network. Put the data in the page."],
  [/\bnew\s+(XMLHttpRequest|WebSocket|EventSource)\b/, "$1 can't connect: apps have no network."],
  [/\bnavigator\.sendBeacon\s*\(/, "sendBeacon can't send: apps have no network."],
  [/\bimport\s*\(\s*["']https?:/, "dynamic import of a URL won't load: apps have no network."],
  [/\bimport\s+[^;]*?from\s+["']https?:/, "import from a URL won't load: apps have no network."],
];
const DIALOG = /(?<![\w.$])(?:window\.)?(alert|confirm|prompt)\s*\(/;

const lineAt = (text: string, index: number) => text.slice(0, index).split("\n").length;

export function lintApp(html: string): AppProblem[] {
  const problems: AppProblem[] = [];
  const add = (level: AppProblem["level"], index: number, message: string) => problems.push({ level, line: lineAt(html, index), message });
  if (html.trim() === "") return [{ level: "error", line: 1, message: "the app is empty" }];
  if (html.length > MAX_APP_CHARS) add("error", 0, `an app is at most ${MAX_APP_CHARS / 1000}k characters (this one is ${Math.ceil(html.length / 1000)}k)`);
  const open = (html.match(/<script\b/gi) ?? []).length;
  const close = (html.match(/<\/script\s*>/gi) ?? []).length;
  if (open !== close) add("error", 0, `${open} <script> tags but ${close} </script>: one is not closed`);
  for (const m of html.matchAll(/<(script|link|img|iframe|audio|video|source)\b[^>]*\b(src|href)\s*=\s*["']?(https?:)?\/\//gi)) {
    add("error", m.index, `<${m[1]!.toLowerCase()} ${m[2]!.toLowerCase()}=…> points at the web: apps have no network. Inline it (data: URLs work for images).`);
  }
  for (const m of html.matchAll(/@import\s+(?:url\()?["']?https?:/gi)) add("error", m.index, "@import of a URL won't load: apps have no network.");
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const attrs = m[1] ?? "";
    if (/\btype\s*=\s*["']?(?!module|text\/javascript|application\/javascript)[\w/+-]+/i.test(attrs)) continue; // JSON, templates
    const code = m[2] ?? "";
    const base = m.index + m[0].indexOf(">") + 1;
    const scan = code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (c) => " ".repeat(c.length));
    for (const [re, message] of NETWORK) {
      const hit = new RegExp(re.source, "g").exec(scan);
      if (hit) add("error", base + hit.index, message.replace("$1", hit[1] ?? ""));
    }
    const dialog = DIALOG.exec(scan);
    if (dialog) add("warning", base + dialog.index, `${dialog[1]}() shows nothing in the sandbox: draw it in the page.`);
    const answer = /\bgenui\.answer\s*\(/.exec(scan);
    if (answer && !/addEventListener\s*\(\s*["'](click|keydown|submit)|onclick|onsubmit/i.test(html)) add("warning", base + answer.index, "genui.answer only works from a click or key press handler.");
  }
  for (const m of html.matchAll(/\b100vh\b/g)) add("warning", m.index, "100vh is the frame's height, which follows the content: use a fixed height or min-height.");
  return problems;
}

/** ui_check's report for an app page. */
export function checkApp(html: string): { readonly isError: boolean; readonly text: string } {
  const problems = lintApp(html);
  const errors = problems.filter((p) => p.level === "error").length;
  if (problems.length === 0) return { isError: false, text: "✓ app ok · checked script tags, network use, dialogs, genui.answer, 100vh (read, not run)" };
  const lines = problems.map((p) => `${p.level === "error" ? "✗" : "!"} line ${p.line}: ${p.message}`);
  return { isError: errors > 0, text: `${errors > 0 ? "✗" : "✓"} app: ${errors} error(s), ${problems.length - errors} warning(s)\n${lines.join("\n")}` };
}

/** Whether ui_check was handed an ```app page rather than a ```ui block. */
export const looksLikeApp = (spec: string): boolean => /^\s*</.test(spec);
