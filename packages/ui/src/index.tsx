import { render } from "preact";
import { LANG } from "@genui/lang";

/** Keel renderer entry: called again with a fresh element on every code change while streaming. */
export function renderBlock(code: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "genui-block";
  render(<pre data-lang={LANG}>{code}</pre>, el);
  return el;
}
