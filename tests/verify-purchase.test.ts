import { describe, expect, it } from 'vitest';
import { decidePurchase, PRO_PRODUCTS } from '../supabase/functions/verify-purchase/decide';
import { appStoreJwt, appleAccess, lookupAppleSubscription } from '../supabase/functions/verify-purchase/apple-store';
import { googleAccess, lookupGoogleSubscription, serviceAccountAssertion } from '../supabase/functions/verify-purchase/google-play';
import { verifyPurchase, type Deps } from '../supabase/functions/verify-purchase/handle';
import { callerHasPro } from '../supabase/functions/parse-document/pro-check';

const USER = '8b1f0c3e-5d2a-4c61-9a0e-1b2c3d4e5f60';
const OTHER = '11111111-2222-4333-8444-555555555555';
const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
const DAY = 86_400_000;
const MONTHLY = PRO_PRODUCTS[0];

const b64 = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url');
const jws = (payload: unknown): string => `${b64({ alg: 'ES256' })}.${b64(payload)}.sig`;

async function pem(kind: 'ec' | 'rsa'): Promise<string> {
  const alg = kind === 'ec' ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
  const pair = (await crypto.subtle.generateKey(alg, true, ['sign', 'verify'])) as CryptoKeyPair;
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
  return `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----`;
}

const facts = (over: Partial<Parameters<typeof decidePurchase>[0]> = {}) => ({
  userId: USER,
  accountTag: USER,
  productId: MONTHLY,
  allowedProducts: PRO_PRODUCTS,
  appMatches: true,
  entitledNow: true,
  untilMs: NOW + 30 * DAY,
  nowMs: NOW,
  ...over,
});

describe('decidePurchase', () => {
  it('accepts this app, a Pro product, this account, paid through a future date', () => {
    const d = decidePurchase(facts());
    expect(d).toEqual({ ok: true, active: true, untilIso: new Date(NOW + 30 * DAY).toISOString() });
  });

  it('refuses another app, an unknown product and another account', () => {
    expect(decidePurchase(facts({ appMatches: false }))).toEqual({ ok: false, reason: 'wrong-app' });
    expect(decidePurchase(facts({ productId: 'com.other.thing' }))).toEqual({ ok: false, reason: 'unknown-product' });
    expect(decidePurchase(facts({ accountTag: OTHER }))).toEqual({ ok: false, reason: 'other-account' });
    expect(decidePurchase(facts({ accountTag: null }))).toEqual({ ok: false, reason: 'other-account' });
  });

  it('compares the account tag without regard to case', () => {
    expect(decidePurchase(facts({ accountTag: USER.toUpperCase() })).ok).toBe(true);
  });

  it('records a lapsed or refunded subscription with its real end, never in the future', () => {
    const lapsed = decidePurchase(facts({ entitledNow: false, untilMs: NOW + 10 * DAY }));
    expect(lapsed).toEqual({ ok: true, active: false, untilIso: new Date(NOW).toISOString() });
    const old = decidePurchase(facts({ entitledNow: false, untilMs: NOW - 3 * DAY }));
    expect(old).toEqual({ ok: true, active: false, untilIso: new Date(NOW - 3 * DAY).toISOString() });
  });

  it('is not active when the store says entitled but the end has passed', () => {
    expect(decidePurchase(facts({ untilMs: NOW - 1 }))).toMatchObject({ ok: true, active: false });
  });

  it('refuses an answer with no expiry', () => {
    expect(decidePurchase(facts({ untilMs: null }))).toEqual({ ok: false, reason: 'no-expiry' });
  });
});

function appleBody(over: Record<string, unknown> = {}, status = 1, renewal: unknown = null) {
  return {
    environment: 'Production',
    bundleId: 'com.improvitinerary.app',
    data: [
      {
        subscriptionGroupIdentifier: '21000000',
        lastTransactions: [
          {
            status,
            originalTransactionId: '2000000111',
            signedTransactionInfo: jws({
              bundleId: 'com.improvitinerary.app',
              productId: MONTHLY,
              originalTransactionId: '2000000111',
              appAccountToken: USER,
              expiresDate: NOW + 30 * DAY,
              ...over,
            }),
            signedRenewalInfo: renewal ? jws(renewal) : undefined,
          },
        ],
      },
    ],
  };
}

const creds = async () => ({ issuerId: 'issuer-1', keyId: 'KEY123', privateKeyPem: await pem('ec'), bundleId: 'com.improvitinerary.app' });

describe('Apple App Store Server lookup', () => {
  it('signs an ES256 token with the key id, issuer, audience and bundle id', async () => {
    const jwt = await appStoreJwt(await creds(), 1_800_000_000);
    const [h, p] = jwt.split('.').slice(0, 2).map((s) => JSON.parse(Buffer.from(s, 'base64url').toString()));
    expect(h).toEqual({ alg: 'ES256', kid: 'KEY123', typ: 'JWT' });
    expect(p).toMatchObject({ iss: 'issuer-1', aud: 'appstoreconnect-v1', bid: 'com.improvitinerary.app', iat: 1_800_000_000 });
    expect(p.exp - p.iat).toBeLessThanOrEqual(3600);
  });

  it('asks production first and falls back to the sandbox on not found', async () => {
    const calls: string[] = [];
    const fetchFn = async (url: string) => {
      calls.push(url);
      return url.includes('sandbox')
        ? { ok: true, status: 200, json: async () => ({ ...appleBody(), environment: 'Sandbox' }) }
        : { ok: false, status: 404, json: async () => ({}) };
    };
    const sub = await lookupAppleSubscription('2000000111', await creds(), fetchFn, 1);
    expect(calls[0]).toContain('api.storekit.itunes.apple.com/inApps/v1/subscriptions/2000000111');
    expect(calls[1]).toContain('storekit-sandbox');
    expect(sub).toMatchObject({ environment: 'Sandbox', productId: MONTHLY, appAccountToken: USER, status: 1 });
  });

  it('returns null when neither environment knows the transaction', async () => {
    const fetchFn = async () => ({ ok: false, status: 404, json: async () => ({}) });
    expect(await lookupAppleSubscription('1', await creds(), fetchFn, 1)).toBeNull();
  });

  it('treats a rejected key and an unreachable Apple as errors, never as "no Pro"', async () => {
    const c = await creds();
    await expect(lookupAppleSubscription('1', c, async () => ({ ok: false, status: 401, json: async () => ({}) }), 1)).rejects.toThrow();
    await expect(lookupAppleSubscription('1', c, async () => ({ ok: false, status: 500, json: async () => ({}) }), 1)).rejects.toThrow();
    await expect(lookupAppleSubscription('1', c, async () => { throw new Error('offline'); }, 1)).rejects.toThrow();
  });

  it('reads grace period, billing retry and revocation', () => {
    const base = { environment: 'Production' as const, bundleId: 'b', productId: MONTHLY, originalTransactionId: '1', appAccountToken: USER, expiresMs: NOW - DAY, revocationMs: null, graceUntilMs: NOW + 5 * DAY };
    expect(appleAccess({ ...base, status: 4 })).toEqual({ entitledNow: true, untilMs: NOW + 5 * DAY });
    expect(appleAccess({ ...base, status: 3 })).toEqual({ entitledNow: false, untilMs: NOW - DAY });
    expect(appleAccess({ ...base, status: 1, revocationMs: NOW - 2 * DAY })).toEqual({ entitledNow: false, untilMs: NOW - 2 * DAY });
    expect(appleAccess({ ...base, status: 2 })).toEqual({ entitledNow: false, untilMs: NOW - DAY });
  });
});

function googleBody(over: Record<string, unknown> = {}, state = 'SUBSCRIPTION_STATE_ACTIVE') {
  return {
    subscriptionState: state,
    externalAccountIdentifiers: { obfuscatedExternalAccountId: USER },
    lineItems: [{ productId: MONTHLY, expiryTime: new Date(NOW + 30 * DAY).toISOString() }],
    ...over,
  };
}

const gcreds = async () => ({ clientEmail: 'play-service@example.com', privateKeyPem: await pem('rsa'), packageName: 'com.improvitinerary.app' });

describe('Google Play lookup', () => {
  it('signs an RS256 assertion for the androidpublisher scope', async () => {
    const jwt = await serviceAccountAssertion(await gcreds(), 1_800_000_000);
    const [h, p] = jwt.split('.').slice(0, 2).map((s) => JSON.parse(Buffer.from(s, 'base64url').toString()));
    expect(h.alg).toBe('RS256');
    expect(p).toMatchObject({ iss: 'play-service@example.com', scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token' });
  });

  it('trades the assertion for a token and reads the subscription', async () => {
    const seen: string[] = [];
    const fetchFn = async (url: string, init: { headers: Record<string, string> }) => {
      seen.push(url);
      if (url.includes('oauth2')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok' }) };
      expect(init.headers.authorization).toBe('Bearer tok');
      return { ok: true, status: 200, json: async () => googleBody() };
    };
    const sub = await lookupGoogleSubscription('purchase-token-1', await gcreds(), fetchFn, 1);
    expect(seen[1]).toContain('/applications/com.improvitinerary.app/purchases/subscriptionsv2/tokens/purchase-token-1');
    expect(sub).toMatchObject({ productId: MONTHLY, accountTag: USER, state: 'SUBSCRIPTION_STATE_ACTIVE', environment: 'Production' });
    expect(googleAccess(sub!)).toEqual({ entitledNow: true, untilMs: NOW + 30 * DAY });
  });

  it('gives access to a cancelled but paid through subscription, not to expired or on hold', async () => {
    const mk = (state: string) => googleAccess({ packageName: 'p', productId: MONTHLY, purchaseToken: 't', accountTag: USER, expiresMs: NOW + DAY, state, environment: 'Production' });
    expect(mk('SUBSCRIPTION_STATE_CANCELED').entitledNow).toBe(true);
    expect(mk('SUBSCRIPTION_STATE_IN_GRACE_PERIOD').entitledNow).toBe(true);
    expect(mk('SUBSCRIPTION_STATE_ON_HOLD').entitledNow).toBe(false);
    expect(mk('SUBSCRIPTION_STATE_EXPIRED').entitledNow).toBe(false);
    expect(mk('SUBSCRIPTION_STATE_PENDING').entitledNow).toBe(false);
  });

  it('null for an unknown token, errors for a denied service account', async () => {
    const c = await gcreds();
    const ok = { ok: true, status: 200, json: async () => ({ access_token: 'tok' }) };
    expect(await lookupGoogleSubscription('x', c, async (u) => (u.includes('oauth2') ? ok : { ok: false, status: 404, json: async () => ({}) }), 1)).toBeNull();
    await expect(lookupGoogleSubscription('x', c, async (u) => (u.includes('oauth2') ? ok : { ok: false, status: 403, json: async () => ({}) }), 1)).rejects.toThrow();
    await expect(lookupGoogleSubscription('x', c, async () => ({ ok: false, status: 401, json: async () => ({}) }), 1)).rejects.toThrow();
  });
});

async function deps(over: Partial<Deps> & { apple?: unknown; google?: unknown; fetchBody?: unknown; status?: number } = {}) {
  const recorded: unknown[] = [];
  const d: Deps = {
    userId: USER,
    apple: await creds(),
    google: await gcreds(),
    fetchFn: (async (url: string) => {
      if (url.includes('oauth2')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok' }) };
      return { ok: (over.status ?? 200) < 300, status: over.status ?? 200, json: async () => over.fetchBody ?? (url.includes('storekit') ? appleBody() : googleBody()) };
    }) as Deps['fetchFn'],
    nowMs: NOW,
    async record(p) {
      recorded.push(p);
      return p.untilIso;
    },
    async latest() {
      return null;
    },
    ...over,
  } as Deps;
  return { d, recorded };
}

describe('verifyPurchase', () => {
  it('records an Apple purchase for this account', async () => {
    const { d, recorded } = await deps();
    const r = await verifyPurchase({ store: 'apple', transactionId: '2000000111' }, d);
    expect(r).toEqual({ status: 200, body: { status: 'active', until: new Date(NOW + 30 * DAY).toISOString() } });
    expect(recorded).toEqual([{ store: 'apple', originalId: '2000000111', productId: MONTHLY, untilIso: new Date(NOW + 30 * DAY).toISOString(), environment: 'Production' }]);
  });

  it('records a Google purchase keyed by its purchase token', async () => {
    const { d, recorded } = await deps();
    const r = await verifyPurchase({ store: 'google', purchaseToken: 'tok-abc' }, d);
    expect(r.body.status).toBe('active');
    expect(recorded[0]).toMatchObject({ store: 'google', originalId: 'tok-abc', productId: MONTHLY });
  });

  it('refuses a purchase bought by another account and records nothing', async () => {
    const { d, recorded } = await deps({ fetchBody: appleBody({ appAccountToken: OTHER }) });
    const r = await verifyPurchase({ store: 'apple', transactionId: '2000000111' }, d);
    expect(r).toEqual({ status: 403, body: { error: 'other-account' } });
    expect(recorded).toEqual([]);
  });

  it('refuses another app and an unknown product', async () => {
    const wrongApp = await deps({ fetchBody: appleBody({ bundleId: 'com.other.app' }) });
    expect((await verifyPurchase({ store: 'apple', transactionId: '1' }, wrongApp.d)).body).toEqual({ error: 'wrong-app' });
    const wrongProduct = await deps({ fetchBody: appleBody({ productId: 'com.improvitinerary.app.coins' }) });
    expect((await verifyPurchase({ store: 'apple', transactionId: '1' }, wrongProduct.d)).body).toEqual({ error: 'unknown-product' });
    expect(wrongApp.recorded).toEqual([]);
  });

  it('records an expired subscription as inactive', async () => {
    const { d, recorded } = await deps({ fetchBody: appleBody({ expiresDate: NOW - 2 * DAY }, 2) });
    const r = await verifyPurchase({ store: 'apple', transactionId: '1' }, d);
    expect(r.body.status).toBe('inactive');
    expect((recorded[0] as { untilIso: string }).untilIso).toBe(new Date(NOW - 2 * DAY).toISOString());
  });

  it('answers not configured when the store secrets are missing and changes nothing', async () => {
    const a = await deps({ apple: null } as never);
    expect((await verifyPurchase({ store: 'apple', transactionId: '1' }, { ...a.d, apple: null })).body).toEqual({ error: 'not-configured' });
    const g = await deps();
    expect((await verifyPurchase({ store: 'google', purchaseToken: 't' }, { ...g.d, google: null })).body).toEqual({ error: 'not-configured' });
    expect(a.recorded.length + g.recorded.length).toBe(0);
  });

  it('answers store unavailable when the store cannot answer, and changes nothing', async () => {
    const { d, recorded } = await deps({ status: 500 });
    const r = await verifyPurchase({ store: 'apple', transactionId: '1' }, d);
    expect(r).toEqual({ status: 503, body: { error: 'store-unavailable' } });
    expect(recorded).toEqual([]);
  });

  it('answers not found when the store has no such purchase', async () => {
    const { d } = await deps({ status: 404 });
    expect((await verifyPurchase({ store: 'apple', transactionId: '1' }, d)).status).toBe(404);
  });

  it('rejects malformed requests', async () => {
    const { d } = await deps();
    for (const bad of [null, {}, { store: 'apple' }, { store: 'apple', transactionId: 5 }, { store: 'paypal', transactionId: '1' }, { store: 'google', purchaseToken: '' }]) {
      expect((await verifyPurchase(bad, d)).status).toBe(400);
    }
  });

  it('refresh re-asks the store about the recorded purchase, and says none when there is none', async () => {
    const none = await deps();
    expect(await verifyPurchase({ refresh: true }, none.d)).toEqual({ status: 200, body: { status: 'none', until: null } });
    const { d, recorded } = await deps({ latest: async () => ({ store: 'apple' as const, originalId: '2000000111' }), fetchBody: appleBody({ revocationDate: NOW - DAY }, 5) });
    const r = await verifyPurchase({ refresh: true }, d);
    expect(r.body.status).toBe('inactive');
    expect(recorded).toHaveLength(1);
  });
});

describe('cloud reading server check (parse-document)', () => {
  const env = { url: 'https://proj.supabase.co/', anonKey: 'anon' };
  const answer = (data: unknown, ok = true) => async () => ({ ok, json: async () => data });

  it('asks get_my_pro with the caller token in the daybench schema', async () => {
    let seen: { url: string; headers: Record<string, string> } | null = null;
    const ok = await callerHasPro('Bearer abc', env, async (url, init) => {
      seen = { url, headers: init.headers };
      return { ok: true, json: async () => ({ active: true, signed_in: true }) };
    });
    expect(ok).toBe(true);
    expect(seen!.url).toBe('https://proj.supabase.co/rest/v1/rpc/get_my_pro');
    expect(seen!.headers).toMatchObject({ authorization: 'Bearer abc', apikey: 'anon', 'content-profile': 'daybench' });
  });

  it('fails closed on no token, an inactive answer, a failed call or a broken answer', async () => {
    expect(await callerHasPro(null, env, answer({ active: true }))).toBe(false);
    expect(await callerHasPro('', env, answer({ active: true }))).toBe(false);
    expect(await callerHasPro('Bearer abc', env, answer({ active: false }))).toBe(false);
    expect(await callerHasPro('Bearer abc', env, answer({ active: 'true' }))).toBe(false);
    expect(await callerHasPro('Bearer abc', env, answer({ active: true }, false))).toBe(false);
    expect(await callerHasPro('Bearer abc', env, answer(null))).toBe(false);
    expect(await callerHasPro('Bearer abc', env, async () => { throw new Error('x'); })).toBe(false);
    expect(await callerHasPro('Bearer abc', { url: '', anonKey: '' }, answer({ active: true }))).toBe(false);
  });
});
