// The ECB rate feed seam (money completion): the one place the app
// fetches European Central Bank reference rates. Zero cost by
// construction: two static XML documents the ECB publishes for free,
// no key, no account, no server of ours in between. The 90 day
// history carries the rate for any recent expense date; the daily
// file carries today's printing the moment it lands.
//
// CACHE: the parsed table is cached on device (the settings
// collection, through the repo) with the date it was fetched. A
// fetch on a later day refreshes it; a failed fetch (offline, an
// error status, an unreadable body) falls back to the cache and the
// result says so (stale), so a view can show the traveler that the
// rates are the last cached ones rather than pretend they are live.
// A same day re-open does not refetch: the ECB publishes once a day,
// so a table fetched today cannot be fresher.

import {
  mergeEcbTables,
  parseEcbRates,
  EMPTY_ECB_TABLE,
  type EcbRateTable,
} from '../core/ecb';
import type { Repo } from './repo';
import { isNative } from './auth-native';
import { getErrorLog } from './error-log';

export const ECB_DAILY_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
export const ECB_HIST_URL =
  'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml';

export const ECB_FETCH_TIMEOUT_MS = 15_000;

export type EcbFetcher = (url: string) => Promise<string>;

/** The deployed ecb-rates edge function (same Supabase project as the other functions). */
export const ECB_RATES_FUNCTION_URL =
  'https://replaqmcwynrxclunkck.supabase.co/functions/v1/ecb-rates';

/**
 * The ECB files send no CORS headers, so a browser cannot read them directly. Web builds ask the
 * ecb-rates edge function at its bare address (it takes no parameters: every call returns the same
 * daily ECB XML, with the open cross-origin header). The transit proxy is not used: it stays transit only. The native shell
 * has no CORS and reads the ECB itself. If the function is unreachable the caller's cached table is
 * used and Money says the rates are not live.
 */
export const fetchEcbText: EcbFetcher = async (url: string): Promise<string> => {
  const target = isNative() ? url : ECB_RATES_FUNCTION_URL;
  // A stalled endpoint is abandoned so the cached table can answer.
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), ECB_FETCH_TIMEOUT_MS) : null;
  try {
    const response = await fetch(target, controller ? { signal: controller.signal } : undefined);
    if (!response.ok) {
      throw new Error('The ECB feed answered with status ' + response.status + '.');
    }
    return await response.text();
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
};

export interface EcbRatesResult {
  table: EcbRateTable;
  /** True when the table is the cached one because today's fetch
   *  failed (or no fetch has ever succeeded and the table is empty). */
  stale: boolean;
  /** The date the table was fetched, or null when there is none. */
  fetchedOn: string | null;
}

/**
 * The current ECB table for a day: the cache when it was fetched
 * today, a fresh fetch merged over the cache otherwise, and the
 * cache marked stale when the fetch fails. Both feed documents are
 * attempted independently and together; the table is fresh only when both
 * arrive, and a single one is shown but marked stale.
 */
export async function ensureEcbRates(
  repo: Repo,
  fetcher: EcbFetcher,
  todayISO: string,
): Promise<EcbRatesResult> {
  const cached = await repo.getEcbRateCache();
  if (cached && cached.fetchedOn === todayISO && cached.table.latestDate !== null) {
    return { table: cached.table, stale: false, fetchedOn: cached.fetchedOn };
  }
  let fetched: EcbRateTable | null = null;
  let succeeded = 0;
  // Both documents are asked at the same time; one failing never blocks the other.
  const settled = await Promise.allSettled(
    [ECB_HIST_URL, ECB_DAILY_URL].map(async (url) => parseEcbRates(await fetcher(url))),
  );
  for (const result of settled) {
    if (result.status === 'rejected') {
      try {
        getErrorLog().record('error', result.reason, 'ecb rates');
      } catch {
        // Logging never becomes a second failure.
      }
      continue;
    }
    const parsed = result.value;
    if (parsed.latestDate !== null) {
      succeeded += 1;
      fetched = fetched ? mergeEcbTables(fetched, parsed) : parsed;
    }
  }
  if (fetched) {
    const table = cached ? mergeEcbTables(cached.table, fetched) : fetched;
    // Only a fetch where both documents arrived counts as today's; a partial
    // one is shown, marked stale, and tried again on the next open.
    const complete = succeeded === 2;
    try {
      await repo.saveEcbRateCache({ id: 'ecb-rates', fetchedOn: complete ? todayISO : (cached?.fetchedOn ?? ''), table });
    } catch (e) {
      // A cache that cannot be saved still leaves fresh rates to show.
      try {
        getErrorLog().record('error', e, 'ecb rates cache');
      } catch {
        // Same.
      }
    }
    return { table, stale: !complete, fetchedOn: complete ? todayISO : (cached?.fetchedOn || null) };
  }
  if (cached) return { table: cached.table, stale: true, fetchedOn: cached.fetchedOn };
  return { table: { ...EMPTY_ECB_TABLE, rates: {} }, stale: true, fetchedOn: null };
}
