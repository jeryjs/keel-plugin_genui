// @vitest-environment happy-dom
import { render } from "preact";
import { describe, expect, it } from "vitest";
import { Markdown } from "./markdown";
import { iconPath } from "./icons";

function html(text: string): string {
  const el = document.createElement("div");
  render(<Markdown text={text} />, el);
  return el.innerHTML;
}

describe("markdown", () => {
  it("renders inline marks and lists", () => {
    const out = html("**bold** and *it* `code`\n\n- a\n- b\n\n1. one");
    expect(out).toContain("<strong>bold</strong>");
    expect(out).toContain("<em>it</em>");
    expect(out).toContain('<code class="g-icode">code</code>');
    expect(out).toContain("<ul><li>a</li><li>b</li></ul>");
    expect(out).toContain("<ol><li>one</li></ol>");
  });

  it("never injects html and drops non-http links", () => {
    const out = html('<img src=x onerror=alert(1)> [x](javascript:alert(1))');
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;img");
    expect(out).not.toContain("javascript:");
  });

  it("links https URLs", () => {
    expect(html("see [docs](https://a.b/c)")).toContain('href="https://a.b/c"');
  });
});

describe("icons", () => {
  it("resolves lucide names in any case, with aliases", () => {
    expect(iconPath("CheckCircle")).toBe(iconPath("circle-check"));
    expect(iconPath("nope-not-real")).toBeNull();
  });
});
