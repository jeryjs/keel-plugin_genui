// @vitest-environment happy-dom
// The media group (a lazy chunk): gallery examples render, web lookups go through the bridge's
// web.* tools, and a switched-off setting shows "web lookups are off" instead of fetching.
import { describe, expect, it, vi } from "vitest";
import { renderBlock } from "./block";
import { browserAdapter, type BlockData } from "./host";
import { settled } from "./widgets.test";
import { fitView, groupByDay, project, readPlaces, visibleTiles } from "./components/media/map-math";
import { hotspotPoints } from "./components/media/pictures";

const FILES = import.meta.glob<string>("../../../gallery/*.ui", { query: "?raw", import: "default", eager: true });
const read = (name: string): string => Object.entries(FILES).find(([path]) => path.endsWith("/" + name + ".ui"))![1];

const PIXEL = "data:image/png;base64,iVBORw0KGgo=";
function fakeData(off = false): BlockData & { calls: string[] } {
  const calls: string[] = [];
  const query = vi.fn(async (tool: string, args: unknown) => {
    calls.push(tool);
    if (off) throw new Error("web lookups are off");
    const a = args as Record<string, unknown>;
    switch (tool) {
      case "web.search": return { url: "https://upload.wikimedia.org/x/" + encodeURIComponent(String(a.query)) + ".jpg", width: 960, height: 640, title: "T", creator: "Ana", license: "CC BY 4.0", licenseUrl: null, sourceUrl: "https://commons.wikimedia.org/wiki/File:T.jpg" };
      case "web.photo": return null;
      case "web.geocode": return { lat: 38.7 + calls.length / 1000, lng: -9.14 };
      case "web.tile":
      case "web.image": return PIXEL;
      default: throw new Error("unexpected " + tool);
    }
  });
  return { calls, query, mutate: query, read: async () => ({ ok: false, error: "no" }) } as never;
}
const render = (code: string, data: BlockData | null) => renderBlock(code, undefined, browserAdapter({ data })).shadowRoot!;
const until = async (root: ShadowRoot, test: () => boolean) => {
  for (let i = 0; i < 100 && !test(); i++) await new Promise((r) => setTimeout(r, 20));
};

describe("media group", () => {
  for (const name of ["Gallery", "Gallery-links", "Gallery-strip", "Hotspots", "Hotspots-photo", "ImageSearch", "ImageSearch-aspects", "Map", "Map-city", "Map-trip"]) {
    it(name, async () => {
      const root = render(read(name), fakeData());
      await settled(root);
      expect(root.querySelector(".g-err")?.textContent ?? null).toBeNull();
      expect(root.innerHTML).not.toContain("is not available yet");
      expect(root.querySelector(".m-col")).not.toBeNull();
    });
  }
  it("ImageSearch shows the server's photo with its credit", async () => {
    const data = fakeData();
    const root = render(`ImageSearch("unique media test query")`, data);
    await settled(root);
    await until(root, () => root.querySelector(".m-frame img") !== null);
    expect(root.querySelector(".m-frame img")!.getAttribute("src")).toBe(PIXEL);
    expect(root.querySelector(".m-credit")!.textContent).toContain("Ana");
    expect(data.calls).toEqual(["web.search", "web.image"]);
  });
  it("Map geocodes names and draws tiles and pins", async () => {
    const data = fakeData();
    const root = render(`Map([{name: "Belém Tower"}, {name: "Alfama", lat: 38.71, lng: -9.13}], route: true)`, data);
    await settled(root);
    await until(root, () => root.querySelectorAll(".m-mark").length === 2);
    expect(root.querySelectorAll(".m-mark").length).toBe(2);
    expect(data.calls).toContain("web.geocode");
    await until(root, () => root.querySelector("img.m-tile") !== null);
    expect(root.querySelector("img.m-tile")).not.toBeNull();
    expect(root.textContent).toContain("OpenStreetMap");
  });
  it("says web lookups are off when the setting is off", async () => {
    for (const code of [`ImageSearch("tram")`, `Map([{name: "Lisbon"}])`]) {
      const root = render(code, fakeData(true));
      await settled(root);
      await until(root, () => /web lookups are off/i.test(root.textContent ?? ""));
      expect(root.textContent).toMatch(/web lookups are off/i);
    }
  });
  it("says lookups are off, not 'Not found', when some places carry coordinates", async () => {
    const root = render(`Map([{name: "Belém Tower"}, {name: "Cascais", lat: 38.6979, lng: -9.4215}])`, fakeData(true));
    await settled(root);
    await until(root, () => /web lookups are off/i.test(root.textContent ?? ""));
    expect(root.textContent).toMatch(/web lookups are off.*Belém Tower/i);
    expect(root.textContent).not.toContain("Not found");
  });
  it("Hotspots pins open their row", async () => {
    const root = render(`Hotspots("https://example.com/a.png", [{x: 20, y: 30, title: "Hinge", text: "Oil yearly"}])`, null);
    await settled(root);
    (root.querySelector(".m-pin") as HTMLButtonElement).click();
    await until(root, () => (root.textContent ?? "").includes("Oil yearly"));
    expect(root.textContent).toContain("Oil yearly");
  });
});

describe("map math", () => {
  it("projects, fits and tiles", () => {
    expect(project(0, 0)).toEqual({ x: 0.5, y: 0.5 });
    const size = { width: 512, height: 256 };
    const view = fitView([project(38.7, -9.2), project(41.1, -8.6)], size, 20, 15);
    expect(view.zoom).toBeGreaterThan(5);
    expect(visibleTiles(view, size).length).toBeGreaterThan(1);
  });
  it("reads places and groups them by day", () => {
    const places = readPlaces([{ name: "A", day: 1 }, "B", { name: "C", day: "Sat" }, { name: "D", lat: 99, lng: 0 }, ""]);
    expect(places.map((p) => p?.day ?? null)).toEqual(["Day 1", "Day 1", "Sat", "Sat", null]);
    expect(places[3]!.given).toBeNull();
    expect(groupByDay(places)).toEqual([{ label: "Day 1", places: [0, 1] }, { label: "Sat", places: [2, 3] }]);
  });
  it("keeps hotspot points in range", () => {
    expect(hotspotPoints([{ x: 120, y: -5, title: "a" }, { x: 1, title: "no y" }])).toEqual([{ n: 1, x: 100, y: 0, title: "a", text: null }]);
  });
});
