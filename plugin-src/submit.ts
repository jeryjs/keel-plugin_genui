// Submits Keel's composer draft (spec 13 §1b). A lazy chunk: only loaded when a
// repair or /genui request has to go through the tab. Keel 0.138's Send button is
// `button.btn.send` in the composer anchor, with a localized title and no aria-label,
// and disabled until the draft state renders; so: find it by class with fallbacks,
// wait for the draft, submit, check the draft cleared and retry once.

const COMPOSER = '[data-pi-anchor="composer"]';
/** Most specific first: Keel's class, then label/title fallbacks (en, zh), then any submit button. */
export const SEND_SELECTORS = [
  "button.btn.send",
  "button.send",
  'button[aria-label^="Send"]',
  'button[title^="Send"]',
  'button[title^="发送"]',
  'button[type="submit"]',
] as const;

export interface SubmitOptions {
  readonly doc?: Document;
  readonly wait?: (ms: number) => Promise<void>;
  /** How long to wait for the draft to render / clear. */
  readonly timeoutMs?: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function sendButton(doc: Document): HTMLButtonElement | null {
  const root = doc.querySelector(COMPOSER);
  if (root === null) return null;
  for (const sel of SEND_SELECTORS) {
    const hit = root.querySelector<HTMLButtonElement>(sel);
    if (hit !== null) return hit;
  }
  return null;
}

function editor(doc: Document): HTMLTextAreaElement | HTMLElement | null {
  return doc.querySelector<HTMLElement>(`${COMPOSER} textarea, ${COMPOSER} [contenteditable="true"]`);
}

const draftOf = (el: HTMLElement | null): string =>
  el === null ? "" : el instanceof HTMLTextAreaElement ? el.value : (el.textContent ?? "");

/** True once `probe` holds, polling every 25 ms up to `timeoutMs`. */
async function until(probe: () => boolean, timeoutMs: number, wait: (ms: number) => Promise<void>): Promise<boolean> {
  for (let t = 0; ; t += 25) {
    if (probe()) return true;
    if (t >= timeoutMs) return false;
    await wait(25);
  }
}

/** One submit attempt: click an enabled Send button, else Enter on the editor, else the form. */
function press(doc: Document): "click" | "enter" | "form" | null {
  const button = sendButton(doc);
  if (button !== null && !button.disabled) {
    button.click();
    return "click";
  }
  const input = editor(doc);
  if (input !== null) {
    for (const ctrlKey of [false, true]) input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, ctrlKey, bubbles: true, cancelable: true }));
    return "enter";
  }
  const form = doc.querySelector<HTMLFormElement>(`${COMPOSER} form`) ?? button?.form ?? null;
  if (form !== null && typeof form.requestSubmit === "function") {
    form.requestSubmit();
    return "form";
  }
  return null;
}

/**
 * Submits the draft holding `text` (already composed). Resolves to how it was sent,
 * or null when the draft never rendered or was still there after one retry.
 */
export async function submitDraft(text: string, options: SubmitOptions = {}): Promise<"click" | "enter" | "form" | null> {
  const doc = options.doc ?? document;
  const wait = options.wait ?? sleep;
  const timeoutMs = options.timeoutMs ?? 1500;
  const needle = text.trim().slice(0, 40);
  const holds = () => needle !== "" && draftOf(editor(doc)).includes(needle);
  // Wait for the draft (and the Send button's enabled state) to render.
  await until(() => holds() && sendButton(doc)?.disabled !== true, timeoutMs, wait);
  for (let attempt = 0; attempt < 2; attempt++) {
    const how = press(doc);
    if (how === null) return null;
    if (await until(() => !holds(), timeoutMs, wait)) return how;
  }
  return null;
}
