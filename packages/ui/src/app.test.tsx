// @vitest-environment happy-dom
// ```app blocks: the document (CSP first, no network), strict frame messages, and the sandboxed iframe.
import { describe, expect, it, vi } from "vitest";
import { appDocument, CSP, parseAppMessage, themeCss } from "./app/document";
import { renderApp } from "./app";
import { browserAdapter } from "./host";

const until = async (test: () => boolean) => { for (let i = 0; i < 100 && !test(); i++) await new Promise((r) => setTimeout(r, 20)); };

describe("app document", () => {
  it("puts the CSP and bootstrap before the model's head", () => {
    const doc = appDocument("<!doctype html><html><head><script>x()</script></head><body>hi</body></html>", { storage: { a: "1" }, standalone: false, theme: ":root{}" });
    expect(doc.indexOf(CSP)).toBeLessThan(doc.indexOf("x()"));
    expect(doc).toContain("connect-src 'none'");
    expect(doc).toContain('"storage":{"a":"1"}');
    expect(doc.match(/<!doctype/gi)!.length).toBe(1);
  });
  it("wraps a fragment and escapes </script> in settings", () => {
    const doc = appDocument("<p>hi</p>", { storage: { k: "</script><b>" }, standalone: true, theme: "" });
    expect(doc).toMatch(/^<!doctype html><html><head>/);
    expect(doc).not.toContain("</script><b>");
  });
  it("reads the theme with fallbacks", () => {
    expect(themeCss(null)).toContain("--primary:#3b82f6;");
  });
});

describe("app messages", () => {
  it("accepts exact shapes only", () => {
    expect(parseAppMessage({ source: "genui-app", type: "height", height: 200 })).toEqual({ type: "height", height: 200 });
    expect(parseAppMessage({ source: "genui-app", type: "height", height: 200, extra: 1 })).toBeNull();
    expect(parseAppMessage({ source: "other", type: "escape" })).toBeNull();
    expect(parseAppMessage({ source: "genui-app", type: "answer", text: "  hi  " })).toEqual({ type: "answer", text: "hi" });
    expect(parseAppMessage({ source: "genui-app", type: "storage", items: { a: 1 } })).toBeNull();
    expect(parseAppMessage({ source: "genui-app", type: "storage", items: { a: "x".repeat(300 * 1024) } })).toBeNull();
    expect(parseAppMessage({ source: "genui-app", type: "blocked", what: "alert" })).toEqual({ type: "blocked", call: "alert" });
  });
});

describe("app renderer", () => {
  it("runs a complete page in a scripts-only sandbox with Full screen and Download", async () => {
    const el = renderApp("<html><body><p>hi</p></body></html>", browserAdapter());
    document.body.appendChild(el);
    const root = el.shadowRoot!;
    await until(() => root.querySelector("iframe") !== null);
    const frame = root.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("srcdoc")).toContain("Content-Security-Policy");
    expect([...root.querySelectorAll(".a-bar button")].map((b) => b.textContent)).toEqual(["Full screen", "Download"]);
    el.remove();
  });
  it("waits while the fence streams", async () => {
    const el = renderApp("<html><body><p>half", browserAdapter());
    await until(() => el.shadowRoot!.querySelector(".a-pending") !== null);
    expect(el.shadowRoot!.querySelector("iframe")).toBeNull();
    expect(el.shadowRoot!.textContent).toContain("Writing app");
  });
  it("queues genui.answer from its own frame only", async () => {
    const queue = vi.fn();
    const el = renderApp("<html><body></body></html>", browserAdapter({ queue }));
    document.body.appendChild(el);
    await until(() => el.shadowRoot!.querySelector("iframe") !== null);
    const frame = el.shadowRoot!.querySelector("iframe")!;
    dispatchEvent(new MessageEvent("message", { data: { source: "genui-app", type: "answer", text: "x" }, source: window }));
    dispatchEvent(new MessageEvent("message", { data: { source: "genui-app", type: "answer", text: "ok" }, source: frame.contentWindow }));
    await until(() => queue.mock.calls.length > 0);
    expect(queue.mock.calls).toEqual([["ok"]]);
    el.remove();
  });
});
