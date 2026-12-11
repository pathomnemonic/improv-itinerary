// The one decision verify-purchase makes, pure so it is tested without a network. The store itself
// (App Store Server API, Google Play Developer API) has already answered; this checks that the answer
// is about THIS app, a Pro product, and THIS signed in account, then says whether Pro is active and
// until when.
//
// Account binding: the app tags every purchase with the signed in user's id (Apple appAccountToken,
// Google obfuscatedExternalAccountId). A purchase tagged with a different id is refused, so a
// transaction id or token that is not yours cannot be claimed. A subscription belongs to the account
// that bought it.

export type Store = 'apple' | 'google';

export interface StoreFacts {
  userId: string;
  /** The store's account tag on the purchase, or null when it has none. */
  accountTag: string | null;
  productId: string | null;
  allowedProducts: readonly string[];
  /** The bundle id or package name on the purchase matches this app. */
  appMatches: boolean;
  /** The store says the subscription gives access right now (active, grace period, not revoked). */
  entitledNow: boolean;
  /** End of paid access in ms since epoch (including any grace period), or null when unknown. */
  untilMs: number | null;
  nowMs: number;
}

export type Decision =
  | { ok: true; active: boolean; untilIso: string }
  | { ok: false; reason: 'wrong-app' | 'unknown-product' | 'other-account' | 'no-expiry' };

export function decidePurchase(f: StoreFacts): Decision {
  if (!f.appMatches) return { ok: false, reason: 'wrong-app' };
  if (!f.productId || !f.allowedProducts.includes(f.productId)) return { ok: false, reason: 'unknown-product' };
  if (!f.accountTag || f.accountTag.toLowerCase() !== f.userId.toLowerCase()) return { ok: false, reason: 'other-account' };
  if (f.untilMs === null || !Number.isFinite(f.untilMs)) return { ok: false, reason: 'no-expiry' };
  const active = f.entitledNow && f.untilMs > f.nowMs;
  // A lapsed or refunded subscription is recorded with its real end, never a future date.
  const end = active ? f.untilMs : Math.min(f.untilMs, f.nowMs);
  return { ok: true, active, untilIso: new Date(end).toISOString() };
}

/** The product ids Pro can be bought as. Kept in sync with src/core/pro-offer.ts. */
export const PRO_PRODUCTS: readonly string[] = [
  'com.improvitinerary.app.pro.monthly',
  'com.improvitinerary.app.pro.yearly',
];
