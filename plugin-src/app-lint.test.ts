// ui_check's app lint: reads the page, never runs it.
import { describe, expect, it } from "vitest";
import { checkApp, lintApp, looksLikeApp } from "./app-lint";
import counter from "../gallery/apps/counter.html?raw";

describe("app lint", () => {
  it("passes the gallery app", () => {
    expect(lintApp(counter)).toEqual([]);
  });
  it("flags network use, remote assets and unclosed scripts", () => {
    const msgs = lintApp(`<script src="https://cdn.x/lib.js"></script>\n<script>fetch("/api"); new WebSocket("wss://x");</script>\n<img src="//x/a.png"><script>`).map((p) => p.message);
    expect(msgs.some((m) => m.includes("fetch()"))).toBe(true);
    expect(msgs.some((m) => m.includes("WebSocket"))).toBe(true);
    expect(msgs.filter((m) => m.includes("points at the web")).length).toBe(2);
    expect(msgs.some((m) => m.includes("not closed"))).toBe(true);
  });
  it("ignores comments, JSON scripts and look-alike methods", () => {
    expect(lintApp(`<script>// fetch("x")\ncache.fetch(1);</script><script type="application/json">{"u":"fetch()"}</script>`)).toEqual([]);
  });
  it("warns about dialogs and 100vh, and reports for ui_check", () => {
    const r = checkApp("<style>body{height:100vh}</style><script>alert(1)</script>");
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/2 warning/);
    expect(looksLikeApp("  <html>")).toBe(true);
    expect(looksLikeApp('Card("x", [])')).toBe(false);
  });
});
