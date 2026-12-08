// Sign in with Apple token revocation (Apple's "Revoking tokens" REST API). Apple requires an app that
// offers Sign in with Apple to revoke the user's token when the account is deleted. The flow: sign a
// client secret (ES256 JWT) with the team's .p8 key, exchange the fresh authorization code the app
// just obtained for a refresh token, then revoke that token. Pure over an injected fetch so it is
// tested without the network.

export interface AppleCreds {
  teamId: string;
  keyId: string;
  /** The .p8 private key, PEM text. */
  privateKeyPem: string;
  /** The app's bundle id (the client id of a native sign in). */
  clientId: string;
}

const b64url = (bytes: ArrayBuffer | Uint8Array): string => {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const pemToDer = (pem: string): ArrayBuffer => {
  const body = pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
  const raw = atob(body);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
};

export async function appleClientSecret(c: AppleCreds, nowSec: number): Promise<string> {
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: 'ES256', kid: c.keyId, typ: 'JWT' })));
  const payload = b64url(
    new TextEncoder().encode(
      JSON.stringify({ iss: c.teamId, iat: nowSec, exp: nowSec + 300, aud: 'https://appleid.apple.com', sub: c.clientId }),
    ),
  );
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(c.privateKeyPem), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(header + '.' + payload));
  return header + '.' + payload + '.' + b64url(sig);
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Exchange the authorization code, then revoke the refresh token. True only when Apple accepted the revoke. */
export async function revokeAppleAccount(code: string, c: AppleCreds, fetchFn: Fetch, nowSec: number): Promise<boolean> {
  const secret = await appleClientSecret(c, nowSec);
  const form = (o: Record<string, string>): string => new URLSearchParams(o).toString();
  const headers = { 'content-type': 'application/x-www-form-urlencoded' };
  const tokenRes = await fetchFn('https://appleid.apple.com/auth/token', {
    method: 'POST',
    headers,
    body: form({ client_id: c.clientId, client_secret: secret, code, grant_type: 'authorization_code' }),
  });
  if (!tokenRes.ok) return false;
  const tok = (await tokenRes.json()) as { refresh_token?: unknown };
  if (typeof tok.refresh_token !== 'string' || !tok.refresh_token) return false;
  const revoke = await fetchFn('https://appleid.apple.com/auth/revoke', {
    method: 'POST',
    headers,
    body: form({ client_id: c.clientId, client_secret: secret, token: tok.refresh_token, token_type_hint: 'refresh_token' }),
  });
  return revoke.ok;
}
