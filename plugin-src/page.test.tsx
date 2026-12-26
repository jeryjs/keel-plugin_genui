// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { filterComponents, fenced, mountPage, parseRoute, routeHash } from "./page";
import { NS, VERSION } from "@genui/bridge";

const comps = [
  { name: "Map", group: "Media", signature: "Map(places): a map", examples: ["Map"] },
  { name: "Card", group: "Layout", signature: "Card(title, children)", examples: ["Hello"] },
];

describe("page routes", () => {
  it("parses and builds deep links", () => {
    expect(parseRoute("#ui-gallery/Map")).toEqual({ tab: "gallery", component: "Map" });
    expect(parseRoute("#ui-playground")).toEqual({ tab: "playground" });
    expect(parseRoute("")).toEqual({ tab: "gallery", component: null });
    expect(routeHash({ tab: "gallery", component: "Map" })).toBe("#ui-gallery/Map");
    expect(routeHash({ tab: "playground" })).toBe("#ui-playground");
    expect(parseRoute("#ui-usage")).toEqual({ tab: "usage" });
    expect(routeHash({ tab: "usage" })).toBe("#ui-usage");
  });
  it("filters by search and group", () => {
    expect(filterComponents(comps, "map", null).map((c) => c.name)).toEqual(["Map"]);
    expect(filterComponents(comps, "", "Layout").map((c) => c.name)).toEqual(["Card"]);
    expect(filterComponents(comps, "children", null).map((c) => c.name)).toEqual(["Card"]);
    expect(fenced(" X ")).toBe("```ui\nX\n```");
    expect(fenced("<html>", true)).toBe("```app\n<html>\n```");
  });
});

describe("mountPage", () => {
  it("asks the server for gallery and settings over the bridge and renders the deep-linked component", async () => {
    location.hash = "#ui-gallery/Card";
    const sent: Array<Record<string, unknown>> = [];
    let deliver: (p: unknown) => void = () => {};
    const el = document.createElement("div");
    document.body.appendChild(el);
    const dispose = mountPage(el, {
      send: (p) => {
        const m = p as Record<string, unknown>;
        sent.push(m);
        const data = m.op === "gallery" ? { groups: ["Layout", "Media"], components: comps, examples: { Hello: 'Text("hello page")', Map: "Text(\"m\")" } } : m.op === "settings" ? { instructions: "command", animations: false } : null;
        queueMicrotask(() => deliver({ ns: NS, v: VERSION, id: m.id, ok: true, data }));
      },
      onData: (h) => ((deliver = h), () => {}),
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(sent.map((m) => m.op)).toEqual(expect.arrayContaining(["gallery", "settings"]));
    const text = el.shadowRoot!.textContent!;
    expect(text).toContain("Card(title, children)");
    expect(text).toContain("Instructions: command");
    expect(text).toContain("Animations: off");
    dispose();
    el.remove();
  });
});
