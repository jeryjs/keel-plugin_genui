// Ported from ComicBit/bb-plugin-genui (Apache-2.0), modified: web/commons.ts, web/geocode.ts, web/lookups.ts.
// Everything blocks fetch from the web, run here on the plugin server behind the
// `webLookups` setting: photo search (Wikimedia Commons), Wikipedia lead photos,
// place names to coordinates (Photon), OpenStreetMap tiles and the Commons photos
// themselves. The setting is a real switch, model-written URLs never make the
// user's browser call arbitrary hosts, and one in-memory cache serves every block.
// Results are values; nothing here throws to the caller.

export interface WebFetchResponse {
  ok: boolean;
  status: number;
  statusText: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
  arrayBuffer?(): Promise<ArrayBuffer>;
}
export type WebFetch = (url: string, init?: { method?: string; headers?: Record<string, string>; timeoutMs?: number }) => Promise<WebFetchResponse>;

export interface FoundImage {
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly title: string;
  readonly creator: string;
  readonly license: string;
  readonly licenseUrl: string | null;
  readonly sourceUrl: string;
}
export interface WikiPhoto extends FoundImage {
  readonly articleUrl: string;
}
export interface Located {
  readonly lat: number;
  readonly lng: number;
}

export const OFF_ERROR = "web lookups are off";
export class WebOffError extends Error {
  constructor() {
    super(OFF_ERROR);
  }
}

const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
/** Chat column width on a 2× screen; keeps a proxied photo well under the reply cap. */
export const THUMB_WIDTH = 960;
const CARD_WIDTH = 500;
const CANDIDATES = 12;
const MIN_WIDTH = 480;
const USER_AGENT = "keel-genui/0.1 (Generative UI plugin for Keel; https://github.com/ComicBit/bb-plugin-genui)";

function record(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Plain text from an extmetadata HTML fragment (artist links, spans). */
function plain(html: unknown): string {
  if (typeof html !== "string") return "";
  const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => entities[name] ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function metadata(fields: Readonly<Record<string, unknown>>, name: string): string {
  return plain(record(fields[name]).value);
}

function https(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value, "https://commons.wikimedia.org");
    for (const key of [...url.searchParams.keys()]) if (key.startsWith("utm_")) url.searchParams.delete(key);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/** The Commons search for `query`: bitmap files only, with the metadata a credit needs. */
export function searchUrl(query: string): string {
  const params = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", generator: "search",
    gsrsearch: `${query} filetype:bitmap`, gsrnamespace: "6", gsrlimit: String(CANDIDATES),
    prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: String(THUMB_WIDTH),
    iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl|ObjectName", maxlag: "5",
  });
  return `${COMMONS_API}?${params}`;
}

/** The best photo in a search response: the first wide-enough JPEG in search order, else the first fit. */
export function pickImage(response: unknown): FoundImage | null {
  const pages = record(record(response).query).pages;
  if (!Array.isArray(pages)) return null;
  const candidates = pages
    .map(record)
    .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
    .flatMap((page): (FoundImage & { mime: string })[] => {
      const info = record(Array.isArray(page.imageinfo) ? page.imageinfo[0] : undefined);
      const mime = typeof info.mime === "string" ? info.mime : "";
      const width = Number(info.width);
      const height = Number(info.height);
      const url = https(info.thumburl) ?? https(info.url);
      const sourceUrl = https(info.descriptionurl);
      if (url === null || sourceUrl === null || !Number.isFinite(width) || !Number.isFinite(height)) return [];
      if (width < MIN_WIDTH || height < MIN_WIDTH * 0.5) return [];
      if (mime !== "image/jpeg" && mime !== "image/png" && mime !== "image/webp") return [];
      const fields = record(info.extmetadata);
      const fileTitle = typeof page.title === "string" ? page.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "") : "";
      const tw = Number(info.thumbwidth);
      const th = Number(info.thumbheight);
      const scaled = Number.isFinite(tw) && Number.isFinite(th) && tw > 0;
      return [{
        mime, url,
        width: scaled ? tw : width,
        height: scaled ? th : height,
        title: (metadata(fields, "ObjectName") || fileTitle).slice(0, 200),
        creator: (metadata(fields, "Artist") || "Unknown author").slice(0, 120),
        license: metadata(fields, "LicenseShortName") || "See source page",
        licenseUrl: https(record(fields.LicenseUrl).value),
        sourceUrl,
      }];
    });
  const chosen = candidates.find((c) => c.mime === "image/jpeg") ?? candidates[0];
  if (chosen === undefined) return null;
  const { mime: _mime, ...image } = chosen;
  return image;
}

const ORIGINAL_HOSTS = new Set(["upload.wikimedia.org"]);
const RENDITION_HOSTS = new Set(["upload.wikimedia.org", "thumb.wikimedia.org"]);

/** The REST page summary of an English Wikipedia article. */
export function summaryUrl(title: string): string {
  return `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.trim().replace(/ /g, "_"))}`;
}

/** The Commons file name a Wikimedia media URL serves; null for other hosts and wiki-local files. */
function commonsFile(value: unknown, hosts: ReadonlySet<string>): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !hosts.has(url.hostname)) return null;
    const match = /^\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)(?:\/[^/]+)?$/.exec(url.pathname);
    return match === null ? null : decodeURIComponent(match[1]!).replace(/ /g, "_");
  } catch {
    return null;
  }
}

/** The Commons file an article summary leads with; null when it has none we can credit. */
export function leadFile(summary: unknown): { readonly file: string; readonly articleUrl: string } | null {
  const page = record(summary);
  if (page.type === "disambiguation") return null;
  const file = commonsFile(record(page.originalimage).source, RENDITION_HOSTS);
  if (file === null || commonsFile(record(page.thumbnail).source, RENDITION_HOSTS) !== file) return null;
  const article = https(record(record(page.content_urls).desktop).page);
  if (article === null || new URL(article).hostname !== "en.wikipedia.org") return null;
  return { file, articleUrl: article };
}

export function fileInfoUrl(file: string): string {
  const params = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", titles: `File:${file}`,
    prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: String(CARD_WIDTH),
    iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl|ObjectName", maxlag: "5",
  });
  return `${COMMONS_API}?${params}`;
}

const REUSABLE = /^(?:CC0|CC[ -]|Public domain$)/i;

/** The credited photo for `lead.file`, or null unless that very file has an author and a reusable licence. */
export function pickWikiPhoto(response: unknown, lead: { readonly file: string; readonly articleUrl: string }): WikiPhoto | null {
  const pages = record(record(response).query).pages;
  const page = record(Array.isArray(pages) ? pages[0] : undefined);
  if (typeof page.title !== "string" || page.title.replace(/ /g, "_") !== `File:${lead.file}`) return null;
  const info = record(Array.isArray(page.imageinfo) ? page.imageinfo[0] : undefined);
  if (commonsFile(info.url, ORIGINAL_HOSTS) !== lead.file) return null;
  if (commonsFile(info.thumburl, RENDITION_HOSTS) !== lead.file) return null;
  const url = https(info.thumburl);
  const mime = typeof info.mime === "string" ? info.mime : "";
  if (url === null || !mime.startsWith("image/") || mime === "image/svg+xml") return null;
  const fields = record(info.extmetadata);
  const creator = metadata(fields, "Artist");
  const license = metadata(fields, "LicenseShortName");
  if (creator === "" || !REUSABLE.test(license)) return null;
  const width = Number(info.thumbwidth);
  const height = Number(info.thumbheight);
  if (!(width > 0 && height > 0)) return null;
  const described = https(info.descriptionurl);
  return {
    url, width, height,
    title: (metadata(fields, "ObjectName") || lead.file.replace(/_/g, " ").replace(/\.[a-z0-9]+$/i, "")).slice(0, 200),
    creator: creator.slice(0, 120),
    license,
    licenseUrl: https(record(fields.LicenseUrl).value),
    sourceUrl: described !== null && new URL(described).hostname === "commons.wikimedia.org" ? described : `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(lead.file)}`,
    articleUrl: lead.articleUrl,
  };
}

/** Photon (OpenStreetMap data, ODbL), not Nominatim: its policy forbids AI-generated use of the public API. */
export function geocodeUrl(name: string, near: Located | null): string {
  const params = new URLSearchParams({ q: name, limit: String(GEOCODE_CANDIDATES) });
  if (near !== null) {
    params.set("lat", near.lat.toFixed(3));
    params.set("lon", near.lng.toFixed(3));
    params.set("zoom", "8");
    params.set("location_bias_scale", "0.3");
  }
  return `https://photon.komoot.io/api/?${params}`;
}

/** Candidates asked of Photon: its top hit for a bare name is often a small namesake (Lisbon, Iowa). */
const GEOCODE_CANDIDATES = 10;
/** Settlement size, largest first; landmarks and streets keep Photon's order after them. */
const PLACE_RANK: Readonly<Record<string, number>> = { country: 0, state: 1, city: 2, town: 3, municipality: 3, village: 4, suburb: 5, hamlet: 6, locality: 7 };

/** Without a bias, prefer the largest settlement; with one, Photon's own order already favours the right area. */
export function pickLocation(response: unknown, biased = false): Located | null {
  const features = record(response).features;
  if (!Array.isArray(features) || features.length === 0) return null;
  const rank = (f: unknown): number => {
    const p = record(record(f).properties);
    return p.osm_key === "place" && typeof p.osm_value === "string" ? (PLACE_RANK[p.osm_value] ?? 8) : 9;
  };
  const ordered = biased ? features : features.map((f, i) => ({ f, i, r: rank(f) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.f);
  for (const feature of ordered) {
    const coords = record(record(feature).geometry).coordinates;
    if (!Array.isArray(coords)) continue;
    const [lng, lat] = coords;
    if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

export const MAX_TILE_ZOOM = 19;
/** Hosts web.image proxies: only where Commons serves photos, so a block can't make the server fetch anything else. */
const IMAGE_HOSTS = new Set(["upload.wikimedia.org"]);
const MAX_IMAGE_BYTES = 360 * 1024;

const DAY_MS = 86_400_000;
const FOUND_TTL_MS = 30 * DAY_MS;
const MISS_TTL_MS = DAY_MS;
/** OSM tile policy: keep tiles at least 7 days. */
const TILE_TTL_MS = 7 * DAY_MS;
const GEOCODE_SPACING_MS = 1_100;

/** A bounded in-memory cache with per-entry expiry; oldest entries go first. */
export class MemoryCache {
  private readonly entries = new Map<string, { value: unknown; expires: number; size: number }>();
  private bytes = 0;
  constructor(private readonly maxBytes: number, private readonly now: () => number = Date.now) {}
  get<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) return undefined;
    if (entry.expires <= this.now()) {
      this.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value as T;
  }
  set(key: string, value: unknown, ttlMs: number, size = 256): void {
    this.delete(key);
    this.entries.set(key, { value, expires: this.now() + ttlMs, size });
    this.bytes += size;
    while (this.bytes > this.maxBytes && this.entries.size > 1) this.delete(this.entries.keys().next().value as string);
  }
  get size(): number {
    return this.entries.size;
  }
  private delete(key: string): void {
    const entry = this.entries.get(key);
    if (entry === undefined) return;
    this.bytes -= entry.size;
    this.entries.delete(key);
  }
}

function normalize(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function sniff(bytes: Uint8Array): string | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "image/gif";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45) return "image/webp";
  return null;
}

export interface WebLookups {
  search(query: string): Promise<FoundImage>;
  photo(title: string): Promise<WikiPhoto | null>;
  geocode(name: string, near: Located | null): Promise<Located>;
  tile(z: number, x: number, y: number): Promise<string>;
  image(url: string): Promise<string>;
}

export interface WebOptions {
  readonly fetch: WebFetch;
  /** Read on every call, so the setting applies without a reload. */
  readonly enabled: () => boolean;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

/** The lookups with one shared cache; throws WebOffError when the setting is off. */
export function createWebLookups(options: WebOptions): WebLookups {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const cache = new MemoryCache(32 * 1024 * 1024, now);
  const inFlight = new Map<string, Promise<unknown>>();
  let nextGeocodeAt = 0;

  function once<T>(key: string, task: () => Promise<T>): Promise<T> {
    if (!options.enabled()) return Promise.reject(new WebOffError());
    const hit = cache.get<{ v: T }>(key);
    if (hit !== undefined) return Promise.resolve(hit.v);
    const running = inFlight.get(key);
    if (running !== undefined) return running as Promise<T>;
    const started = task().finally(() => inFlight.delete(key));
    inFlight.set(key, started);
    return started;
  }

  async function get(url: string, accept: string): Promise<WebFetchResponse> {
    const response = await options.fetch(url, { headers: { accept, "user-agent": USER_AGENT }, timeoutMs: 10_000 });
    return response;
  }

  async function json(url: string): Promise<{ status: number; body: unknown }> {
    const response = await get(url, "application/json");
    if (!response.ok) return { status: response.status, body: null };
    try {
      return { status: response.status, body: JSON.parse(await response.text()) as unknown };
    } catch {
      throw new Error(`${new URL(url).hostname} returned invalid JSON`);
    }
  }

  async function binary(url: string, maxBytes: number): Promise<string> {
    const response = await get(url, "image/avif,image/webp,image/png,image/jpeg,image/gif");
    if (!response.ok) throw new Error(`${new URL(url).hostname}: HTTP ${response.status}`);
    if (response.arrayBuffer === undefined) throw new Error("this host can't fetch binary data");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw new Error("image too large");
    const mime = sniff(bytes);
    if (mime === null) throw new Error("not a png, jpeg, gif or webp image");
    return `data:${mime};base64,${base64(bytes)}`;
  }

  return {
    search(query) {
      const key = normalize(query);
      if (key === "") return Promise.reject(new Error("the search is empty"));
      return once(`search:${key}`, async () => {
        const { status, body } = await json(searchUrl(key));
        if (body === null) throw new Error(`Wikimedia Commons: HTTP ${status}`);
        const found = pickImage(body);
        if (found === null) {
          cache.set(`miss:${key}`, true, MISS_TTL_MS);
          throw new Error(`no photo found for “${query.trim()}”`);
        }
        cache.set(`search:${key}`, { v: found }, FOUND_TTL_MS);
        return found;
      });
    },
    photo(title) {
      const key = title.trim().replace(/\s+/g, " ");
      if (key === "") return Promise.resolve(null);
      return once(`photo:${key}`, async () => {
        const summary = await json(summaryUrl(key));
        let photo: WikiPhoto | null = null;
        if (summary.body !== null) {
          const lead = leadFile(summary.body);
          if (lead !== null) {
            const info = await json(fileInfoUrl(lead.file));
            if (info.body === null) throw new Error(`Wikimedia Commons: HTTP ${info.status}`);
            photo = pickWikiPhoto(info.body, lead);
          }
        } else if (summary.status !== 404) throw new Error(`Wikipedia: HTTP ${summary.status}`);
        cache.set(`photo:${key}`, { v: photo }, photo === null ? MISS_TTL_MS : FOUND_TTL_MS);
        return photo;
      });
    },
    geocode(name, near) {
      const bias = near === null ? "" : `${near.lat.toFixed(1)},${near.lng.toFixed(1)}`;
      const key = `geo:${normalize(name)}|${bias}`;
      if (normalize(name) === "") return Promise.reject(new Error("the place has no name"));
      return once(key, async () => {
        // Photon is fair-use: one request a second, queued in arrival order.
        const at = Math.max(now(), nextGeocodeAt);
        nextGeocodeAt = at + GEOCODE_SPACING_MS;
        if (at > now()) await sleep(at - now());
        const { status, body } = await json(geocodeUrl(name.trim(), near));
        if (body === null) throw new Error(`Photon: HTTP ${status}`);
        const found = pickLocation(body, near !== null);
        if (found === null) throw new Error(`couldn't find “${name.trim()}” on the map`);
        cache.set(key, { v: found }, FOUND_TTL_MS);
        return found;
      });
    },
    tile(z, x, y) {
      if (![z, x, y].every(Number.isInteger) || z < 0 || z > MAX_TILE_ZOOM || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) {
        return Promise.reject(new Error(`no tile ${z}/${x}/${y}`));
      }
      const key = `tile:${z}/${x}/${y}`;
      return once(key, async () => {
        const url = await binary(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`, 256 * 1024);
        cache.set(key, { v: url }, TILE_TTL_MS, url.length);
        return url;
      });
    },
    image(input) {
      let url: URL;
      try {
        url = new URL(input);
      } catch {
        return Promise.reject(new Error("not a valid URL"));
      }
      if (url.protocol !== "https:" || !IMAGE_HOSTS.has(url.hostname)) return Promise.reject(new Error(`web.image only loads photos from ${[...IMAGE_HOSTS].join(", ")}`));
      const key = `img:${url.href}`;
      return once(key, async () => {
        const data = await binary(url.href, MAX_IMAGE_BYTES);
        cache.set(key, { v: data }, TILE_TTL_MS, data.length);
        return data;
      });
    },
  };
}