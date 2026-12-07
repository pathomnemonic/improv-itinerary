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

  private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;

  constructor(
    fetchFn: FetchLike = (url, init) => fetch(url, init),
    options: { timeoutMs?: number; storage?: Pick<Storage, 'getItem' | 'setItem'> | null } = {},
  ) {
    this.fetchFn = fetchFn;
    this.storage = options.storage ?? null;
    this.restore();
    this.timeoutMs =
      options.timeoutMs !== undefined &&
      Number.isFinite(options.timeoutMs) &&
      options.timeoutMs > 0
        ? options.timeoutMs
        : NAGER_FETCH_TIMEOUT_MS;
  }

  // The cache survives a reload when a storage is given: each year's
  // list keeps its own fetch stamp, so the one day TTL still applies.
  private restore(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(HOLIDAY_STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) return;
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        const v = value as { fetchedAtMs?: unknown; holidays?: unknown };
        if (typeof v?.fetchedAtMs !== 'number' || !Number.isFinite(v.fetchedAtMs) || !Array.isArray(v.holidays)) continue;
        this.cache.set(key, { fetchedAtMs: v.fetchedAtMs, holidays: holidaysFromNager(v.holidays) });
      }
    } catch {
      // A corrupt or unreadable store is just an empty cache.
    }
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      const entries = [...this.cache.entries()].sort((a, b) => b[1].fetchedAtMs - a[1].fetchedAtMs).slice(0, 40);
      this.storage.setItem(HOLIDAY_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // A full or refused store only costs a refetch.
    }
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
    // Nager.Date publishes a limited span of years; outside it there is nothing to ask.
    if (year < 1975 || year > 2075) return [];
    const code = countryCode.toUpperCase();
    const cacheKey = code + '|' + year;
    const nowMs = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && nowMs - cached.fetchedAtMs < HOLIDAY_CACHE_TTL_MS) {
      return cached.holidays;
    }
    const failed = this.failedAt.get(cacheKey);
    if (failed !== undefined && nowMs - failed < HOLIDAY_FAILURE_BACKOFF_MS) {
      return cached ? cached.holidays : [];
    }
    // Concurrent asks for one country and year share one request.
    const running = this.inFlight.get(cacheKey);
    if (running) return running;
    const work = this.refresh(cacheKey, code, year, cached ?? null).finally(() => {
      this.inFlight.delete(cacheKey);
    });
    this.inFlight.set(cacheKey, work);
    return work;
  }

  private readonly inFlight = new Map<string, Promise<PublicHoliday[]>>();
  private readonly failedAt = new Map<string, number>();

  private async refresh(
    cacheKey: string,
    code: string,
    year: number,
    expired: { fetchedAtMs: number; holidays: PublicHoliday[] } | null,
  ): Promise<PublicHoliday[]> {
    const body = await this.fetchJson(
      'https://date.nager.at/api/v3/PublicHolidays/' + year + '/' + code,
    );
    // Only a body that is a holiday array is a success; anything else
    // (an error page, an object) is a failure and is not cached.
    if (body === null || !Array.isArray(body)) {
      this.failedAt.set(cacheKey, Date.now());
      // The last known list beats none when a refresh fails.
      return expired ? expired.holidays : [];
    }
    const holidays = holidaysFromNager(body);
    this.failedAt.delete(cacheKey);
    // Stamped when the answer arrived, and written only if it is newer
    // than what is already held, so a slow older fetch can never
    // overwrite a fresher entry.
    const doneMs = Date.now();
    const held = this.cache.get(cacheKey);
    if (!held || held.fetchedAtMs <= doneMs) {
      this.cache.set(cacheKey, { fetchedAtMs: doneMs, holidays });
      this.persist();
    }
    return holidays;
  }
}

// How long one country and year of holidays is served from cache
// before a refetch. A year's public holidays are published well in
// advance and rarely change, so a day bounds the staleness.
// After a failed fetch the same country and year is not asked again for a minute.
export const HOLIDAY_STORAGE_KEY = 'improv-itinerary.holidays-cache';
export const HOLIDAY_FAILURE_BACKOFF_MS = 60_000;
export const HOLIDAY_CACHE_TTL_MS = 24 * 60 * 60_000;

// The bound on one Nager.Date request, the same value the weather
// provider uses: past it the request reads as the empty list the
// provider contract promises.
export const NAGER_FETCH_TIMEOUT_MS = 5000;
