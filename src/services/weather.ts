// Weather provider seam. The manual provider reads the view's toggles
// at call time and stores nothing, on items or anywhere else. The
// daily forecast provider for the day header chip (Open-Meteo) lives
// at the bottom of this file, behind the ForecastProvider interface.
import type { BenchContext, ContextWeather } from '../core/bench';

export interface WeatherReading {
  place: string;
  weather: ContextWeather;
  source: 'manual' | 'provider';
  observedAtISO: string | null;
}

export interface WeatherProvider {
  readonly id: string;
  currentConditions(place: string): Promise<WeatherReading>;
}

export class ManualWeatherProvider implements WeatherProvider {
  readonly id = 'manual';
  private readonly readToggles: () => BenchContext;
  constructor(readToggles: () => BenchContext) {
    this.readToggles = readToggles;
  }
  // Place is ignored: the user's toggle is the reading.
  async currentConditions(place: string): Promise<WeatherReading> {
    return {
      place,
      weather: this.readToggles().weather,
      source: 'manual',
      observedAtISO: null,
    };
  }
  // The full toggled context, as a copy.
  context(): BenchContext {
    return { ...this.readToggles() };
  }
}

// Merge a reading into a view context without touching energy or indoorsOnly.
export function applyReading(ctx: BenchContext, reading: WeatherReading): BenchContext {
  return { ...ctx, weather: reading.weather };
}

// ---------- Daily forecast (the day header chip) ----------
// The forecast provider behind the same seam: Open-Meteo, free and
// keyless. The place resolves to coordinates from the catalog data
// (core/forecast.ts), never from a geocoding call. Every failure mode
// (unknown place, a date outside the roughly 16 day daily forecast
// range, offline, a malformed response) resolves to null: no chip,
// never a fabricated one.

import { type LastGoodForecastStore, type StoredForecast } from './forecast-last-good';
import {
  coordinatesForPlace,
  forecastFromOpenMeteo,
  hourlyPrecipFromOpenMeteo,
  type DailyForecast,
  type HourlyForecastSnapshot,
} from '../core/forecast';

export interface ForecastProvider {
  readonly id: string;
  /** The forecast for a place on an ISO date, or null when none can be shown. */
  forecastFor(place: string, dateISO: string): Promise<DailyForecast | null>;
  /** The last forecast that did arrive for a place on a date, or null. */
  lastGoodFor?(place: string, dateISO: string): StoredForecast | null;
}

/** The slice of fetch the provider uses; injected so tests fake it. */
export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export class OpenMeteoForecastProvider implements ForecastProvider {
  readonly id = 'open-meteo';
  private readonly fetchFn: FetchLike;
  private readonly isPaused: () => boolean;
  private readonly timeoutMs: number;
  // Both caches are TTL bound and hold successes only, on the one
  // pattern: an entry is served only inside its TTL, a null result
  // is never stored (a failed fetch must not become a permanent
  // miss for the session, and a date outside the forecast range
  // today can be inside it tomorrow), and a write never replaces
  // an entry fetched after the writer's own request began, so a
  // slow response cannot move a cache backwards. A cached entry
  // keeps its original fetch time: serving it again never makes
  // old data look freshly fetched. The hourly TTL is the tighter
  // one (HOURLY_CACHE_TTL_MS): the pivot card's settling rule
  // compares forecast updates at least 15 minutes apart, so an
  // hourly entry is refetched once that window passes.
  private readonly cache = new Map<
    string,
    { fetchedAtMs: number; forecast: DailyForecast }
  >();
  private readonly hourlyCache = new Map<
    string,
    { fetchedAtMs: number; snapshot: HourlyForecastSnapshot }
  >();

  constructor(
    fetchFn: FetchLike = (url, init) => fetch(url, init),
    options: { isPaused?: () => boolean; timeoutMs?: number } = {},
  ) {
    this.fetchFn = fetchFn;
    this.isPaused = options.isPaused ?? (() => false);
    this.timeoutMs =
      options.timeoutMs !== undefined &&
      Number.isFinite(options.timeoutMs) &&
      options.timeoutMs > 0
        ? options.timeoutMs
        : OPEN_METEO_FETCH_TIMEOUT_MS;
  }

  /**
   * One Open-Meteo request, bounded by the fetch timeout: the body
   * of an ok response, or null on any failure (offline, an error
   * status, a body that cannot be read, a stall). A stall becomes
   * the null the forecast contracts promise instead of a promise
   * that never settles. The abort is attempted the way the OSRM
   * router attempts it; a fetch that ignores the signal settles
   * into a discarded result, never an unhandled rejection.
   */
  private async fetchJson(url: string): Promise<unknown> {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller?.abort();
        resolve(null);
      }, this.timeoutMs);
    });
    try {
      const work = (async (): Promise<unknown> => {
        const response = await this.fetchFn(
          url,
          controller ? { signal: controller.signal } : undefined,
        );
        if (!response || !response.ok) return null;
        return await response.json();
      })();
      // A fetch that settles after the timeout must not surface as
      // an unhandled rejection; its result is discarded either way.
      work.catch(() => undefined);
      return await Promise.race([work, timeout]);
    } catch {
      return null;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  async forecastFor(place: string, dateISO: string): Promise<DailyForecast | null> {
    // Keep it simple pause (ideal form round 2, item 6): while the
    // mode is on, no fetch is made at all, and the pause is not
    // cached as a miss, so the first ask after the mode turns off
    // fetches for real.
    if (this.isPaused()) return null;
    const coords = coordinatesForPlace(place);
    if (coords === null) return null;
    const cacheKey = coords.city + '|' + dateISO;
    const nowMs = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < DAILY_CACHE_TTL_MS) {
      return cached.forecast;
    }
    let forecast: DailyForecast | null = null;
    try {
      const url =
        'https://api.open-meteo.com/v1/forecast?latitude=' +
        coords.lat.toFixed(4) +
        '&longitude=' +
        coords.lng.toFixed(4) +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
        '&timezone=auto&start_date=' +
        dateISO +
        '&end_date=' +
        dateISO;
      const body = await this.fetchJson(url);
      if (body !== null) {
        forecast = forecastFromOpenMeteo(body, coords.city, dateISO);
      }
    } catch {
      forecast = null;
    }
    if (forecast !== null) {
      const existing = this.cache.get(cacheKey);
      if (!existing || existing.fetchedAtMs <= nowMs) {
        this.cache.set(cacheKey, { fetchedAtMs: nowMs, forecast });
      }
    }
    return forecast;
  }

  /**
   * The hourly precipitation snapshot for a place on an ISO date, or
   * null when none can be fetched (paused, unknown place, offline, a
   * response with no usable hour). Every failure is a null, never a
   * fabricated snapshot: the pivot card reads null as "weather
   * unavailable" and defers rather than guessing.
   */
  async hourlyPrecipFor(
    place: string,
    dateISO: string,
  ): Promise<HourlyForecastSnapshot | null> {
    if (this.isPaused()) return null;
    const coords = coordinatesForPlace(place);
    if (coords === null) return null;
    const cacheKey = coords.city + '|' + dateISO;
    const nowMs = Date.now();
    const cached = this.hourlyCache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < HOURLY_CACHE_TTL_MS) {
      return cached.snapshot;
    }
    let snapshot: HourlyForecastSnapshot | null = null;
    try {
      const url =
        'https://api.open-meteo.com/v1/forecast?latitude=' +
        coords.lat.toFixed(4) +
        '&longitude=' +
        coords.lng.toFixed(4) +
        '&hourly=precipitation_probability' +
        '&timezone=auto&start_date=' +
        dateISO +
        '&end_date=' +
        dateISO;
      const body = await this.fetchJson(url);
      if (body !== null) {
        const hours = hourlyPrecipFromOpenMeteo(body, dateISO);
        if (hours !== null) {
          snapshot = {
            date: dateISO,
            place: coords.city,
            fetchedAtISO: new Date(nowMs).toISOString(),
            hours,
          };
        }
      }
    } catch {
      snapshot = null;
    }
    if (snapshot !== null) {
      const existing = this.hourlyCache.get(cacheKey);
      if (!existing || existing.fetchedAtMs <= nowMs) {
        this.hourlyCache.set(cacheKey, { fetchedAtMs: nowMs, snapshot });
      }
    }
    return snapshot;
  }
}

// ---------- Daily forecast, US source (the composite's US leg) ----------
// The National Weather Service provider: a US government service
// whose data is public domain, free, and keyless. The pure mapping
// lives in core/nws-forecast.ts. On its own it answers only United
// States catalog places and resolves null everywhere else; the app
// uses it through the geography routed composite at the bottom of
// this file, which covers the rest of the world with Open-Meteo.
//
// Every failure (offline, an unserved point, a malformed response)
// resolves to null, and the caches follow the one pattern from the
// legacy provider: successes only, TTL bound, a slow response never
// moves a cache backwards.

import {
  forecastFromNws,
  hourlyPrecipFromNws,
  isUsCoordinates,
  nwsGridEndpoints,
  nwsPointsUrl,
  type NwsGridEndpoints,
} from '../core/nws-forecast';
import { countryForPlace } from '../core/forecast';

export class NwsForecastProvider implements ForecastProvider {
  readonly id = 'nws';
  private readonly fetchFn: FetchLike;
  private readonly isPaused: () => boolean;
  private readonly timeoutMs: number;
  private readonly gridCache = new Map<
    string,
    { fetchedAtMs: number; endpoints: NwsGridEndpoints }
  >();
  private readonly cache = new Map<
    string,
    { fetchedAtMs: number; forecast: DailyForecast }
  >();
  private readonly hourlyCache = new Map<
    string,
    { fetchedAtMs: number; snapshot: HourlyForecastSnapshot }
  >();

  constructor(
    fetchFn: FetchLike = (url, init) => fetch(url, init),
    options: { isPaused?: () => boolean; timeoutMs?: number } = {},
  ) {
    this.fetchFn = fetchFn;
    this.isPaused = options.isPaused ?? (() => false);
    this.timeoutMs =
      options.timeoutMs !== undefined &&
      Number.isFinite(options.timeoutMs) &&
      options.timeoutMs > 0
        ? options.timeoutMs
        : OPEN_METEO_FETCH_TIMEOUT_MS;
  }

  /** One bounded JSON request, the legacy provider's pattern. */
  private async fetchJson(url: string): Promise<unknown> {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller?.abort();
        resolve(null);
      }, this.timeoutMs);
    });
    try {
      const work = (async (): Promise<unknown> => {
        const response = await this.fetchFn(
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

  /**
   * The grid endpoints for a US place, or null when the place is not
   * a US catalog place at all (the routing rule: a non US day is
   * never asked of any source) or the points lookup fails.
   */
  private async gridFor(
    place: string,
  ): Promise<{ city: string; endpoints: NwsGridEndpoints } | null> {
    if (countryForPlace(place) !== 'United States') return null;
    const coords = coordinatesForPlace(place);
    if (coords === null || !isUsCoordinates(coords.lat, coords.lng)) {
      return null;
    }
    const key = coords.lat.toFixed(2) + ',' + coords.lng.toFixed(2);
    const nowMs = Date.now();
    const cached = this.gridCache.get(key);
    if (cached && nowMs - cached.fetchedAtMs < GRID_CACHE_TTL_MS) {
      return { city: coords.city, endpoints: cached.endpoints };
    }
    const body = await this.fetchJson(nwsPointsUrl(coords.lat, coords.lng));
    if (body === null) return null;
    const endpoints = nwsGridEndpoints(body);
    if (endpoints === null) return null;
    const existing = this.gridCache.get(key);
    if (!existing || existing.fetchedAtMs <= nowMs) {
      this.gridCache.set(key, { fetchedAtMs: nowMs, endpoints });
    }
    return { city: coords.city, endpoints };
  }

  async forecastFor(place: string, dateISO: string): Promise<DailyForecast | null> {
    if (this.isPaused()) return null;
    const grid = await this.gridFor(place);
    if (grid === null) return null;
    const cacheKey = grid.city + '|' + dateISO;
    const nowMs = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < DAILY_CACHE_TTL_MS) {
      return cached.forecast;
    }
    const body = await this.fetchJson(grid.endpoints.forecast);
    if (body === null) return null;
    const forecast = forecastFromNws(body, grid.city, dateISO);
    if (forecast !== null) {
      const existing = this.cache.get(cacheKey);
      if (!existing || existing.fetchedAtMs <= nowMs) {
        this.cache.set(cacheKey, { fetchedAtMs: nowMs, forecast });
      }
    }
    return forecast;
  }

  /** The hourly precipitation snapshot, the pivot card's contract. */
  async hourlyPrecipFor(
    place: string,
    dateISO: string,
  ): Promise<HourlyForecastSnapshot | null> {
    if (this.isPaused()) return null;
    const grid = await this.gridFor(place);
    if (grid === null) return null;
    const cacheKey = grid.city + '|' + dateISO;
    const nowMs = Date.now();
    const cached = this.hourlyCache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < HOURLY_CACHE_TTL_MS) {
      return cached.snapshot;
    }
    const body = await this.fetchJson(grid.endpoints.forecastHourly);
    if (body === null) return null;
    const hours = hourlyPrecipFromNws(body, dateISO);
    if (hours === null) return null;
    const snapshot: HourlyForecastSnapshot = {
      date: dateISO,
      place: grid.city,
      fetchedAtISO: new Date(nowMs).toISOString(),
      hours,
    };
    const existing = this.hourlyCache.get(cacheKey);
    if (!existing || existing.fetchedAtMs <= nowMs) {
      this.hourlyCache.set(cacheKey, { fetchedAtMs: nowMs, snapshot });
    }
    return snapshot;
  }
}

// How long resolved grid endpoints are served from cache: a grid
// point's forecast URLs are stable, so a day bounds staleness.
export const GRID_CACHE_TTL_MS = 24 * 60 * 60_000;

// How long a daily forecast is served from cache before a refetch.
// Daily values move on the scale of hours, so an hour bounds how
// stale the day header chip can be without refetching on every
// render. Failures are never cached at all (see the provider), so
// no TTL could rescue a cached miss in any case.
export const DAILY_CACHE_TTL_MS = 60 * 60_000;

// How long an hourly snapshot is served from cache before a refetch:
// the pivot settling rule's minimum gap between distinct updates.
export const HOURLY_CACHE_TTL_MS = 15 * 60_000;

// The bound on one Open-Meteo request, the same value the OSRM
// router uses (OSRM_DEFAULT_TIMEOUT_MS): past it the request reads
// as the null both forecast contracts promise.
export const OPEN_METEO_FETCH_TIMEOUT_MS = 5000;

// ---------- Daily forecast, geography routed composite ----------
// The app's forecast provider (Orion's ruling): the app serves
// travelers worldwide and the National Weather Service covers only
// the United States, so neither source alone is acceptable. A US
// day is asked of the National Weather Service first; every other
// day, and any US day the NWS cannot answer, falls back to
// Open-Meteo. The ForecastProvider seam is unchanged, and both
// legs resolve to null on any failure, so the composite does too.

export class RoutedForecastProvider implements ForecastProvider {
  readonly id = 'routed';
  private readonly nws: NwsForecastProvider;
  private readonly openMeteo: OpenMeteoForecastProvider;
  private readonly lastGood: LastGoodForecastStore | null;

  constructor(
    fetchFn?: FetchLike,
    options: { isPaused?: () => boolean; timeoutMs?: number; lastGood?: LastGoodForecastStore } = {},
  ) {
    this.lastGood = options.lastGood ?? null;
    this.nws = new NwsForecastProvider(fetchFn, options);
    this.openMeteo = new OpenMeteoForecastProvider(fetchFn, options);
  }

  // A place the NWS can serve: a United States catalog place whose
  // coordinates fall inside the bounds the NWS grid covers. The
  // same test NwsForecastProvider applies before it asks.
  private isNwsPlace(place: string): boolean {
    if (countryForPlace(place) !== 'United States') return false;
    const coords = coordinatesForPlace(place);
    return coords !== null && isUsCoordinates(coords.lat, coords.lng);
  }

  async forecastFor(
    place: string,
    dateISO: string,
  ): Promise<DailyForecast | null> {
    let forecast: DailyForecast | null = null;
    if (this.isNwsPlace(place)) forecast = await this.nws.forecastFor(place, dateISO);
    if (forecast === null) forecast = await this.openMeteo.forecastFor(place, dateISO);
    if (forecast !== null) this.lastGood?.record(place, dateISO, forecast);
    return forecast;
  }

  /**
   * The last forecast that arrived for this place and date, for showing
   * with an "as of" label when a live ask returned nothing. Never used to
   * propose swaps: only fresh forecasts drive decisions.
   */
  lastGoodFor(place: string, dateISO: string): StoredForecast | null {
    return this.lastGood?.lastGoodFor(place, dateISO) ?? null;
  }

  /** The hourly precipitation snapshot, the pivot card's contract. */
  async hourlyPrecipFor(
    place: string,
    dateISO: string,
  ): Promise<HourlyForecastSnapshot | null> {
    if (this.isNwsPlace(place)) {
      const snapshot = await this.nws.hourlyPrecipFor(place, dateISO);
      if (snapshot !== null) return snapshot;
    }
    return this.openMeteo.hourlyPrecipFor(place, dateISO);
  }
}
