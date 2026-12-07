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

export const ECB_DAILY_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
export const ECB_HIST_URL =
  'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml';

export type EcbFetcher = (url: string) => Promise<string>;

/** The deployed ecb-rates edge function (same Supabase project as the other functions). */
export const ECB_RATES_FUNCTION_URL =
  'https://replaqmcwynrxclunkck.supabase.co/functions/v1/ecb-rates';

/**
 * The ECB files send no CORS headers, so a browser cannot read them directly. Web builds ask the
 * ecb-rates edge function (`?feed=daily` or `?feed=hist`), which answers with the ECB XML and the
 * open cross-origin header. The transit proxy is not used: it stays transit only. The native shell
 * has no CORS and reads the ECB itself. If the function is unreachable the caller's cached table is
 * used and Money says the rates are not live.
 */
export const fetchEcbText: EcbFetcher = async (url: string): Promise<string> => {
  const feed = url === ECB_HIST_URL ? 'hist' : 'daily';
  const target = isNative() ? url : ECB_RATES_FUNCTION_URL + '?feed=' + feed;
  const response = await fetch(target);
  if (!response.ok) {
    throw new Error('The ECB feed answered with status ' + response.status + '.');
  }
  return response.text();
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
 * attempted independently; one success is enough to count as fresh.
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
  for (const url of [ECB_HIST_URL, ECB_DAILY_URL]) {
    try {
      const parsed = parseEcbRates(await fetcher(url));
      if (parsed.latestDate !== null) {
        fetched = fetched ? mergeEcbTables(fetched, parsed) : parsed;
      }
    } catch {
      // One failed document never blocks the other; a total failure
      // falls through to the cache below.
    }
  }
  if (fetched) {
    const table = cached ? mergeEcbTables(cached.table, fetched) : fetched;
    await repo.saveEcbRateCache({ id: 'ecb-rates', fetchedOn: todayISO, table });
    return { table, stale: false, fetchedOn: todayISO };
  }
  if (cached) return { table: cached.table, stale: true, fetchedOn: cached.fetchedOn };
  return { table: { ...EMPTY_ECB_TABLE, rates: {} }, stale: true, fetchedOn: null };
}
