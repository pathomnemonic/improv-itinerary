// What Pro is and how it is offered. Pure: no store, no network, no DOM, so every sentence a traveler
// is shown before paying is tested. Prices are NEVER written here: they come from the store's own
// product (priceString), so they are always the real, localized price. Only the product ids, the
// cadence each one means, and the plain words live here.
//
// Pro in this build: cloud reading of a pasted confirmation (services/parse.ts tier 3), the one
// feature with a real cost each time it runs. Everything else in the app stays free. The paywall lists
// exactly that and nothing more, so it never promises what the build does not do.

export const PRO_MONTHLY_ID = 'com.improvitinerary.app.pro.monthly';
export const PRO_YEARLY_ID = 'com.improvitinerary.app.pro.yearly';
export const PRO_PRODUCT_IDS: readonly string[] = [PRO_MONTHLY_ID, PRO_YEARLY_ID];

export type Platform = 'ios' | 'android' | 'web';
export type Cadence = 'month' | 'year';

/** One subscription product as the store reports it. */
export interface StoreProduct {
  id: string;
  title: string;
  price: number;
  /** The store's own localized price text, shown as is. */
  priceString: string;
  currencyCode: string;
  /** Google Play only: the base plan and offer to buy. Opaque; passed back to the store. */
  planIdentifier?: string;
  offerToken?: string;
}

export interface PlanOption {
  id: string;
  name: 'Monthly' | 'Yearly';
  cadence: Cadence;
  priceString: string;
  /** "Save 31% against paying monthly", only when both prices are known in one currency. */
  saving: string | null;
  /** "About 3.33 a month", only for the yearly plan. */
  perMonth: string | null;
}

export const PRO_BENEFITS: readonly string[] = [
  'Cloud reading. When the rules on your phone and a model on your phone cannot read a pasted flight or stay confirmation, Pro sends just that pasted text to a cloud model to try again. It is the one part of the app that costs money each time it runs.',
];

export const PRO_FREE_NOTE =
  'Everything else stays free: planning, the bench, tickets, maps, sync and sharing do not need Pro.';

export function cadenceOf(id: string): Cadence | null {
  if (id === PRO_MONTHLY_ID) return 'month';
  if (id === PRO_YEARLY_ID) return 'year';
  return null;
}

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return amount.toFixed(2) + ' ' + currency;
  }
}

/** Monthly then yearly, only the products Pro is sold as, with an honest saving when it can be computed. */
export function planOptions(products: readonly StoreProduct[]): PlanOption[] {
  const byId = new Map<string, StoreProduct>();
  for (const p of products) if (!byId.has(p.id)) byId.set(p.id, p);
  const monthly = byId.get(PRO_MONTHLY_ID);
  const yearly = byId.get(PRO_YEARLY_ID);
  const out: PlanOption[] = [];
  if (monthly) {
    out.push({ id: monthly.id, name: 'Monthly', cadence: 'month', priceString: monthly.priceString, saving: null, perMonth: null });
  }
  if (yearly) {
    let saving: string | null = null;
    let perMonth: string | null = null;
    if (yearly.price > 0) perMonth = 'About ' + money(yearly.price / 12, yearly.currencyCode) + ' a month';
    if (monthly && monthly.currencyCode === yearly.currencyCode && monthly.price > 0 && yearly.price > 0) {
      const pct = Math.round((1 - yearly.price / (monthly.price * 12)) * 100);
      if (pct >= 5) saving = 'Save ' + pct + '% against paying monthly';
    }
    out.push({ id: yearly.id, name: 'Yearly', cadence: 'year', priceString: yearly.priceString, saving, perMonth });
  }
  return out;
}

/** The renewal terms Apple and Google require next to the buy button, in plain words. */
export function renewalNote(option: PlanOption | null, platform: Platform): string {
  const every = option ? 'every ' + option.cadence + ' at ' + option.priceString : 'at the price shown';
  if (platform === 'android') {
    return (
      'Payment is charged to your Google Play account. Pro renews automatically ' + every +
      ' until you cancel. Cancel any time in Google Play, under Payments and subscriptions, then Subscriptions. ' +
      'Cancelling stops the next renewal; you keep Pro until the period you paid for ends.'
    );
  }
  return (
    'Payment is charged to your Apple ID when you confirm. Pro renews automatically ' + every +
    ' unless you cancel at least 24 hours before the period ends. Cancel any time in your Apple ID settings, under Subscriptions. ' +
    'Cancelling stops the next renewal; you keep Pro until the period you paid for ends.'
  );
}

export type PurchaseFailure = 'cancelled' | 'pending' | 'other';

/** Sort a store error into what the traveler should be told. A cancel is not an error. */
export function purchaseFailureKind(error: unknown): PurchaseFailure {
  const e = (error ?? {}) as { code?: unknown; message?: unknown };
  const text = String(e.code ?? '') + ' ' + String(e.message ?? error ?? '');
  if (/USER_CANCELED|userCancelled|user cancel|cancell?ed|1001/i.test(text)) return 'cancelled';
  if (/PURCHASE_PENDING|pending|ask to buy|deferred/i.test(text)) return 'pending';
  return 'other';
}

/** Where the traveler manages or cancels a subscription, by the store it was bought in. */
export function storeName(source: string | null, platform: Platform): 'App Store' | 'Google Play' | null {
  if (source === 'apple') return 'App Store';
  if (source === 'google') return 'Google Play';
  if (source === null && platform === 'ios') return 'App Store';
  if (source === null && platform === 'android') return 'Google Play';
  return null;
}
