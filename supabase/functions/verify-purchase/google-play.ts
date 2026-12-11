// Google Play Developer API lookup for a subscription purchase token (subscriptionsv2). A service
// account with access to the Play Console (View financial data, Manage orders) signs an RS256 JWT,
// trades it for an access token, and asks Google directly, so the token the phone sends is only a key
// to look up, never trusted for its content. Pure over an injected fetch.

import { StoreConfigError, StoreUnavailableError } from './apple-store.ts';

export interface GoogleCreds {
  clientEmail: string;
  /** The service account's private key, PEM text. */
  privateKeyPem: string;
  packageName: string;
}

export interface GoogleSubscription {
  packageName: string;
  productId: string;
  purchaseToken: string;
  accountTag: string | null;
  expiresMs: number | null;
  state: string;
  environment: 'Production' | 'Sandbox';
}

type Res = { ok: boolean; status: number; json(): Promise<unknown> };
export type GFetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<Res>;

const b64url = (bytes: ArrayBuffer | Uint8Array): string => {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const pemToDer = (pem: string): ArrayBuffer => {
  const raw = atob(pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, ''));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
};

export async function serviceAccountAssertion(c: GoogleCreds, nowSec: number): Promise<string> {
  const enc = (o: unknown): string => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const header = enc({ alg: 'RS256', typ: 'JWT' });
  const payload = enc({
    iss: c.clientEmail,
    scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSec,
    exp: nowSec + 3000,
  });
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(c.privateKeyPem), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(header + '.' + payload));
  return header + '.' + payload + '.' + b64url(sig);
}

export async function googleAccessToken(c: GoogleCreds, fetchFn: GFetch, nowSec: number): Promise<string> {
  const assertion = await serviceAccountAssertion(c, nowSec);
  let res: Res;
  try {
    res = await fetchFn('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    });
  } catch {
    throw new StoreUnavailableError('google unreachable');
  }
  if (res.status === 400 || res.status === 401) throw new StoreConfigError('google rejected the service account');
  if (!res.ok) throw new StoreUnavailableError('google status ' + res.status);
  const body = (await res.json()) as { access_token?: unknown };
  if (typeof body.access_token !== 'string' || !body.access_token) throw new StoreUnavailableError('google gave no token');
  return body.access_token;
}

/** Null when Google has no such purchase. Throws on configuration or availability problems. */
export async function lookupGoogleSubscription(
  purchaseToken: string,
  c: GoogleCreds,
  fetchFn: GFetch,
  nowSec: number,
): Promise<GoogleSubscription | null> {
  const access = await googleAccessToken(c, fetchFn, nowSec);
  let res: Res;
  try {
    res = await fetchFn(
      'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' +
        encodeURIComponent(c.packageName) +
        '/purchases/subscriptionsv2/tokens/' +
        encodeURIComponent(purchaseToken),
      { method: 'GET', headers: { authorization: 'Bearer ' + access } },
    );
  } catch {
    throw new StoreUnavailableError('google unreachable');
  }
  if (res.status === 404 || res.status === 410 || res.status === 400) return null;
  if (res.status === 401 || res.status === 403) throw new StoreConfigError('google denied access');
  if (!res.ok) throw new StoreUnavailableError('google status ' + res.status);
  const b = (await res.json()) as Record<string, unknown>;
  const items = Array.isArray(b.lineItems) ? (b.lineItems as Record<string, unknown>[]) : [];
  let line: Record<string, unknown> | null = null;
  let lineEnd = -1;
  for (const it of items) {
    const t = typeof it.expiryTime === 'string' ? Date.parse(it.expiryTime) : NaN;
    if (Number.isFinite(t) && t > lineEnd) {
      line = it;
      lineEnd = t;
    }
  }
  const ids = b.externalAccountIdentifiers as Record<string, unknown> | undefined;
  const test = b.testPurchase !== undefined && b.testPurchase !== null;
  return {
    packageName: c.packageName,
    productId: line && typeof line.productId === 'string' ? line.productId : '',
    purchaseToken,
    accountTag: ids && typeof ids.obfuscatedExternalAccountId === 'string' && ids.obfuscatedExternalAccountId ? ids.obfuscatedExternalAccountId : null,
    expiresMs: line ? lineEnd : null,
    state: typeof b.subscriptionState === 'string' ? b.subscriptionState : '',
    environment: test ? 'Sandbox' : 'Production',
  };
}

/** Active, in grace, and cancelled-but-paid-through all give access until expiry. */
export function googleAccess(s: GoogleSubscription): { entitledNow: boolean; untilMs: number | null } {
  const ok = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED'];
  return { entitledNow: ok.includes(s.state), untilMs: s.expiresMs };
}
