// European Central Bank reference rates: parsing and conversion.
// Pure functions, no I/O; the fetch and the cache live in
// services/ecb-rates.ts. The ECB publishes one free XML feed per day
// (eurofxref-daily.xml) and a 90 day history (eurofxref-hist-90d.xml),
// no key, no account. Every rate is quoted against the euro: the feed
// says how many units of a currency one euro buys (USD 1.0856 means
// 1 EUR = 1.0856 USD).
//
// EXACTNESS: rates are stored as integers scaled by 1e6 (1.0856 is
// 1085600), parsed from the feed's decimal text digit by digit, never
// through a float. Conversion is integer arithmetic on minor units:
// homeCents = round(amountCents * scaled(to) / scaled(from)). The
// largest realistic product (a 1e8 cent expense times a 1e6 scaled
// rate) stays far inside the exact integer range of a double, so no
// float drift can enter a converted total.
//
// DATE RULE: the ECB publishes on business days only. The rate for a
// date is the rate of the most recent published day on or before it
// (a Sunday expense converts at Friday's rate, the standard reading).
// A date before the table's first day uses the first day in the
// table; the rate date actually used is always returned alongside a
// conversion so a view can show it rather than imply today's rate.

/** Rates are scaled by this factor into integers. */
export const ECB_RATE_SCALE = 1_000_000;

export interface EcbRateTable {
  /** ISO dates with a published section, ascending. */
  dates: string[];
  /** date -> currency code -> scaled rate (units per one euro). */
  rates: Record<string, Record<string, number>>;
  /** The newest published date in the table, or null when empty. */
  latestDate: string | null;
}

export const EMPTY_ECB_TABLE: EcbRateTable = { dates: [], rates: {}, latestDate: null };

/**
 * Parse a rate's decimal text into a scaled integer without touching
 * a float: "1.0856" is 1085600, "163.24" is 163240000. Extra digits
 * past the scale round half up. Null when the text is not a positive
 * decimal.
 */
export function parseScaledRate(text: string): number | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (!match) return null;
  const whole = Number(match[1]);
  const frac = match[2] ?? '';
  const kept = (frac + '000000').slice(0, 6);
  let scaled = whole * ECB_RATE_SCALE + Number(kept);
  if (frac.length > 6 && frac[6] >= '5') scaled += 1;
  return scaled > 0 ? scaled : null;
}

/**
 * Parse one ECB feed document (daily or history; the Cube structure
 * is identical) into a rate table. Anything unreadable is skipped
 * section by section and rate by rate: a malformed document yields
 * an empty table, never a guessed rate.
 */
export function parseEcbRates(xml: string): EcbRateTable {
  const rates: Record<string, Record<string, number>> = {};
  if (typeof xml !== 'string') return { ...EMPTY_ECB_TABLE, rates: {} };
  const tagPattern = /<Cube\b([^>]*)>/g;
  let currentDate: string | null = null;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(xml)) !== null) {
    const attrs = match[1];
    const time = /\btime="(\d{4}-\d{2}-\d{2})"/.exec(attrs);
    if (time) {
      currentDate = time[1];
      if (!rates[currentDate]) rates[currentDate] = {};
      continue;
    }
    const currency = /\bcurrency="([A-Z]{3})"/.exec(attrs);
    const rate = /\brate="([0-9.]+)"/.exec(attrs);
    if (currentDate && currency && rate) {
      const scaled = parseScaledRate(rate[1]);
      if (scaled !== null) rates[currentDate][currency[1]] = scaled;
    }
  }
  const dates = Object.keys(rates)
    .filter((d) => Object.keys(rates[d]).length > 0)
    .sort();
  const clean: Record<string, Record<string, number>> = {};
  for (const d of dates) clean[d] = rates[d];
  return {
    dates,
    rates: clean,
    latestDate: dates.length > 0 ? dates[dates.length - 1] : null,
  };
}

/** Merge two tables (history plus today's daily feed): the other
 *  table's sections win on a shared date, since a re-fetch is the
 *  fresher printing of that day. */
export function mergeEcbTables(base: EcbRateTable, other: EcbRateTable): EcbRateTable {
  const rates: Record<string, Record<string, number>> = { ...base.rates };
  // Two partial tables for one date keep both sets of currencies; the newer wins per currency.
  for (const date of other.dates) rates[date] = { ...(rates[date] ?? {}), ...other.rates[date] };
  const dates = Object.keys(rates).sort();
  return {
    dates,
    rates,
    latestDate: dates.length > 0 ? dates[dates.length - 1] : null,
  };
}

/**
 * The published date whose rates apply to a date: the newest table
 * date on or before it, or the table's first date when the date
 * precedes every section. Null when the table is empty.
 */
export function ecbDateFor(table: EcbRateTable, date: string): string | null {
  if (table.dates.length === 0) return null;
  let chosen: string | null = null;
  for (const d of table.dates) {
    if (d <= date) chosen = d;
    else break;
  }
  return chosen ?? table.dates[0];
}

export interface EcbRate {
  /** Scaled rate (units of the currency per one euro). */
  scaled: number;
  /** The published date the rate comes from. */
  rateDate: string;
}

/**
 * The rate for a currency on a date, or null when the table carries
 * no rate for that currency. The euro itself is always 1.0, dated by
 * the section that applies to the date.
 */
export function ecbRateOn(table: EcbRateTable, currency: string, date: string): EcbRate | null {
  const code = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(code)) return null;
  const rateDate = ecbDateFor(table, date);
  if (rateDate === null) return null;
  if (code === 'EUR') return { scaled: ECB_RATE_SCALE, rateDate };
  const scaled = table.rates[rateDate]?.[code];
  return typeof scaled === 'number' ? { scaled, rateDate } : null;
}

// ---------------------------------------------------------------------------
// The cached record: one settings record, id 'ecb-rates', holding the
// parsed table and the date it was fetched. Parsing is defensive
// because the record is device data: a section or rate that is not
// well formed is dropped, never guessed at, and a wholly unreadable
// record is no cache.
// ---------------------------------------------------------------------------

export interface EcbRateCacheRecord {
  id: string;
  fetchedOn: string;
  table: EcbRateTable;
}

export const ECB_CACHE_ID = 'ecb-rates';

export function ecbTableFromRecord(record: unknown): EcbRateCacheRecord | null {
  if (typeof record !== 'object' || record === null) return null;
  const raw = record as { fetchedOn?: unknown; table?: unknown };
  if (typeof raw.fetchedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.fetchedOn)) {
    return null;
  }
  if (typeof raw.table !== 'object' || raw.table === null) return null;
  const rawTable = raw.table as { rates?: unknown };
  if (typeof rawTable.rates !== 'object' || rawTable.rates === null) return null;
  const rates: Record<string, Record<string, number>> = {};
  for (const [date, section] of Object.entries(rawTable.rates as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (typeof section !== 'object' || section === null) continue;
    const clean: Record<string, number> = {};
    for (const [currency, scaled] of Object.entries(section as Record<string, unknown>)) {
      if (/^[A-Z]{3}$/.test(currency) && typeof scaled === 'number' && Number.isFinite(scaled) && scaled > 0) {
        clean[currency] = Math.round(scaled);
      }
    }
    if (Object.keys(clean).length > 0) rates[date] = clean;
  }
  const dates = Object.keys(rates).sort();
  if (dates.length === 0) return null;
  return {
    id: ECB_CACHE_ID,
    fetchedOn: raw.fetchedOn,
    table: { dates, rates, latestDate: dates[dates.length - 1] },
  };
}

export interface ConvertedCents {
  cents: number;
  /** The published date both rates came from. */
  rateDate: string;
}

/**
 * Convert integer minor units between two currencies at the ECB
 * rates for a date. Null when either currency has no rate in the
 * table: an unconvertible amount is reported as itself elsewhere,
 * never converted at an invented rate. Converting a currency into
 * itself needs no rate and returns the amount with the table's
 * applicable date (or the date itself when the table is empty).
 */
export function convertCentsEcb(
  amountCents: number,
  fromCurrency: string,
  toCurrency: string,
  date: string,
  table: EcbRateTable,
): ConvertedCents | null {
  const cents = Number.isFinite(amountCents) ? Math.round(amountCents) : 0;
  const from = typeof fromCurrency === 'string' ? fromCurrency.trim().toUpperCase() : '';
  const to = typeof toCurrency === 'string' ? toCurrency.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return null;
  if (from === to) {
    return { cents, rateDate: ecbDateFor(table, date) ?? date };
  }
  const fromRate = ecbRateOn(table, from, date);
  const toRate = ecbRateOn(table, to, date);
  if (!fromRate || !toRate) return null;
  // Both rates come from the same published section (ecbRateOn picks
  // the section by date alone), so one rate date covers the pair.
  const numerator = cents * toRate.scaled;
  const sign = numerator < 0 ? -1 : 1;
  const abs = Math.abs(numerator);
  // Round half up on the MAGNITUDE: the sign is stripped before the
  // rounding and reapplied after, so a negative amount (a refund
  // credit) rounds away from zero at the half, not toward positive
  // infinity. The fx.ts "half rounds up" wording means this.
  const converted = Math.floor((2 * abs + fromRate.scaled) / (2 * fromRate.scaled));
  return { cents: sign * converted, rateDate: fromRate.rateDate };
}
