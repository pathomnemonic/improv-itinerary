// OSRM backed travel time provider (UI-SPEC.md, "Stay longer and
// smart reflow", Providers: travel time starts on free sources, open
// map data and routing). Routes come from the public OSRM routing
// service over OpenStreetMap data; the routed duration it computes is
// the driving route time (the profile defaults to driving for every
// leg, so this is driving time, not walking, cycling or transit time).
// Nothing here estimates: any failure (network error,
// timeout, non OK response, a response with no route, an invalid
// duration) resolves to the seam's unknown (null), never a straight
// line or haversine substitute dressed up as travel time.
//
// The seam (services/travel-time.ts) speaks in free text place
// queries, which carry no coordinates, so this provider only answers
// when both ends resolve to catalog coordinates: an item or query is
// matched to a builder catalog place (src/data/places.ts) by the
// existing matching (full name, short name, or one of the place's own
// match needles, accent and case folded, city scoped when the city is
// known; an exact full name match also works with no city). A place
// whose catalog coordinates are null, and any text that matches no
// catalog place, has no coordinates: the provider is never consulted
// for it and the result is unknown, exactly as with no provider.
//
// Results are cached per coordinate pair for the session (the life of
// the provider instance), so a pair is routed at most once; a failure
// is held only for a short cooldown (see OsrmTravelTimeOptions) so an
// outage does not turn repeated asks into repeated requests.

import { itemCoords } from '../core/item-coords';
import type { Item } from '../core/types';
import {
  PLACE_CANDIDATES,
  candidatesForCity,
  type PlaceCandidate,
} from '../data/places';
import {
  isValidMinutes,
  normalizePlaceQuery,
  type TravelTimeProvider,
} from './travel-time';

export interface Coords {
  lat: number;
  lng: number;
}

/** The slice of fetch this provider needs. Injected so tests run a
 *  fake; the app passes the global fetch. */
export interface OsrmResponseLike {
  ok: boolean;
  status?: number;
  json(): Promise<unknown>;
}

export type OsrmFetch = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<OsrmResponseLike>;

export interface OsrmTravelTimeOptions {
  /** Routing service base, no trailing slash. */
  baseUrl?: string;
  /** OSRM routing profile. */
  profile?: string;
  /** A route request that takes longer than this is unknown. */
  timeoutMs?: number;
  /** How long a failed (null) route stays cached before the next
   *  ask retries: during an outage, a render loop re-asking the
   *  same pair gets the cached failure instead of one fresh
   *  request per render. */
  failureCooldownMs?: number;
}

// The default is the FOSSGIS routing server (routing.openstreetmap.de),
// which speaks the identical OSRM API and allows fair use with
// attribution; the OSRM project's own demo server (router.project-osrm.org)
// is for development and demonstration only and has no production standing.
// VITE_OSRM_URL can still point the app at a hosted or self hosted OSRM
// compatible router instead; see docs/launch-readiness.md.
export const OSRM_DEFAULT_BASE_URL: string =
  (import.meta.env?.VITE_OSRM_URL as string | undefined)?.trim() ||
  'https://routing.openstreetmap.de/routed-car';
export const OSRM_DEFAULT_TIMEOUT_MS = 5000;
export const OSRM_FAILURE_COOLDOWN_MS = 60_000;

/** Two points this close together can honestly snap to the same
 *  spot on the road network, so a zero duration between them is a
 *  real route time; a zero duration between points farther apart
 *  than this is a response with no usable route. */
export const OSRM_ZERO_ROUTE_MAX_DISTANCE_M = 100;

/** Great circle distance in meters between two coordinates. */
export function coordsDistanceM(a: Coords, b: Coords): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(s)));
}

function isValidCoords(value: Coords | null | undefined): value is Coords {
  return (
    !!value &&
    Number.isFinite(value.lat) &&
    Number.isFinite(value.lng) &&
    value.lat >= -90 &&
    value.lat <= 90 &&
    value.lng >= -180 &&
    value.lng <= 180
  );
}

function coordPairKey(from: Coords, to: Coords): string {
  return (
    from.lat.toFixed(6) + ',' + from.lng.toFixed(6) + '>' + to.lat.toFixed(6) + ',' + to.lng.toFixed(6)
  );
}

// ---------------------------------------------------------------------------
// Catalog coordinate resolution (existing matching, places.ts style)
// ---------------------------------------------------------------------------

// Accent and case folding, the same fold shortNameForTitle uses.
function foldForMatch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
}

function needlesOf(candidate: PlaceCandidate): string[] {
  return [candidate.name, candidate.shortName ?? '', ...(candidate.match ?? [])];
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
}

/** Whether `t` contains `n` at a word boundary: the characters
 *  immediately before and after the occurrence (when they exist) are
 *  not letters or digits. Required for short needles, so a needle
 *  like "m+" cannot match inside a longer word like "team+". */
function containsOnWordBoundary(t: string, n: string): boolean {
  let from = 0;
  for (;;) {
    const idx = t.indexOf(n, from);
    if (idx === -1) return false;
    const before = idx > 0 ? t[idx - 1] : undefined;
    const afterIdx = idx + n.length;
    const after = afterIdx < t.length ? t[afterIdx] : undefined;
    if (!isWordChar(before) && !isWordChar(after)) return true;
    from = idx + 1;
  }
}

function containsNeedle(t: string, n: string): boolean {
  if (n.length < 4) return containsOnWordBoundary(t, n);
  return t.includes(n);
}

/**
 * The catalog place a title names, or null. With a city, the city's
 * candidates are matched by name, short name, or match needle (the
 * shortNameForTitle rules); the longest folded needle wins, a tie
 * between distinct candidates is ambiguous and returns null, and a
 * needle under 4 characters must match on a word boundary. With no
 * city, only an exact full or short name match counts, so a fragment
 * can never pull in a far away place that happens to share words
 * with it.
 */
export function catalogCandidateForTitle(
  title: string,
  city?: string | null,
): PlaceCandidate | null {
  const t = foldForMatch(title ?? '');
  if (t === '') return null;
  if (city) {
    // Collect every match instead of returning the first in catalog
    // order: the candidate whose folded needle is longest wins, and
    // a tie between distinct candidates is ambiguous, so it resolves
    // to null rather than to whichever happens to be listed first.
    let bestScore = -1;
    let best: PlaceCandidate | null = null;
    let tied = false;
    for (const candidate of candidatesForCity(city)) {
      let candidateScore = -1;
      for (const needle of needlesOf(candidate)) {
        const n = foldForMatch(needle);
        if (n === '') continue;
        if (containsNeedle(t, n)) {
          candidateScore = Math.max(candidateScore, n.length);
        } else if (t.length >= 10 && n.includes(t)) {
          candidateScore = Math.max(candidateScore, t.length);
        }
      }
      if (candidateScore < 0) continue;
      if (candidateScore > bestScore) {
        bestScore = candidateScore;
        best = candidate;
        tied = false;
      } else if (candidateScore === bestScore) {
        tied = true;
      }
    }
    if (best) return tied ? null : best;
  }
  for (const candidate of PLACE_CANDIDATES) {
    if (foldForMatch(candidate.name) === t) return candidate;
    if (candidate.shortName && foldForMatch(candidate.shortName) === t) return candidate;
  }
  return null;
}

/** Catalog coordinates for a title, or null when the title matches no
 *  catalog place or the place carries no coordinates. */
export function catalogCoordsForTitle(
  title: string,
  city?: string | null,
): Coords | null {
  const candidate = catalogCandidateForTitle(title, city);
  if (!candidate || candidate.lat === null || candidate.lng === null) return null;
  const coords = { lat: candidate.lat, lng: candidate.lng };
  return isValidCoords(coords) ? coords : null;
}

/** Catalog coordinates for an item, matched on its title (the same
 *  text placeQueryFor falls back to for non booking items). Booking
 *  addresses and airport codes are not catalog places, so items that
 *  only name those resolve to null and stay unknown. */
export function catalogCoordsForItem(item: Item, city?: string | null): Coords | null {
  return itemCoords(item) ?? catalogCoordsForTitle(item.title, city);
}

// ---------------------------------------------------------------------------
// OSRM routing
// ---------------------------------------------------------------------------

/**
 * Routed minutes between two coordinates from OSRM, or null when the
 * route cannot be computed. Cached per coordinate pair for the life
 * of the instance; concurrent calls for one pair share one request.
 */
export class OsrmRouter {
  private readonly fetchFn: OsrmFetch;
  private readonly baseUrl: string;
  private readonly profile: string;
  private readonly timeoutMs: number;
  private readonly failureCooldownMs: number;
  private readonly cache = new Map<string, Promise<number | null>>();

  constructor(fetchFn: OsrmFetch, options: OsrmTravelTimeOptions = {}) {
    if (typeof fetchFn !== 'function') {
      throw new TypeError('OsrmRouter needs a fetch function');
    }
    this.fetchFn = fetchFn;
    this.baseUrl = (options.baseUrl ?? OSRM_DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.profile = options.profile ?? 'driving';
    this.timeoutMs =
      options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? options.timeoutMs
        : OSRM_DEFAULT_TIMEOUT_MS;
    this.failureCooldownMs =
      options.failureCooldownMs !== undefined &&
      Number.isFinite(options.failureCooldownMs) &&
      options.failureCooldownMs >= 0
        ? options.failureCooldownMs
        : OSRM_FAILURE_COOLDOWN_MS;
  }

  get cacheSize(): number {
    return this.cache.size;
  }

  routeUrl(from: Coords, to: Coords): string {
    return (
      this.baseUrl +
      '/route/v1/' +
      this.profile +
      '/' +
      from.lng +
      ',' +
      from.lat +
      ';' +
      to.lng +
      ',' +
      to.lat +
      '?overview=false'
    );
  }

  async minutesBetweenCoords(
    from: Coords | null | undefined,
    to: Coords | null | undefined,
  ): Promise<number | null> {
    if (!isValidCoords(from) || !isValidCoords(to)) return null;
    const key = coordPairKey(from, to);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const pending = this.fetchRoute(from, to);
    this.cache.set(key, pending);
    void pending.then((v) => {
      if (v !== null || this.cache.get(key) !== pending) return;
      // A failure is not cached forever (the next ask after the
      // cooldown retries), but it is not dropped at once either:
      // during an outage a render loop re-asking this pair would
      // otherwise fire one fresh request per render. The failed
      // promise stays for the cooldown, then goes.
      setTimeout(() => {
        if (this.cache.get(key) === pending) this.cache.delete(key);
      }, this.failureCooldownMs);
    });
    return pending;
  }

  private async fetchRoute(from: Coords, to: Coords): Promise<number | null> {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller?.abort();
        resolve(null);
      }, this.timeoutMs);
    });
    try {
      const work = (async (): Promise<number | null> => {
        const response = await this.fetchFn(
          this.routeUrl(from, to),
          controller ? { signal: controller.signal } : undefined,
        );
        if (!response || !response.ok) return null;
        const body: unknown = await response.json();
        const minutes = parseOsrmDurationMin(body);
        // A zero duration is a real route time only when the two
        // points are close enough to snap to the same spot on the
        // road network; between genuinely separate places it means
        // the response carried no usable route, so it is unknown.
        // The test is distance, not coordinate equality: two
        // catalog entries for one physical place can differ in the
        // sixth decimal and still honestly route in zero minutes.
        if (minutes === 0 && coordsDistanceM(from, to) > OSRM_ZERO_ROUTE_MAX_DISTANCE_M) return null;
        return minutes;
      })();
      // A fetch that settles after the timeout must not surface as an
      // unhandled rejection; its result is discarded either way.
      work.catch(() => undefined);
      return await Promise.race([work, timeout]);
    } catch {
      return null;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
}

/** Routed duration in minutes from an OSRM route response body, or
 *  null when the body carries no usable route. OSRM reports duration
 *  in seconds; a body whose code is not Ok, or with no routes, has no
 *  route and is unknown. */
export function parseOsrmDurationMin(body: unknown): number | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as { code?: unknown; routes?: unknown };
  if (record.code !== 'Ok') return null;
  if (!Array.isArray(record.routes) || record.routes.length === 0) return null;
  const first = record.routes[0] as { duration?: unknown } | null;
  if (!first || typeof first !== 'object') return null;
  if (!isValidMinutes(first.duration)) return null;
  return first.duration / 60;
}

// ---------------------------------------------------------------------------
// Seam provider: catalog coordinates in, routed minutes out
// ---------------------------------------------------------------------------

export type CoordsResolver = (query: string) => Coords | null;

export interface CatalogTravelTimeOptions extends OsrmTravelTimeOptions {
  /** Overrides catalog resolution (tests, future place sources). */
  resolveCoords?: CoordsResolver;
  /** The day's city, when the caller knows it: widens title matching
   *  to the catalog's needle rules for that city. */
  city?: string | null;
}

/**
 * The default TravelTimeProvider: OSRM routing between catalog
 * coordinates. It answers the seam's query interface by resolving
 * both queries to catalog places first; when either end has no
 * catalog coordinates it returns unknown without any network call.
 */
export class OsrmTravelTimeProvider implements TravelTimeProvider {
  readonly id = 'osrm';
  readonly router: OsrmRouter;
  private readonly resolveCoords: CoordsResolver;

  constructor(fetchFn: OsrmFetch, options: CatalogTravelTimeOptions = {}) {
    this.router = new OsrmRouter(fetchFn, options);
    const city = options.city ?? null;
    this.resolveCoords =
      options.resolveCoords ?? ((query: string) => catalogCoordsForTitle(query, city));
  }

  async minutesBetween(fromQuery: string, toQuery: string): Promise<number | null> {
    if (!normalizePlaceQuery(fromQuery) || !normalizePlaceQuery(toQuery)) return null;
    const from = this.resolveCoords(fromQuery);
    const to = this.resolveCoords(toQuery);
    if (!from || !to) return null;
    return this.router.minutesBetweenCoords(from, to);
  }

  /** Routed minutes between two items, when both resolve to catalog
   *  coordinates; unknown (null) otherwise, with no network call. */
  async minutesBetweenItems(
    fromItem: Item,
    toItem: Item,
    city?: string | null,
  ): Promise<number | null> {
    const from = catalogCoordsForItem(fromItem, city);
    const to = catalogCoordsForItem(toItem, city);
    if (!from || !to) return null;
    return this.router.minutesBetweenCoords(from, to);
  }

  /** Routed minutes between two coordinate pairs directly. */
  async minutesBetweenCoords(from: Coords | null, to: Coords | null): Promise<number | null> {
    return this.router.minutesBetweenCoords(from, to);
  }
}

/**
 * Bench scoring supply: the routed minutes from the traveler's
 * current anchor item to each bench candidate, keyed by candidate id.
 * A candidate gets minutes only when both it and the anchor resolve
 * to catalog coordinates; every other candidate gets null (unknown),
 * so bench math that receives no minutes behaves exactly as today.
 * The provider is never consulted for a candidate without
 * coordinates, nor when the anchor itself has none.
 */
export async function benchTravelMinutes(
  provider: OsrmTravelTimeProvider,
  anchorItem: Item,
  candidates: readonly Item[],
  city?: string | null,
): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  const anchorCoords = catalogCoordsForItem(anchorItem, city);
  for (const candidate of candidates) {
    if (!anchorCoords || !catalogCoordsForItem(candidate, city)) {
      out.set(candidate.id, null);
      continue;
    }
    out.set(candidate.id, await provider.minutesBetweenItems(anchorItem, candidate, city));
  }
  return out;
}

/** The app's default provider: OSRM over the global fetch. */
export function createDefaultTravelTimeProvider(): OsrmTravelTimeProvider {
  const fetchFn: OsrmFetch = (url, init) => fetch(url, init);
  return new OsrmTravelTimeProvider(fetchFn);
}
