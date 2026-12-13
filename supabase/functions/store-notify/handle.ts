// store-notify: App Store Server Notifications (V2) and Google Play real time developer notifications.
// They tell the server that a subscription renewed, lapsed or was refunded while the phone is closed.
//
// The notification is only a HINT. Its content is never trusted (an Apple signedPayload is not
// signature checked here, a Google push is just base64 JSON): all it gives us is the key of a
// subscription, and we then ask the store directly, authenticated, exactly as verify-purchase does.
// The owner is the account tag the STORE reports on that purchase (the Supabase user id the app set when
// it was bought), so a forged notification can at worst make us look up a real purchase and record what
// the store says about it. A shared secret in the URL keeps strangers from making us spend store calls.
//
// Replies: 200 for anything handled or deliberately ignored (so the store stops retrying), 503 when the
// store could not be asked (so it retries), 401 for a bad secret.

import { decidePurchase, PRO_PRODUCTS, type Store } from '../verify-purchase/decide.ts';
import {
  appleAccess,
  jwsPayload,
  lookupAppleSubscription,
  StoreConfigError,
  type AppStoreCreds,
  type FetchFn,
} from '../verify-purchase/apple-store.ts';
import { googleAccess, lookupGoogleSubscription, type GFetch, type GoogleCreds } from '../verify-purchase/google-play.ts';

export interface NotifyDeps {
  apple: AppStoreCreds | null;
  google: GoogleCreds | null;
  fetchFn: FetchFn & GFetch;
  nowMs: number;
  record(p: { userId: string; store: Store; originalId: string; productId: string; untilIso: string; environment: string }): Promise<string>;
}

export interface NotifyReply {
  status: number;
  body: Record<string, unknown>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ok = (note: string): NotifyReply => ({ status: 200, body: { handled: note } });

/** Constant time comparison of the URL secret. An unset secret never matches. */
export function secretMatches(given: string | null, expected: string): boolean {
  if (!expected || given === null || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export async function handleAppleNotification(body: unknown, d: NotifyDeps): Promise<NotifyReply> {
  const o = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const outer = jwsPayload(o.signedPayload);
  if (!outer) return { status: 400, body: { error: 'bad-request' } };
  if (outer.notificationType === 'TEST') return ok('test');
  const data = typeof outer.data === 'object' && outer.data !== null ? (outer.data as Record<string, unknown>) : {};
  const tx = jwsPayload(data.signedTransactionInfo);
  const id = tx && typeof tx.originalTransactionId === 'string' ? tx.originalTransactionId : '';
  if (!id || id.length >= 64) return ok('no-transaction');
  if (!d.apple) return { status: 503, body: { error: 'not-configured' } };
  try {
    const sub = await lookupAppleSubscription(id, d.apple, d.fetchFn, Math.floor(d.nowMs / 1000));
    if (!sub) return ok('unknown-to-apple');
    if (!sub.appAccountToken || !UUID.test(sub.appAccountToken)) return ok('no-account-tag');
    const access = appleAccess(sub);
    const dec = decidePurchase({
      userId: sub.appAccountToken,
      accountTag: sub.appAccountToken,
      productId: sub.productId,
      allowedProducts: PRO_PRODUCTS,
      appMatches: sub.bundleId === d.apple.bundleId,
      entitledNow: access.entitledNow,
      untilMs: access.untilMs,
      nowMs: d.nowMs,
    });
    if (!dec.ok) return ok('ignored-' + dec.reason);
    await d.record({ userId: sub.appAccountToken, store: 'apple', originalId: sub.originalTransactionId, productId: sub.productId, untilIso: dec.untilIso, environment: sub.environment });
    return ok('recorded');
  } catch (e) {
    return { status: 503, body: { error: e instanceof StoreConfigError ? 'not-configured' : 'store-unavailable' } };
  }
}

export async function handleGoogleNotification(body: unknown, d: NotifyDeps): Promise<NotifyReply> {
  const o = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const msg = typeof o.message === 'object' && o.message !== null ? (o.message as Record<string, unknown>) : null;
  if (!msg || typeof msg.data !== 'string') return { status: 400, body: { error: 'bad-request' } };
  let note: Record<string, unknown>;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(msg.data), (c) => c.charCodeAt(0))));
    if (typeof parsed !== 'object' || parsed === null) throw new Error('shape');
    note = parsed as Record<string, unknown>;
  } catch {
    return { status: 400, body: { error: 'bad-request' } };
  }
  if (note.testNotification) return ok('test');
  const sn = typeof note.subscriptionNotification === 'object' && note.subscriptionNotification !== null
    ? (note.subscriptionNotification as Record<string, unknown>)
    : null;
  const token = sn && typeof sn.purchaseToken === 'string' ? sn.purchaseToken : '';
  if (!token || token.length >= 2048) return ok('no-subscription');
  if (!d.google) return { status: 503, body: { error: 'not-configured' } };
  try {
    const sub = await lookupGoogleSubscription(token, d.google, d.fetchFn, Math.floor(d.nowMs / 1000));
    if (!sub) return ok('unknown-to-google');
    if (!sub.accountTag || !UUID.test(sub.accountTag)) return ok('no-account-tag');
    const access = googleAccess(sub);
    const dec = decidePurchase({
      userId: sub.accountTag,
      accountTag: sub.accountTag,
      productId: sub.productId,
      allowedProducts: PRO_PRODUCTS,
      appMatches: sub.packageName === d.google.packageName,
      entitledNow: access.entitledNow,
      untilMs: access.untilMs,
      nowMs: d.nowMs,
    });
    if (!dec.ok) return ok('ignored-' + dec.reason);
    await d.record({ userId: sub.accountTag, store: 'google', originalId: sub.purchaseToken, productId: sub.productId, untilIso: dec.untilIso, environment: sub.environment });
    return ok('recorded');
  } catch (e) {
    return { status: 503, body: { error: e instanceof StoreConfigError ? 'not-configured' : 'store-unavailable' } };
  }
}
