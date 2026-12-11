// The request logic of verify-purchase, pure over injected dependencies so it is tested without Deno,
// a network or a database. index.ts wires the real ones.
//
// Request (POST, signed in caller):
//   { store: 'apple',  transactionId: string }   a purchase or restore on iOS
//   { store: 'google', purchaseToken: string }   a purchase or restore on Android
//   { refresh: true }                            re-ask the store about this account's recorded
//                                                purchase (renewals, expiry, refunds); no store data sent
// Reply: { status: 'active' | 'inactive' | 'none', until: ISO | null } or { error }.
//   error: 'bad-request' (400), 'other-account' (403), 'not-found' (404), 'wrong-app' | 'unknown-product' (422),
//          'store-unavailable' | 'not-configured' (503). A 503 changes nothing.

import { decidePurchase, PRO_PRODUCTS, type Store } from './decide.ts';
import {
  appleAccess,
  lookupAppleSubscription,
  StoreConfigError,
  StoreUnavailableError,
  type AppStoreCreds,
  type FetchFn,
} from './apple-store.ts';
import { googleAccess, lookupGoogleSubscription, type GFetch, type GoogleCreds } from './google-play.ts';

export interface Deps {
  userId: string;
  apple: AppStoreCreds | null;
  google: GoogleCreds | null;
  fetchFn: FetchFn & GFetch;
  nowMs: number;
  /** Writes the purchase and the account's entitlement; returns the effective end (ISO). */
  record(p: { store: Store; originalId: string; productId: string; untilIso: string; environment: string }): Promise<string>;
  /** The newest purchase recorded for this account. */
  latest(): Promise<{ store: Store; originalId: string } | null>;
}

export interface Reply {
  status: number;
  body: Record<string, unknown>;
}

const err = (status: number, error: string): Reply => ({ status, body: { error } });

export async function verifyPurchase(input: unknown, d: Deps): Promise<Reply> {
  const o = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  let store: Store;
  let key: string;
  if (o.refresh === true) {
    const last = await d.latest();
    if (!last) return { status: 200, body: { status: 'none', until: null } };
    store = last.store;
    key = last.originalId;
  } else if (o.store === 'apple' && typeof o.transactionId === 'string' && o.transactionId.length > 0 && o.transactionId.length < 64) {
    store = 'apple';
    key = o.transactionId;
  } else if (o.store === 'google' && typeof o.purchaseToken === 'string' && o.purchaseToken.length > 0 && o.purchaseToken.length < 2048) {
    store = 'google';
    key = o.purchaseToken;
  } else {
    return err(400, 'bad-request');
  }

  const nowSec = Math.floor(d.nowMs / 1000);
  try {
    if (store === 'apple') {
      if (!d.apple) return err(503, 'not-configured');
      const sub = await lookupAppleSubscription(key, d.apple, d.fetchFn, nowSec);
      if (!sub) return err(404, 'not-found');
      const access = appleAccess(sub);
      const dec = decidePurchase({
        userId: d.userId,
        accountTag: sub.appAccountToken,
        productId: sub.productId,
        allowedProducts: PRO_PRODUCTS,
        appMatches: sub.bundleId === d.apple.bundleId,
        entitledNow: access.entitledNow,
        untilMs: access.untilMs,
        nowMs: d.nowMs,
      });
      return await finish(d, store, sub.originalTransactionId, sub.productId, sub.environment, dec);
    }
    if (!d.google) return err(503, 'not-configured');
    const sub = await lookupGoogleSubscription(key, d.google, d.fetchFn, nowSec);
    if (!sub) return err(404, 'not-found');
    const access = googleAccess(sub);
    const dec = decidePurchase({
      userId: d.userId,
      accountTag: sub.accountTag,
      productId: sub.productId,
      allowedProducts: PRO_PRODUCTS,
      appMatches: sub.packageName === d.google.packageName,
      entitledNow: access.entitledNow,
      untilMs: access.untilMs,
      nowMs: d.nowMs,
    });
    return await finish(d, store, sub.purchaseToken, sub.productId, sub.environment, dec);
  } catch (e) {
    if (e instanceof StoreConfigError) return err(503, 'not-configured');
    if (e instanceof StoreUnavailableError) return err(503, 'store-unavailable');
    return err(503, 'store-unavailable');
  }
}

async function finish(
  d: Deps,
  store: Store,
  originalId: string,
  productId: string,
  environment: string,
  dec: ReturnType<typeof decidePurchase>,
): Promise<Reply> {
  if (!dec.ok) {
    if (dec.reason === 'other-account') return err(403, 'other-account');
    if (dec.reason === 'no-expiry') return err(503, 'store-unavailable');
    return err(422, dec.reason);
  }
  const until = await d.record({ store, originalId, productId, untilIso: dec.untilIso, environment });
  const active = dec.active || Date.parse(until) > d.nowMs;
  return { status: 200, body: { status: active ? 'active' : 'inactive', until } };
}
