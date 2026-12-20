// Offline currency conversion from traveler set rates (ideal form
// round 1, proposal 27). There is no FX feed and this module never
// fetches one: every rate here was typed in by the traveler, is stored
// device local only (the repo's settings collection, the packing
// template pattern; settings never syncs and never enters a share or
// edition payload), and carries the date it was set so a conversion
// can always say how old its rate is. Where no rate exists for a
// currency, nothing is converted and nothing is estimated.
//
// RATE DIRECTION: a rate is the number of HOME currency units per ONE
// unit of the foreign currency. EUR to USD at 1.08 means 1 EUR is
// worth 1.08 USD, and converting multiplies the foreign amount by the
// rate. The home currency is the traveler's own, chosen by them in
// the Money view; it is a device local setting, not trip model.
//
// ROUNDING RULE: all conversion math is integer cents. A major unit
// amount is first rounded to cents with Math.round(amount * 100)
// (the same conversion money.ts uses for cost splits), the cents are
// multiplied by the rate, and the result is rounded to the nearest
// cent with Math.round, so a half cent rounds up (toward positive
// infinity). Callers convert a total once; converting line items and
// summing the results would round repeatedly and drift.

import type { MoneyView } from './money';
import type { CurrencyTotal } from './rollup';

export interface FxRate {
  /** The foreign currency code, normalized (trimmed, upper case). */
  currency: string;
  /** The traveler's home currency code, normalized. */
  homeCurrency: string;
  /** Home currency units per one unit of the foreign currency. */
  homePerUnit: number;
  /** ISO date (YYYY-MM-DD) the traveler set this rate. */
  setOn: string;
}

export interface FxSettings {
  homeCurrency: string | null;
  /** Rates keyed by foreign currency code. */
  rates: Record<string, FxRate>;
  /** Optional: the traveler's own estimate of what their card or bank
   *  adds on foreign spend, as a percent (0 to 10). Never applied to a
   *  total; it only feeds a separate estimate line. */
  cardFeePercent?: number;
}

export const EMPTY_FX_SETTINGS: FxSettings = { homeCurrency: null, rates: {} };

/** Trimmed upper case code, or null when it is not a 3 letter code. */
export function normalizeCurrencyCode(code: string | null | undefined): string | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(trimmed) ? trimmed : null;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Build a rate from traveler input, or null when the input cannot be
 * a rate: an unreadable or non positive number, a currency that is
 * not a 3 letter code, a rate against the home currency itself, or a
 * set date that is not an ISO date.
 */
export function makeFxRate(
  currency: string,
  homeCurrency: string,
  homePerUnit: number,
  setOn: string,
): FxRate | null {
  const foreign = normalizeCurrencyCode(currency);
  const home = normalizeCurrencyCode(homeCurrency);
  if (foreign === null || home === null || foreign === home) return null;
  if (typeof homePerUnit !== 'number' || !Number.isFinite(homePerUnit) || homePerUnit <= 0) {
    return null;
  }
  if (!isIsoDate(setOn)) return null;
  return { currency: foreign, homeCurrency: home, homePerUnit, setOn };
}

/** Convert integer foreign cents to integer home cents at the rate. */
export function convertCents(amountCents: number, rate: FxRate): number {
  const cents = Number.isFinite(amountCents) ? Math.round(amountCents) : 0;
  return Math.round(cents * rate.homePerUnit);
}

/** Convert a major unit amount at the rate, through integer cents. */
export function convertAmount(amount: number, rate: FxRate): number {
  if (!Number.isFinite(amount)) return 0;
  return convertCents(Math.round(amount * 100), rate) / 100;
}

/** The rate for a currency, or null when the traveler has set none. */
export function rateFor(settings: FxSettings, currency: string): FxRate | null {
  if (!settings || typeof settings.rates !== 'object' || settings.rates === null) return null;
  const code = normalizeCurrencyCode(currency);
  if (code === null) return null;
  const rate = settings.rates[code];
  if (!rate) return null;
  // A stored rate only converts into the settings' current home
  // currency: after a home currency change, a rate recorded against
  // the old home would silently convert into the wrong currency. A
  // cleared home currency (null) means no rate applies either: there
  // is no home to convert into, so the rates recorded against the old
  // home stay inert rather than reviving.
  if (settings.homeCurrency === null || rate.homeCurrency !== settings.homeCurrency) {
    return null;
  }
  return rate;
}

/** Set (or replace) one rate in a settings value; returns a new value. */
export function withRate(settings: FxSettings, rate: FxRate): FxSettings {
  return {
    ...settings,
    homeCurrency: settings.homeCurrency ?? rate.homeCurrency,
    rates: { ...settings.rates, [rate.currency]: rate },
  };
}

/** Remove one currency's rate; returns a new value. */
export function withoutRate(settings: FxSettings, currency: string): FxSettings {
  const code = normalizeCurrencyCode(currency);
  if (code === null || !(code in settings.rates)) return settings;
  const rates = { ...settings.rates };
  delete rates[code];
  return { ...settings, rates };
}

/** Change the home currency. Existing rates stay recorded against the
 *  home they were set for and stop applying (see rateFor) until the
 *  traveler re-enters them; clearing the home stops every rate
 *  applying. Nothing is silently reinterpreted. */
export function withHomeCurrency(settings: FxSettings, homeCurrency: string | null): FxSettings {
  return {
    homeCurrency: homeCurrency === null ? null : normalizeCurrencyCode(homeCurrency),
    rates: { ...settings.rates },
    ...(settings.cardFeePercent !== undefined ? { cardFeePercent: settings.cardFeePercent } : {}),
  };
}

/** The most a card or bank fee percent can be set to. */
export const MAX_CARD_FEE_PERCENT = 10;

/** A usable fee percent: finite, 0 to 10. Anything else is null. */
export function normalizeCardFeePercent(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < 0 || value > MAX_CARD_FEE_PERCENT) return null;
  return value;
}

/** Set or clear the card fee percent. An unusable value clears it. */
export function withCardFee(settings: FxSettings, percent: number | null): FxSettings {
  const { cardFeePercent: _old, ...rest } = settings;
  void _old;
  const fee = normalizeCardFeePercent(percent);
  return fee === null || fee === 0 ? { ...rest } : { ...rest, cardFeePercent: fee };
}

/** Estimated card fees on the foreign spend inside the bottom line, in
 *  home cents, or null when no fee is set or there is no foreign spend.
 *  Shown on its own line, never added into any total. */
export function estimatedCardFeeCents(
  line: HomeBottomLine | null,
  settings: FxSettings,
): number | null {
  if (!line) return null;
  const fee = normalizeCardFeePercent(settings.cardFeePercent);
  if (fee === null || fee === 0) return null;
  if (line.convertedForeignCents <= 0) return null;
  return Math.round((line.convertedForeignCents * fee) / 100);
}

// ---------------------------------------------------------------------------
// The stored record: one settings record, id 'fx-rates', holding the
// home currency and the rate list. Parsing is defensive because the
// record is device data: anything unreadable is dropped rate by rate,
// never guessed at, and a wholly unreadable record is no settings.
// ---------------------------------------------------------------------------

export interface FxSettingsRecord {
  id: string;
  homeCurrency: string | null;
  rates: FxRate[];
  cardFeePercent?: number;
}

export const FX_SETTINGS_ID = 'fx-rates';

export function fxSettingsToRecord(settings: FxSettings): FxSettingsRecord {
  return {
    id: FX_SETTINGS_ID,
    homeCurrency: settings.homeCurrency,
    rates: Object.values(settings.rates).sort((a, b) =>
      a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0,
    ),
    ...(settings.cardFeePercent !== undefined ? { cardFeePercent: settings.cardFeePercent } : {}),
  };
}

export function fxSettingsFromRecord(record: unknown): FxSettings {
  if (typeof record !== 'object' || record === null) return { ...EMPTY_FX_SETTINGS, rates: {} };
  const raw = record as { homeCurrency?: unknown; rates?: unknown };
  const homeCurrency = normalizeCurrencyCode(
    typeof raw.homeCurrency === 'string' ? raw.homeCurrency : null,
  );
  const rates: Record<string, FxRate> = {};
  if (Array.isArray(raw.rates)) {
    for (const entry of raw.rates) {
      if (typeof entry !== 'object' || entry === null) continue;
      const e = entry as Partial<FxRate>;
      const rate = makeFxRate(
        typeof e.currency === 'string' ? e.currency : '',
        typeof e.homeCurrency === 'string' ? e.homeCurrency : '',
        typeof e.homePerUnit === 'number' ? e.homePerUnit : NaN,
        typeof e.setOn === 'string' ? e.setOn : '',
      );
      if (rate) rates[rate.currency] = rate;
    }
  }
  const fee = normalizeCardFeePercent((raw as { cardFeePercent?: unknown }).cardFeePercent);
  return fee === null || fee === 0 ? { homeCurrency, rates } : { homeCurrency, rates, cardFeePercent: fee };
}

// ---------------------------------------------------------------------------
// Converted totals for the Money view: display only. One entry per
// original total whose currency has a traveler set rate; currencies
// with no rate produce no entry at all, so the view shows nothing
// rather than an estimate. The label names the rate's age plainly.
// ---------------------------------------------------------------------------

export interface ConvertedTotal {
  currency: string;
  /** The original total, in its own currency. */
  amount: number;
  homeCurrency: string;
  /** The converted total, in home currency major units. */
  convertedAmount: number;
  rate: FxRate;
  /** Plain label, e.g. "Converted at your rate set on 2026-11-20". */
  label: string;
}

function formatAmount(amount: number): string {
  return amount.toFixed(2);
}

export function convertedLabel(rate: FxRate): string {
  return 'Converted at your rate set on ' + rate.setOn;
}

export function convertedTotals(
  totals: readonly CurrencyTotal[],
  settings: FxSettings,
): ConvertedTotal[] {
  const out: ConvertedTotal[] = [];
  for (const total of totals) {
    const rate = rateFor(settings, total.currency);
    if (!rate) continue;
    const convertedAmount = convertAmount(total.amount, rate);
    // A conversion that rounds to zero (a 1 cent total at a small
    // rate) shows nothing rather than a converted total of 0.
    if (convertedAmount === 0) continue;
    out.push({
      currency: total.currency,
      amount: total.amount,
      homeCurrency: rate.homeCurrency,
      convertedAmount,
      rate,
      label: convertedLabel(rate),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The bottom line: the Money view's total spend as ONE figure in the
// home currency, the headline the per currency totals sit under. Home
// currency spend counts as itself; every foreign total is converted
// once, as a total, at its traveler set rate (the convertedTotals rule:
// converting line items would round repeatedly and drift). A total
// whose currency has no rate is never estimated: it stays out of the
// figure and is named in unconverted, so the headline never silently
// understates the trip. With no home currency chosen there is no
// bottom line at all.
// ---------------------------------------------------------------------------

export interface HomeBottomLine {
  homeCurrency: string;
  /** The bottom line, in home currency cents. */
  totalCents: number;
  /** Foreign currencies whose totals are inside the figure. */
  convertedCurrencies: string[];
  /** Spend totals no rate could convert, in their own currencies. */
  unconverted: CurrencyTotal[];
  /** Home cents that came from converted foreign totals. */
  convertedForeignCents: number;
}

export function homeBottomLine(view: MoneyView, settings: FxSettings): HomeBottomLine | null {
  if (!settings) return null;
  const home = normalizeCurrencyCode(settings.homeCurrency);
  if (home === null) return null;
  if (view.spendByCurrency.length === 0) return null;
  let totalCents = 0;
  const convertedCurrencies: string[] = [];
  const unconverted: CurrencyTotal[] = [];
  let convertedForeignCents = 0;
  for (const spend of view.spendByCurrency) {
    const cents = Math.round(spend.total * 100);
    if (spend.currency === home) {
      totalCents += cents;
      continue;
    }
    const rate = rateFor(settings, spend.currency);
    if (rate) {
      const home$ = convertCents(cents, rate);
      totalCents += home$;
      convertedForeignCents += home$;
      convertedCurrencies.push(spend.currency);
    } else {
      unconverted.push({ currency: spend.currency, amount: spend.total, itemCount: 0 });
    }
  }
  return { homeCurrency: home, totalCents, convertedCurrencies, unconverted, convertedForeignCents };
}

/** One display line for a converted total: "≈ 310.50 USD · Converted at
 *  your rate set on 2026-11-20". The view renders this beside the
 *  original currency total it belongs to. */
export function convertedLine(converted: ConvertedTotal): string {
  return (
    '≈ ' +
    formatAmount(converted.convertedAmount) +
    ' ' +
    converted.homeCurrency +
    ' · ' +
    converted.label
  );
}

/**
 * Every currency the trip's money data carries: spend totals, still
 * due totals, stay cost and balance currencies. Sorted, deduplicated.
 * The Money view offers a rate editor for each of these (except the
 * home currency itself, which needs none).
 */
export function currenciesInMoneyView(view: MoneyView): string[] {
  const codes = new Set<string>();
  for (const t of view.spendByCurrency) codes.add(t.currency);
  for (const t of view.stillDueByCurrency) codes.add(t.currency);
  for (const stay of view.balancesDue) {
    if (stay.currency) codes.add(stay.currency);
    if (stay.balanceCurrency) codes.add(stay.balanceCurrency);
  }
  return Array.from(codes).sort();
}
