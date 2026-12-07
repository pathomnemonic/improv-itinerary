// OpenFreeMap (vector tiles) for the day map and for offline packs.
//
// OpenFreeMap's terms allow user started offline downloads (a few thousand
// tiles, about 50 MB, a handful of parallel requests) and commercial use with
// no key, so it is the one free source an offline pack may download from. The
// map is drawn by MapLibre from the "liberty" style.
//
// Everything the map fetches goes through one custom protocol, "ofm://", so
// that (a) tiles come from the device when the traveler is offline and the trip
// has a pack, and are never blended with live ones; and (b) the style's fonts
// and sprites are kept in Cache Storage, which is what lets the map draw labels
// with no signal. Pure functions are exported for tests; the fetching ones
// take a fetch so tests fake the network.

export const OFM_BASE = 'https://tiles.openfreemap.org/';
export const OFM_STYLE_URL = OFM_BASE + 'styles/liberty';
export const OFM_TILEJSON_URL = OFM_BASE + 'planet';
export const OFM_MAX_ZOOM = 14;
/** Plain credit for packs and lists; the map shows the linked form. */
export const OFM_CREDIT = 'OpenFreeMap, OpenMapTiles, data from OpenStreetMap contributors';
export const OFM_ATTRIBUTION_HTML =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
  '&copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ' +
  'data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
export const OFM_CACHE = 'improv-ofm-v1';

export type OfmFetch = (url: string) => Promise<{ ok: boolean; arrayBuffer: () => Promise<ArrayBuffer> }>;

interface CacheLike {
  match(url: string): Promise<{ arrayBuffer: () => Promise<ArrayBuffer> } | undefined>;
  put(url: string, res: Response): Promise<void>;
}

async function openCache(): Promise<CacheLike | null> {
  try {
    const c = (globalThis as { caches?: { open(n: string): Promise<CacheLike> } }).caches;
    return c ? await c.open(OFM_CACHE) : null;
  } catch {
    return null;
  }
}

/**
 * Bytes for a url. mode "network-first" (style, tilejson: new versions win while
 * online) or "cache-first" (fonts, sprites: they never change under a name).
 * A good network answer is stored. Null when neither has it.
 */
export async function fetchKept(
  url: string,
  mode: 'network-first' | 'cache-first',
  fetchFn: OfmFetch = (u) => fetch(u),
): Promise<ArrayBuffer | null> {
  const cache = await openCache();
  const fromCache = async (): Promise<ArrayBuffer | null> => {
    try {
      const hit = cache ? await cache.match(url) : undefined;
      return hit ? await hit.arrayBuffer() : null;
    } catch {
      return null;
    }
  };
  if (mode === 'cache-first') {
    const hit = await fromCache();
    if (hit) return hit;
  }
  try {
    const res = await fetchFn(url);
    if (res.ok) {
      const bytes = await res.arrayBuffer();
      if (cache) {
        try {
          await cache.put(url, new Response(bytes.slice(0)));
        } catch {
          // Not kept: the next offline start simply lacks it.
        }
      }
      return bytes;
    }
  } catch {
    // Offline or blocked: fall through to what is kept.
  }
  return mode === 'network-first' ? fromCache() : null;
}

let tileTemplate: string | null = null;

/** The versioned tile template from the tilejson (the planet build date is in its path). */
export async function resolveTileTemplate(fetchFn?: OfmFetch): Promise<string | null> {
  const bytes = await fetchKept(OFM_TILEJSON_URL, 'network-first', fetchFn);
  if (!bytes) return tileTemplate;
  try {
    const json = JSON.parse(new TextDecoder().decode(bytes)) as { tiles?: unknown };
    const t = Array.isArray(json.tiles) && typeof json.tiles[0] === 'string' ? (json.tiles[0] as string) : null;
    if (t && t.startsWith(OFM_BASE) && /\{z\}/.test(t) && /\{x\}/.test(t) && /\{y\}/.test(t)) tileTemplate = t;
  } catch {
    // keep what we had
  }
  return tileTemplate;
}

export function currentTileTemplate(): string | null {
  return tileTemplate;
}

interface StyleLike {
  sources?: Record<string, { type?: string; url?: string; tiles?: string[]; maxzoom?: number; attribution?: string }>;
  glyphs?: string;
  sprite?: string;
  layers?: Array<{ layout?: Record<string, unknown> }>;
  [k: string]: unknown;
}

/** Point every request the style makes at the ofm:// protocol. Pure. */
export function rewriteStyle(style: StyleLike): StyleLike {
  const out: StyleLike = JSON.parse(JSON.stringify(style));
  for (const src of Object.values(out.sources ?? {})) {
    if (src.type === 'vector') {
      delete src.url;
      src.tiles = ['ofm://t/{z}/{x}/{y}'];
      src.maxzoom = OFM_MAX_ZOOM;
      src.attribution = OFM_ATTRIBUTION_HTML;
    }
  }
  const rel = (u: string | undefined): string | undefined => (u && u.startsWith(OFM_BASE) ? 'ofm://a/' + u.slice(OFM_BASE.length) : u);
  out.glyphs = rel(out.glyphs);
  out.sprite = rel(out.sprite);
  return out;
}

/** Fetch the style (kept for offline) and return it rewritten, or null when there is none. */
export async function loadStyle(fetchFn?: OfmFetch): Promise<StyleLike | null> {
  await resolveTileTemplate(fetchFn);
  const bytes = await fetchKept(OFM_STYLE_URL, 'network-first', fetchFn);
  if (!bytes) return null;
  try {
    return rewriteStyle(JSON.parse(new TextDecoder().decode(bytes)) as StyleLike);
  } catch {
    return null;
  }
}

/** Font stacks a style asks for, read from plain text-font lists. */
export function fontStacks(style: StyleLike): string[] {
  const found = new Set<string>();
  const text = JSON.stringify(style.layers ?? []);
  for (const m of text.matchAll(/"text-font":(\[[^\[\]]*\])/g)) {
    try {
      const arr = JSON.parse(m[1]) as unknown[];
      if (arr.every((x) => typeof x === 'string')) found.add((arr as string[]).join(','));
    } catch {
      // skip
    }
  }
  return [...found];
}

/**
 * Keep the style's fonts (Latin ranges) and sprites on the device so a pack's
 * map can label things offline. Run when the traveler starts a pack download.
 * Returns how many files are now kept.
 */
export async function warmAssets(fetchFn?: OfmFetch): Promise<number> {
  const bytes = await fetchKept(OFM_STYLE_URL, 'network-first', fetchFn);
  if (!bytes) return 0;
  let style: StyleLike;
  try {
    style = JSON.parse(new TextDecoder().decode(bytes)) as StyleLike;
  } catch {
    return 0;
  }
  const urls: string[] = [];
  if (style.glyphs) {
    for (const stack of fontStacks(style)) {
      for (const range of ['0-255', '256-511']) {
        urls.push(style.glyphs.replace('{fontstack}', encodeURIComponent(stack)).replace('{range}', range));
      }
    }
  }
  if (style.sprite) for (const s of ['.json', '.png', '@2x.json', '@2x.png']) urls.push(style.sprite + s);
  let kept = 0;
  for (const u of urls) if (u.startsWith(OFM_BASE) && (await fetchKept(u, 'cache-first', fetchFn))) kept++;
  return kept;
}

/** The real address behind an ofm:// asset request, or null if it is not ours. */
export function assetUrl(protocolUrl: string): string | null {
  const m = /^ofm:\/\/a\/(.+)$/.exec(protocolUrl);
  if (!m) return null;
  const path = m[1];
  if (path.includes('..') || path.startsWith('/')) return null;
  return OFM_BASE + path;
}

export interface TileRequest {
  z: number;
  x: number;
  y: number;
}

export function parseTileUrl(protocolUrl: string): TileRequest | null {
  const m = /^ofm:\/\/t\/(\d+)\/(\d+)\/(\d+)$/.exec(protocolUrl);
  if (!m) return null;
  return { z: Number(m[1]), x: Number(m[2]), y: Number(m[3]) };
}

export interface ProtocolHost {
  /** True when the whole map must come from the device. */
  offline: () => boolean;
  /** A tile held in the trip's pack, or null. */
  packTile: (z: number, x: number, y: number) => Uint8Array | null;
  fetchFn?: OfmFetch;
}

/**
 * The ofm:// request handler MapLibre calls. Returns {data} like any custom
 * protocol; throws for a tile that is not available, which MapLibre draws as
 * blank. Offline never touches the network and online never touches the pack.
 */
export function makeProtocol(host: ProtocolHost) {
  return async (params: { url: string; type?: string }): Promise<{ data: unknown }> => {
    const t = parseTileUrl(params.url);
    if (t) {
      if (host.offline()) {
        const bytes = host.packTile(t.z, t.x, t.y);
        if (!bytes) throw new Error('tile not in the offline pack');
        return { data: bytes.slice().buffer };
      }
      const template = tileTemplate ?? (await resolveTileTemplate(host.fetchFn));
      if (!template) throw new Error('no tile source');
      const url = template.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y));
      const res = await (host.fetchFn ?? ((u) => fetch(u)))(url);
      if (!res.ok) throw new Error('tile ' + t.z + '/' + t.x + '/' + t.y + ' unavailable');
      return { data: await res.arrayBuffer() };
    }
    const real = assetUrl(params.url);
    if (!real) throw new Error('unsupported request');
    const bytes = await fetchKept(real, 'cache-first', host.fetchFn);
    if (!bytes) throw new Error('asset unavailable');
    if (params.type === 'json') return { data: JSON.parse(new TextDecoder().decode(bytes)) };
    return { data: bytes };
  };
}
