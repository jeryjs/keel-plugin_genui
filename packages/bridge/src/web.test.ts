// Web lookups (server side): parsing, the webLookups switch, caching and the host allowlist.
import { describe, expect, it, vi } from "vitest";
import { createWebLookups, geocodeUrl, leadFile, MemoryCache, pickImage, pickLocation, searchUrl, type WebFetch } from "./web";
import { handle, isReadOnly } from "./server";
import { NS, VERSION } from "./protocol";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
function reply(body: unknown, status = 200): Awaited<ReturnType<WebFetch>> {
  return {
    ok: status < 400, status, statusText: "", headers: { get: () => "application/json" },
    text: async () => JSON.stringify(body),
    arrayBuffer: async () => PNG.buffer.slice(0) as ArrayBuffer,
  };
}
const commons = { query: { pages: [
  { index: 2, title: "File:B.png", imageinfo: [{ mime: "image/png", width: 900, height: 600, thumburl: "https://upload.wikimedia.org/b.png", descriptionurl: "https://commons.wikimedia.org/wiki/File:B.png", extmetadata: {} }] },
  { index: 1, title: "File:Small.jpg", imageinfo: [{ mime: "image/jpeg", width: 100, height: 100, url: "https://upload.wikimedia.org/s.jpg", descriptionurl: "https://commons.wikimedia.org/wiki/File:S.jpg" }] },
  { index: 3, title: "File:Tram 28.jpg", imageinfo: [{ mime: "image/jpeg", width: 2000, height: 1500, thumburl: "https://upload.wikimedia.org/t.jpg?utm_source=x", thumbwidth: 960, thumbheight: 720, descriptionurl: "https://commons.wikimedia.org/wiki/File:Tram_28.jpg", extmetadata: { Artist: { value: "<a href='x'>Ana</a>" }, LicenseShortName: { value: "CC BY-SA 4.0" } } }] },
] } };

describe("web parsing", () => {
  it("picks the first wide JPEG and credits it", () => {
    expect(pickImage(commons)).toEqual({ url: "https://upload.wikimedia.org/t.jpg", width: 960, height: 720, title: "Tram 28", creator: "Ana", license: "CC BY-SA 4.0", licenseUrl: null, sourceUrl: "https://commons.wikimedia.org/wiki/File:Tram_28.jpg" });
    expect(pickImage({})).toBeNull();
  });
  it("builds requests and reads Photon", () => {
    expect(searchUrl("lisbon tram")).toContain("gsrsearch=lisbon+tram+filetype%3Abitmap");
    expect(geocodeUrl("Belém", { lat: 38.7, lng: -9.2 })).toContain("location_bias_scale=0.3");
    expect(pickLocation({ features: [{ geometry: { coordinates: [-9.2, 38.7] } }] })).toEqual({ lat: 38.7, lng: -9.2 });
    expect(pickLocation({ features: [] })).toBeNull();
  });
  it("refuses disambiguation and wiki-local lead images", () => {
    expect(leadFile({ type: "disambiguation" })).toBeNull();
    expect(leadFile({ originalimage: { source: "https://upload.wikimedia.org/wikipedia/en/a/ab/X.jpg" }, thumbnail: { source: "https://upload.wikimedia.org/wikipedia/en/a/ab/X.jpg" } })).toBeNull();
  });
  it("evicts oldest entries past the byte budget", () => {
    const cache = new MemoryCache(10);
    cache.set("a", 1, 1000, 6);
    cache.set("b", 2, 1000, 6);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe(2);
  });
});

describe("web lookups", () => {
  it("caches a search and shares one in-flight fetch", async () => {
    const fetch = vi.fn<WebFetch>(async () => reply(commons));
    const web = createWebLookups({ fetch, enabled: () => true });
    const [a, b] = await Promise.all([web.search("Lisbon  Tram"), web.search("lisbon tram")]);
    expect(a).toEqual(b);
    await web.search("LISBON TRAM");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("is off when the setting is off, and fetches nothing", async () => {
    const fetch = vi.fn<WebFetch>(async () => reply(commons));
    const web = createWebLookups({ fetch, enabled: () => false });
    await expect(web.search("x")).rejects.toThrow("web lookups are off");
    await expect(web.tile(1, 0, 0)).rejects.toThrow("web lookups are off");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("spaces geocodes a second apart", async () => {
    let t = 0;
    const waits: number[] = [];
    const web = createWebLookups({ fetch: async () => reply({ features: [{ geometry: { coordinates: [1, 2] } }] }), enabled: () => true, now: () => t, sleep: async (ms) => void waits.push(ms) });
    await web.geocode("A", null);
    await web.geocode("B", null);
    expect(waits).toEqual([1100]);
  });
  it("serves tiles as data URLs and guards coordinates and image hosts", async () => {
    const fetch = vi.fn<WebFetch>(async () => reply(null));
    const web = createWebLookups({ fetch, enabled: () => true });
    expect(await web.tile(2, 1, 3)).toMatch(/^data:image\/png;base64,/);
    expect(fetch.mock.calls[0]![0]).toBe("https://tile.openstreetmap.org/2/1/3.png");
    await expect(web.tile(2, 4, 0)).rejects.toThrow("no tile");
    await expect(web.image("https://evil.example/x.png")).rejects.toThrow("only loads photos");
    await expect(web.image("http://upload.wikimedia.org/x.png")).rejects.toThrow("only loads photos");
  });
});

describe("web tools on the bridge", () => {
  it("are read-only and honour getSettings", async () => {
    expect(isReadOnly("web.search", {})).toBe(true);
    expect(isReadOnly("web.nope", {})).toBe(false);
    const host = { fetch: async () => reply(commons), getSettings: () => ({ webLookups: false }) } as never;
    const res = await handle(host, { ns: NS, v: VERSION, id: "w1", op: "query", tool: "web.search", args: { query: "tram" } });
    expect(res).toMatchObject({ ok: false, error: "web lookups are off" });
  });
});

describe("pickLocation ranking", () => {
  const place = (value: string, lng: number, lat: number) => ({ properties: { osm_key: "place", osm_value: value }, geometry: { coordinates: [lng, lat] } });
  const lisbon = { features: [place("town", -91.4, 41.9), place("village", -80.7, 40.8), place("city", -9.14, 38.72)] };
  it("prefers the largest settlement when unbiased", () => expect(pickLocation(lisbon)).toEqual({ lat: 38.72, lng: -9.14 }));
  it("keeps Photon's order when biased", () => expect(pickLocation(lisbon, true)).toEqual({ lat: 41.9, lng: -91.4 }));
  it("asks Photon for several candidates", () => expect(geocodeUrl("Lisbon", null)).toContain("limit=10"));
});
