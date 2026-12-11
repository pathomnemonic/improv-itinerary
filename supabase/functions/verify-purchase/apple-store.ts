// App Store Server API lookup for a subscription. The app sends only a transaction id; this asks Apple
// directly (authenticated with the team's In-App Purchase key), so nothing the phone sends is trusted
// for its content. Production is asked first, then the sandbox (TestFlight and App Review purchases
// are sandbox purchases against the same build). Pure over an injected fetch.

export interface AppStoreCreds {
  issuerId: string;
  keyId: string;
  /** The In-App Purchase .p8 key, PEM text. */
  privateKeyPem: string;
  bundleId: string;
}

export interface AppleSubscription {
  environment: 'Production' | 'Sandbox';
  bundleId: string;
  productId: string;
  originalTransactionId: string;
  appAccountToken: string | null;
  expiresMs: number | null;
  revocationMs: number | null;
  graceUntilMs: number | null;
  /** Apple's subscription status: 1 active, 2 expired, 3 billing retry, 4 grace period, 5 revoked. */
  status: number;
}

type Res = { ok: boolean; status: number; json(): Promise<unknown> };
export type FetchFn = (url: string, init: { method: string; headers: Record<string, string> }) => Promise<Res>;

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

export async function appStoreJwt(c: AppStoreCreds, nowSec: number): Promise<string> {
  const enc = (o: unknown): string => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const header = enc({ alg: 'ES256', kid: c.keyId, typ: 'JWT' });
  const payload = enc({ iss: c.issuerId, iat: nowSec, exp: nowSec + 1200, aud: 'appstoreconnect-v1', bid: c.bundleId });
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(c.privateKeyPem), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(header + '.' + payload));
  return header + '.' + payload + '.' + b64url(sig);
}

/** The payload of a JWS Apple returned over TLS (its signature is not re-verified here). */
export function jwsPayload(jws: unknown): Record<string, unknown> | null {
  if (typeof jws !== 'string') return null;
  const part = jws.split('.')[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    const v = JSON.parse(new TextDecoder().decode(bytes));
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export class StoreConfigError extends Error {}
export class StoreUnavailableError extends Error {}

const HOSTS: ReadonlyArray<[string, 'Production' | 'Sandbox']> = [
  ['https://api.storekit.itunes.apple.com', 'Production'],
  ['https://api.storekit-sandbox.itunes.apple.com', 'Sandbox'],
];

/**
 * The newest transaction of the subscription group a transaction id belongs to. Null when Apple has
 * no such transaction in either environment. Throws StoreConfigError when Apple rejects our key and
 * StoreUnavailableError when Apple cannot answer, so a caller never reads "unknown" as "not Pro".
 */
export async function lookupAppleSubscription(
  transactionId: string,
  c: AppStoreCreds,
  fetchFn: FetchFn,
  nowSec: number,
): Promise<AppleSubscription | null> {
  const jwt = await appStoreJwt(c, nowSec);
  for (const [host] of HOSTS) {
    let res: Res;
    try {
      res = await fetchFn(host + '/inApps/v1/subscriptions/' + encodeURIComponent(transactionId), {
        method: 'GET',
        headers: { authorization: 'Bearer ' + jwt },
      });
    } catch {
      throw new StoreUnavailableError('apple unreachable');
    }
    if (res.status === 401) throw new StoreConfigError('apple rejected the key');
    if (res.status === 404 || res.status === 400) continue;
    if (!res.ok) throw new StoreUnavailableError('apple status ' + res.status);
    const body = (await res.json()) as Record<string, unknown>;
    const found = newest(body);
    if (found) return found;
  }
  return null;
}

function newest(body: Record<string, unknown>): AppleSubscription | null {
  const env = body.environment === 'Sandbox' ? 'Sandbox' : 'Production';
  const bundleId = str(body.bundleId) ?? '';
  let best: AppleSubscription | null = null;
  const groups = Array.isArray(body.data) ? body.data : [];
  for (const g of groups) {
    const last = g && typeof g === 'object' && Array.isArray((g as Record<string, unknown>).lastTransactions)
      ? ((g as Record<string, unknown>).lastTransactions as unknown[])
      : [];
    for (const entry of last) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const tx = jwsPayload(e.signedTransactionInfo);
      if (!tx) continue;
      const renewal = jwsPayload(e.signedRenewalInfo);
      const sub: AppleSubscription = {
        environment: env,
        bundleId: str(tx.bundleId) ?? bundleId,
        productId: str(tx.productId) ?? '',
        originalTransactionId: str(e.originalTransactionId) ?? str(tx.originalTransactionId) ?? '',
        appAccountToken: str(tx.appAccountToken),
        expiresMs: num(tx.expiresDate),
        revocationMs: num(tx.revocationDate),
        graceUntilMs: renewal ? num(renewal.gracePeriodExpiresDate) : null,
        status: num(e.status) ?? 0,
      };
      if (!sub.originalTransactionId) continue;
      if (!best || (sub.expiresMs ?? 0) > (best.expiresMs ?? 0)) best = sub;
    }
  }
  return best;
}

/** What the store says about access right now, and until when. */
export function appleAccess(s: AppleSubscription): { entitledNow: boolean; untilMs: number | null } {
  if (s.revocationMs !== null) return { entitledNow: false, untilMs: s.revocationMs };
  const base = s.expiresMs;
  const until = s.status === 4 && s.graceUntilMs !== null ? Math.max(base ?? 0, s.graceUntilMs) : base;
  return { entitledNow: s.status === 1 || s.status === 4, untilMs: until };
}
