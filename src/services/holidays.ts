// Public holidays provider seam: Nager.Date, free with no key
// (https://date.nager.at). The provider fetches one country's
// public holidays for one year and hands back the parsed records
// from core/holidays.ts. Every failure mode (offline, an error
// status, a body that cannot be read, a stall, a malformed
// response) resolves to an empty list: no holidays shown, never
// fabricated ones, and the provider never throws.

import { holidaysFromNager, type PublicHoliday } from '../core/holidays';

export interface HolidayProvider {
  /** The public holidays for a country in a year, or [] on any failure. */
  holidaysFor(countryCode: string, year: number): Promise<PublicHoliday[]>;
}

/** The slice of fetch the provider uses; injected so tests fake it. */
export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export class NagerHolidayProvider implements HolidayProvider {
  private readonly fetchFn: FetchLike;
  private readonly timeoutMs: number;
  // Successes only, on the pattern in services/weather.ts: a failed
  // fetch is never stored, so a transient failure cannot become a
  // permanent empty year, and an entry is served only inside its
  // TTL. Public holidays for a year barely move, so the TTL is a
  // full day.
  private readonly cache = new Map<
    string,
    { fetchedAtMs: number; holidays: PublicHoliday[] }
  >();

  constructor(
    fetchFn: FetchLike = (url, init) => fetch(url, init),
    options: { timeoutMs?: number } = {},
  ) {
    this.fetchFn = fetchFn;
    this.timeoutMs =
      options.timeoutMs !== undefined &&
      Number.isFinite(options.timeoutMs) &&
      options.timeoutMs > 0
        ? options.timeoutMs
        : NAGER_FETCH_TIMEOUT_MS;
  }

  /**
   * One Nager.Date request, bounded by the fetch timeout: the body
   * of an ok response, or null on any failure, following the
   * fetchJson pattern in services/weather.ts. A fetch that settles
   * after the timeout is discarded, never an unhandled rejection.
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
      work.catch(() => undefined);
      return await Promise.race([work, timeout]);
    } catch {
      return null;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  async holidaysFor(countryCode: string, year: number): Promise<PublicHoliday[]> {
    if (
      typeof countryCode !== 'string' ||
      !/^[A-Za-z]{2}$/.test(countryCode) ||
      !Number.isInteger(year)
    ) {
      return [];
    }
    const code = countryCode.toUpperCase();
    const cacheKey = code + '|' + year;
    const nowMs = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < HOLIDAY_CACHE_TTL_MS) {
      return cached.holidays;
    }
    const body = await this.fetchJson(
      'https://date.nager.at/api/v3/PublicHolidays/' + year + '/' + code,
    );
    if (body === null) return [];
    const holidays = holidaysFromNager(body);
    const existing = this.cache.get(cacheKey);
    if (!existing || existing.fetchedAtMs <= nowMs) {
      this.cache.set(cacheKey, { fetchedAtMs: nowMs, holidays });
    }
    return holidays;
  }
}

// How long one country and year of holidays is served from cache
// before a refetch. A year's public holidays are published well in
// advance and rarely change, so a day bounds the staleness.
export const HOLIDAY_CACHE_TTL_MS = 24 * 60 * 60_000;

// The bound on one Nager.Date request, the same value the weather
// provider uses: past it the request reads as the empty list the
// provider contract promises.
export const NAGER_FETCH_TIMEOUT_MS = 5000;
