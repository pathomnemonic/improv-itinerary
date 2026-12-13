import { describe, expect, it } from 'vitest';
import { PRO_PRODUCTS } from '../supabase/functions/verify-purchase/decide';
import { handleAppleNotification, handleGoogleNotification, secretMatches, type NotifyDeps } from '../supabase/functions/store-notify/handle';

// Fictional ids throughout.
const USER = '8b1f0c3e-5d2a-4c61-9a0e-1b2c3d4e5f60';
const NOW = Date.UTC(2026, 11, 13, 12, 0, 0);
const DAY = 86_400_000;
const MONTHLY = PRO_PRODUCTS[0];
const b64 = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url');
const jws = (p: unknown): string => `${b64({ alg: 'ES256' })}.${b64(p)}.sig`;

async function pem(kind: 'ec' | 'rsa'): Promise<string> {
  const alg = kind === 'ec' ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
  const pair = (await crypto.subtle.generateKey(alg, true, ['sign', 'verify'])) as CryptoKeyPair;
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
  return `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----`;
}

const appleStore = (over: Record<string, unknown> = {}, status = 1) => ({
  environment: 'Production',
  bundleId: 'com.improvitinerary.app',
  data: [{ lastTransactions: [{ status, originalTransactionId: '2000000111', signedTransactionInfo: jws({ bundleId: 'com.improvitinerary.app', productId: MONTHLY, originalTransactionId: '2000000111', appAccountToken: USER, expiresDate: NOW + 30 * DAY, ...over }) }] }],
});
const googleStore = (over: Record<string, unknown> = {}, state = 'SUBSCRIPTION_STATE_ACTIVE') => ({
  subscriptionState: state,
  externalAccountIdentifiers: { obfuscatedExternalAccountId: USER },
  lineItems: [{ productId: MONTHLY, expiryTime: new Date(NOW + 30 * DAY).toISOString() }],
  ...over,
});

async function deps(store: unknown, over: Partial<NotifyDeps> & { status?: number } = {}) {
  const recorded: Array<Record<string, unknown>> = [];
  const calls: string[] = [];
  const d: NotifyDeps = {
    apple: { issuerId: 'i', keyId: 'k', privateKeyPem: await pem('ec'), bundleId: 'com.improvitinerary.app' },
    google: { clientEmail: 'play-service@example.com', privateKeyPem: await pem('rsa'), packageName: 'com.improvitinerary.app' },
    fetchFn: (async (url: string) => {
      calls.push(url);
      if (url.includes('oauth2')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok' }) };
      const status = over.status ?? 200;
      return { ok: status < 300, status, json: async () => store };
    }) as NotifyDeps['fetchFn'],
    nowMs: NOW,
    async record(p) {
      recorded.push(p as unknown as Record<string, unknown>);
      return p.untilIso;
    },
    ...over,
  } as NotifyDeps;
  return { d, recorded, calls };
}

const appleNote = (type: string, id = '2000000111') =>
  ({ signedPayload: jws({ notificationType: type, data: { signedTransactionInfo: jws({ originalTransactionId: id }) } }) });
const googleNote = (n: unknown) => ({ message: { data: Buffer.from(JSON.stringify(n)).toString('base64') } });

describe('shared secret', () => {
  it('matches only the exact secret, and never when none is set', () => {
    expect(secretMatches('abc123', 'abc123')).toBe(true);
    expect(secretMatches('abc124', 'abc123')).toBe(false);
    expect(secretMatches('abc', 'abc123')).toBe(false);
    expect(secretMatches(null, 'abc123')).toBe(false);
    expect(secretMatches('', '')).toBe(false);
  });
});

describe('Apple notifications are a hint, the store is asked', () => {
  it('looks the subscription up and records it for the account the STORE names', async () => {
    const { d, recorded, calls } = await deps(appleStore());
    const r = await handleAppleNotification(appleNote('DID_RENEW'), d);
    expect(r).toEqual({ status: 200, body: { handled: 'recorded' } });
    expect(calls[0]).toContain('/inApps/v1/subscriptions/2000000111');
    expect(recorded[0]).toMatchObject({ userId: USER, store: 'apple', originalId: '2000000111', productId: MONTHLY, untilIso: new Date(NOW + 30 * DAY).toISOString() });
  });

  it('records a refund with its real end, so Pro stops without the app being opened', async () => {
    const { d, recorded } = await deps(appleStore({ revocationDate: NOW - DAY }, 5));
    await handleAppleNotification(appleNote('REFUND'), d);
    expect(recorded[0]).toMatchObject({ untilIso: new Date(NOW - DAY).toISOString() });
  });

  it('does not trust what the payload claims: a forged payload naming another user changes nothing', async () => {
    const forged = { signedPayload: jws({ notificationType: 'DID_RENEW', appAccountToken: 'ffffffff-ffff-4fff-8fff-ffffffffffff', data: { signedTransactionInfo: jws({ originalTransactionId: '2000000111', appAccountToken: 'ffffffff-ffff-4fff-8fff-ffffffffffff', expiresDate: NOW + 999 * DAY }) } }) };
    const { d, recorded } = await deps(appleStore());
    await handleAppleNotification(forged, d);
    expect(recorded[0]).toMatchObject({ userId: USER, untilIso: new Date(NOW + 30 * DAY).toISOString() });
  });

  it('ignores a TEST ping, a payload with no transaction, other apps, other products and untagged purchases', async () => {
    const t = await deps(appleStore());
    expect((await handleAppleNotification(appleNote('TEST'), t.d)).body).toEqual({ handled: 'test' });
    expect(t.calls).toEqual([]);
    const none = await deps(appleStore());
    expect((await handleAppleNotification({ signedPayload: jws({ notificationType: 'DID_RENEW', data: {} }) }, none.d)).body).toEqual({ handled: 'no-transaction' });
    for (const [over, why] of [[{ bundleId: 'com.someone.else' }, 'ignored-wrong-app'], [{ productId: 'com.x.y' }, 'ignored-unknown-product'], [{ appAccountToken: undefined }, 'no-account-tag'], [{ appAccountToken: 'not-a-uuid' }, 'no-account-tag']] as const) {
      const { d, recorded } = await deps(appleStore(over as Record<string, unknown>));
      expect((await handleAppleNotification(appleNote('DID_RENEW'), d)).body).toEqual({ handled: why });
      expect(recorded).toEqual([]);
    }
  });

  it('rejects a body that is not a notification', async () => {
    const { d } = await deps(appleStore());
    expect((await handleAppleNotification({}, d)).status).toBe(400);
    expect((await handleAppleNotification({ signedPayload: 'nonsense' }, d)).status).toBe(400);
    expect((await handleAppleNotification(null, d)).status).toBe(400);
  });

  it('answers 503 so Apple retries when the store cannot be asked, and records nothing', async () => {
    const down = await deps(appleStore(), { status: 500 });
    expect((await handleAppleNotification(appleNote('DID_RENEW'), down.d)).status).toBe(503);
    expect(down.recorded).toEqual([]);
    const unset = await deps(appleStore(), { apple: null });
    expect((await handleAppleNotification(appleNote('DID_RENEW'), unset.d)).status).toBe(503);
    const rejected = await deps(appleStore(), { status: 401 });
    expect((await handleAppleNotification(appleNote('DID_RENEW'), rejected.d)).body).toEqual({ error: 'not-configured' });
  });

  it('handles an unknown transaction as done, not as an error to retry', async () => {
    const { d, recorded } = await deps({}, { status: 404 });
    expect((await handleAppleNotification(appleNote('DID_RENEW'), d)).body).toEqual({ handled: 'unknown-to-apple' });
    expect(recorded).toEqual([]);
  });
});

describe('Google notifications are a hint, the store is asked', () => {
  const sub = { packageName: 'com.improvitinerary.app', subscriptionNotification: { version: '1.0', notificationType: 2, purchaseToken: 'tok-123', subscriptionId: 'x' } };

  it('looks the purchase token up and records it for the account Google names', async () => {
    const { d, recorded, calls } = await deps(googleStore());
    expect((await handleGoogleNotification(googleNote(sub), d)).body).toEqual({ handled: 'recorded' });
    expect(calls.some((c) => c.includes('/tokens/tok-123'))).toBe(true);
    expect(recorded[0]).toMatchObject({ userId: USER, store: 'google', originalId: 'tok-123', productId: MONTHLY });
  });

  it('records an expired subscription with its real end', async () => {
    const { d, recorded } = await deps(googleStore({ lineItems: [{ productId: MONTHLY, expiryTime: new Date(NOW - 2 * DAY).toISOString() }] }, 'SUBSCRIPTION_STATE_EXPIRED'));
    await handleGoogleNotification(googleNote(sub), d);
    expect(recorded[0]).toMatchObject({ untilIso: new Date(NOW - 2 * DAY).toISOString() });
  });

  it('ignores a test notification, one-time products and untagged purchases', async () => {
    const t = await deps(googleStore());
    expect((await handleGoogleNotification(googleNote({ packageName: 'x', testNotification: { version: '1.0' } }), t.d)).body).toEqual({ handled: 'test' });
    expect((await handleGoogleNotification(googleNote({ packageName: 'x', oneTimeProductNotification: { purchaseToken: 'a' } }), t.d)).body).toEqual({ handled: 'no-subscription' });
    expect(t.calls).toEqual([]);
    const untagged = await deps(googleStore({ externalAccountIdentifiers: {} }));
    expect((await handleGoogleNotification(googleNote(sub), untagged.d)).body).toEqual({ handled: 'no-account-tag' });
    expect(untagged.recorded).toEqual([]);
  });

  it('rejects a body that is not a Pub/Sub push', async () => {
    const { d } = await deps(googleStore());
    expect((await handleGoogleNotification({}, d)).status).toBe(400);
    expect((await handleGoogleNotification({ message: { data: '%%%' } }, d)).status).toBe(400);
    expect((await handleGoogleNotification({ message: { data: Buffer.from('"just a string"').toString('base64') } }, d)).status).toBe(400);
  });

  it('answers 503 so Google retries when the store cannot be asked', async () => {
    const { d, recorded } = await deps(googleStore(), { status: 500 });
    expect((await handleGoogleNotification(googleNote(sub), d)).status).toBe(503);
    expect(recorded).toEqual([]);
  });
});
