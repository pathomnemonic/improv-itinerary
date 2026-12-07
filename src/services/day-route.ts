// Day route service: the routed line for one day's stops, from
// the public OSRM routing service over OpenStreetMap data (the
// same free source the travel time provider uses), plus the OSRM
// table the route optimization orders by.
//
// One route request per day stop sequence carries the full route
// geometry and every leg's distance and duration, so the map
// never needs a request per leg. Results are cached on device
// (localStorage, keyed by the stop coordinate sequence), so a day
// the traveler has already seen routes again with no network at
// all. Any failure (offline, timeout, non OK response, a response
// with no route) resolves to null: the map then draws straight
// lines between the stops and states no distances or times, the
// same honest degradation the travel time provider follows. A
// straight line is never dressed up as a routed distance.
//
// The table answers durations (and distances) between every pair
// of the day's stops for the optimization's cost matrix. A pair
// OSRM cannot route reads as null in the matrix and the caller
// falls back to straight line ordering for the whole proposal.

import type { DayStop, LatLng } from '../core/day-map';
import {
  OSRM_DEFAULT_BASE_URL,
  type OsrmFetch,
  type OsrmResponseLike,
} from './travel-time-osrm';

/** One manoeuvre of a routed leg, kept compact so a day's steps fit the device cache. */
export interface RouteStep {
  /** OSRM manoeuvre type: depart, turn, arrive, roundabout and so on. */
  maneuver: string;
  /** left, right, slight left, straight and so on, when the type has one. */
  modifier: string | null;
  /** Street name, empty when unnamed. */
  name: string;
  /** Length of the stretch that starts at this manoeuvre, metres. */
  distanceM: number;
  durationSec: number;
  /** Where the manoeuvre happens. */
  at: LatLng;
}

export interface DayRouteLeg {
  /** Routed distance for this leg, metres. */
  distanceM: number;
  /** Routed duration for this leg, seconds. */
  durationSec: number;
  /** Turn by turn steps, when the router gave them. */
  steps?: RouteStep[];
}

/** Steps from an OSRM leg, or undefined when none are usable. Never throws. */
export function cleanSteps(raw: unknown): RouteStep[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: RouteStep[] = [];
  for (const r of raw) {
    const o = r as { maneuver?: { type?: unknown; modifier?: unknown; location?: unknown }; name?: unknown; distance?: unknown; duration?: unknown; at?: unknown; modifierText?: unknown } | null;
    if (!o || typeof o !== 'object') continue;
    const m = o.maneuver;
    const loc = m?.location;
    if (!m || typeof m.type !== 'string' || !Array.isArray(loc) || !isFiniteNumber(loc[0]) || !isFiniteNumber(loc[1])) continue;
    if (!isFiniteNumber(o.distance) || !isFiniteNumber(o.duration)) continue;
    out.push({
      maneuver: m.type,
      modifier: typeof m.modifier === 'string' ? m.modifier : null,
      name: typeof o.name === 'string' ? o.name : '',
      distanceM: o.distance,
      durationSec: o.duration,
      at: { lat: loc[1], lng: loc[0] },
    });
  }
  return out.length > 0 ? out : undefined;
}

export interface DayRoute {
  /** The routed line, in order, as lat/lng points. */
  geometry: LatLng[];
  /** One leg per consecutive stop pair, in day order. */
  legs: DayRouteLeg[];
  totalDistanceM: number;
  totalDurationSec: number;
}

export interface DayRouteOptions {
  baseUrl?: string;
  profile?: string;
  timeoutMs?: number;
  /** Device cache store; defaults to localStorage when present. */
  storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void } | null;
}

export const DAY_ROUTE_CACHE_KEY = 'improv-itinerary.day-route.v1';
export const DAY_TABLE_CACHE_KEY = 'improv-itinerary.day-table.v1';
const CACHE_MAX_ENTRIES = 24;
const DEFAULT_TIMEOUT_MS = 8000;
const NEGATIVE_CACHE_MS = 60_000;

/** One coordinate as the key (and the OSRM path) prints it. A
 *  value a hair below zero rounds to "-0.000000" while zero itself
 *  prints "0.000000", so two stops at the same rounded place on
 *  opposite sides of a zero line would key differently; the minus
 *  on a rounded-to-zero value is noise and is dropped. */
function keyCoord(value: number): string {
  const fixed = value.toFixed(6);
  return fixed === '-0.000000' ? '0.000000' : fixed;
}

function coordsKey(stops: readonly DayStop[]): string {
  return stops
    .map((s) => keyCoord(s.coords.lng) + ',' + keyCoord(s.coords.lat))
    .join(';');
}

function defaultStorage(): DayRouteOptions['storage'] {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    return store ?? null;
  } catch {
    return null;
  }
}

function readCache(
  storage: DayRouteOptions['storage'],
  key: string,
): Record<string, unknown> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

function writeCache(
  storage: DayRouteOptions['storage'],
  key: string,
  entryKey: string,
  value: unknown,
): void {
  if (!storage) return;
  try {
    const cache = readCache(storage, key);
    cache[entryKey] = value;
    const keys = Object.keys(cache);
    while (keys.length > CACHE_MAX_ENTRIES) {
      const oldest = keys.shift() as string;
      delete cache[oldest];
    }
    storage.setItem(key, JSON.stringify(cache));
  } catch {
    // A device that refuses storage simply routes without a cache.
  }
}

/** Move one cache entry to the newest position (the cache evicts oldest first). */
function touchCache(storage: DayRouteOptions['storage'], key: string, entryKey: string): void {
  if (!storage) return;
  try {
    const cache = readCache(storage, key);
    if (!(entryKey in cache)) return;
    const value = cache[entryKey];
    delete cache[entryKey];
    cache[entryKey] = value;
    storage.setItem(key, JSON.stringify(cache));
  } catch {
    // Best effort, like every cache write here.
  }
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** A parsed day route from an OSRM route response body, or null
 *  when the body carries no usable route for these stops. */
export function parseDayRoute(body: unknown, stopCount: number): DayRoute | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as { code?: unknown; routes?: unknown };
  if (record.code !== 'Ok') return null;
  if (!Array.isArray(record.routes) || record.routes.length === 0) return null;
  const route = record.routes[0] as {
    geometry?: { coordinates?: unknown };
    legs?: unknown;
    distance?: unknown;
    duration?: unknown;
  } | null;
  if (!route || typeof route !== 'object') return null;
  const rawCoords = route.geometry?.coordinates;
  if (!Array.isArray(rawCoords) || rawCoords.length < 2) return null;
  const geometry: LatLng[] = [];
  for (const pair of rawCoords) {
    if (!Array.isArray(pair) || !isFiniteNumber(pair[0]) || !isFiniteNumber(pair[1])) {
      return null;
    }
    // GeoJSON order is lng, lat; anything off the globe is a bad response.
    if (Math.abs(pair[1]) > 90 || Math.abs(pair[0]) > 180) return null;
    geometry.push({ lat: pair[1], lng: pair[0] });
  }
  if (!Array.isArray(route.legs) || route.legs.length !== stopCount - 1) return null;
  const legs: DayRouteLeg[] = [];
  for (const leg of route.legs) {
    const l = leg as { distance?: unknown; duration?: unknown; steps?: unknown } | null;
    if (!l || typeof l !== 'object' || !isFiniteNumber(l.distance) || !isFiniteNumber(l.duration)) {
      return null;
    }
    // A negative distance or time is a bad response, not a route.
    if (l.distance < 0 || l.duration < 0) return null;
    const steps = cleanSteps(l.steps);
    legs.push({ distanceM: l.distance, durationSec: l.duration, ...(steps ? { steps } : {}) });
  }
  const totalDistanceM = isFiniteNumber(route.distance)
    ? route.distance
    : legs.reduce((sum, l) => sum + l.distanceM, 0);
  const totalDurationSec = isFiniteNumber(route.duration)
    ? route.duration
    : legs.reduce((sum, l) => sum + l.durationSec, 0);
  return { geometry, legs, totalDistanceM, totalDurationSec };
}

/** A parsed duration matrix (seconds) from an OSRM table response
 *  body, or null when any pair is unroutable or the body is not a
 *  full square matrix for these stops: the optimization treats a
 *  partial matrix as no matrix, so one unroutable pair never
 *  silently becomes a zero cost. */
export function parseDayTable(body: unknown, stopCount: number): number[][] | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as { code?: unknown; durations?: unknown };
  if (record.code !== 'Ok') return null;
  if (!Array.isArray(record.durations) || record.durations.length !== stopCount) return null;
  const matrix: number[][] = [];
  for (const row of record.durations) {
    if (!Array.isArray(row) || row.length !== stopCount) return null;
    const out: number[] = [];
    for (const cell of row) {
      if (!isFiniteNumber(cell) || cell < 0) return null;
      out.push(cell);
    }
    matrix.push(out);
  }
  return matrix;
}

interface CachedRoute {
  geometry: [number, number][];
  legs: DayRouteLeg[];
  totalDistanceM: number;
  totalDurationSec: number;
}

function routeFromCache(value: unknown, stopCount: number): DayRoute | null {
  if (!value || typeof value !== 'object') return null;
  const cached = value as CachedRoute;
  if (!Array.isArray(cached.geometry) || !Array.isArray(cached.legs)) return null;
  if (cached.legs.length !== stopCount - 1) return null;
  const geometry: LatLng[] = [];
  for (const pair of cached.geometry) {
    if (!Array.isArray(pair) || !isFiniteNumber(pair[0]) || !isFiniteNumber(pair[1])) return null;
    geometry.push({ lat: pair[0], lng: pair[1] });
  }
  if (geometry.length < 2) return null;
  for (const leg of cached.legs) {
    if (!leg || !isFiniteNumber(leg.distanceM) || !isFiniteNumber(leg.durationSec)) return null;
    // A damaged step list is dropped; the leg itself still routes.
    if (leg.steps !== undefined) {
      const ok = (leg.steps as unknown[]).every((st) => {
        const x = st as RouteStep | null;
        return !!x && typeof x.maneuver === 'string' && !!x.at && isFiniteNumber(x.at.lat) && isFiniteNumber(x.at.lng) && isFiniteNumber(x.distanceM) && isFiniteNumber(x.durationSec);
      });
      if (!ok || !Array.isArray(leg.steps)) delete leg.steps;
    }
  }
  if (!isFiniteNumber(cached.totalDistanceM) || !isFiniteNumber(cached.totalDurationSec)) {
    return null;
  }
  return {
    geometry,
    legs: cached.legs,
    totalDistanceM: cached.totalDistanceM,
    totalDurationSec: cached.totalDurationSec,
  };
}

export class DayRouteService {
  private readonly fetchFn: OsrmFetch;
  private readonly baseUrl: string;
  private readonly profile: string;
  private readonly timeoutMs: number;
  private readonly storage: DayRouteOptions['storage'];
  private readonly routeInflight = new Map<string, Promise<DayRoute | null>>();
  private readonly tableInflight = new Map<string, Promise<number[][] | null>>();
  // An unroutable pair (or a failed fetch) is not asked again for a minute.
  private readonly failedAt = new Map<string, number>();

  private recentlyFailed(key: string): boolean {
    const at = this.failedAt.get(key);
    if (at === undefined) return false;
    if (Date.now() - at < NEGATIVE_CACHE_MS) return true;
    this.failedAt.delete(key);
    return false;
  }

  constructor(fetchFn: OsrmFetch, options: DayRouteOptions = {}) {
    if (typeof fetchFn !== 'function') {
      throw new TypeError('DayRouteService needs a fetch function');
    }
    this.fetchFn = fetchFn;
    this.baseUrl = (options.baseUrl ?? OSRM_DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.profile = options.profile ?? 'driving';
    this.timeoutMs =
      options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? options.timeoutMs
        : DEFAULT_TIMEOUT_MS;
    this.storage = options.storage === undefined ? defaultStorage() : options.storage;
  }

  routeUrl(stops: readonly DayStop[]): string {
    return (
      this.baseUrl +
      '/route/v1/' +
      this.profile +
      '/' +
      coordsKey(stops) +
      '?overview=full&geometries=geojson&steps=true&continue_straight=true'
    );
  }

  tableUrl(stops: readonly DayStop[]): string {
    return (
      this.baseUrl +
      '/table/v1/' +
      this.profile +
      '/' +
      coordsKey(stops) +
      '?annotations=duration'
    );
  }

  /** The routed line for the day's stops, from the device cache
   *  or one OSRM route request; null when the day has fewer than
   *  two stops or the route cannot be computed. */
  async routeForStops(stops: readonly DayStop[]): Promise<DayRoute | null> {
    if (stops.length < 2) return null;
    const key = this.baseUrl + '|' + this.profile + '|steps|' + coordsKey(stops);
    const cached = routeFromCache(readCache(this.storage, DAY_ROUTE_CACHE_KEY)[key], stops.length);
    if (cached) {
      // A route read just now is the last to be evicted.
      touchCache(this.storage, DAY_ROUTE_CACHE_KEY, key);
      return cached;
    }
    if (this.recentlyFailed(key)) return null;
    const pending = this.routeInflight.get(key);
    if (pending) return pending;
    const work = this.fetchJson(this.routeUrl(stops)).then((body) => {
      const route = body === null ? null : parseDayRoute(body, stops.length);
      if (route) {
        const stored: CachedRoute = {
          geometry: route.geometry.map((p) => [p.lat, p.lng]),
          legs: route.legs,
          totalDistanceM: route.totalDistanceM,
          totalDurationSec: route.totalDurationSec,
        };
        writeCache(this.storage, DAY_ROUTE_CACHE_KEY, key, stored);
      } else {
        this.failedAt.set(key, Date.now());
      }
      return route;
    });
    this.routeInflight.set(key, work);
    const clear = (): void => {
      if (this.routeInflight.get(key) === work) this.routeInflight.delete(key);
    };
    work.then(clear, clear);
    return work;
  }

  /** The routed duration matrix (seconds) between every pair of
   *  the day's stops, from the device cache or one OSRM table
   *  request; null when any pair is unroutable or the request
   *  fails, so the optimization falls back as a whole. */
  async tableForStops(stops: readonly DayStop[]): Promise<number[][] | null> {
    if (stops.length < 2) return null;
    const key = this.baseUrl + '|' + this.profile + '|' + coordsKey(stops);
    const cache = readCache(this.storage, DAY_TABLE_CACHE_KEY);
    const cachedValue = cache[key];
    if (Array.isArray(cachedValue)) {
      const parsed = parseDayTable({ code: 'Ok', durations: cachedValue }, stops.length);
      if (parsed) {
        touchCache(this.storage, DAY_TABLE_CACHE_KEY, key);
        return parsed;
      }
    }
    if (this.recentlyFailed(key)) return null;
    const pending = this.tableInflight.get(key);
    if (pending) return pending;
    const work = this.fetchJson(this.tableUrl(stops)).then((body) => {
      const matrix = body === null ? null : parseDayTable(body, stops.length);
      if (matrix) writeCache(this.storage, DAY_TABLE_CACHE_KEY, key, matrix);
      else this.failedAt.set(key, Date.now());
      return matrix;
    });
    this.tableInflight.set(key, work);
    const clear = (): void => {
      if (this.tableInflight.get(key) === work) this.tableInflight.delete(key);
    };
    work.then(clear, clear);
    return work;
  }

  private async fetchJson(url: string): Promise<unknown> {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller?.abort();
        resolve(null);
      }, this.timeoutMs);
    });
    try {
      const work = (async (): Promise<unknown> => {
        const response: OsrmResponseLike = await this.fetchFn(
          url,
          controller ? { signal: controller.signal } : undefined,
        );
        if (!response || !response.ok) return null;
        return await response.json();
      })();
      work.catch(() => undefined);
      return await Promise.race([work, timeout]);
    } catch {
      return null;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
}

/** The app's default day route service: OSRM over the global fetch. */
export function createDefaultDayRouteService(): DayRouteService {
  const fetchFn: OsrmFetch = (url, init) => fetch(url, init);
  return new DayRouteService(fetchFn);
}
