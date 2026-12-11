import { describe, expect, it } from 'vitest';
import { outcomeOf, planDeletion, type DeletionFacts } from '../supabase/functions/delete-account/decide';
import { appleClientSecret, revokeAppleAccount, type AppleCreds } from '../supabase/functions/delete-account/apple';

const base: DeletionFacts = { appRowsRemaining: 0, otherMemberships: 0, hasApple: false, appleCodeGiven: false, appleConfigured: false };

describe('delete-account decision', () => {
  it('refuses while this app still holds rows, and when the cross app registry is unreadable', () => {
    expect(planDeletion({ ...base, appRowsRemaining: 2 })).toEqual({ step: 'refuse', reason: 'app-data-remains' });
    expect(planDeletion({ ...base, otherMemberships: null })).toEqual({ step: 'refuse', reason: 'registry-unavailable' });
    expect(planDeletion({ ...base, otherMemberships: -1 })).toEqual({ step: 'refuse', reason: 'registry-unavailable' });
    expect(outcomeOf(planDeletion({ ...base, otherMemberships: null }))).toBeNull();
  });
  it('never deletes the shared sign in while another app still uses it', () => {
    const p = planDeletion({ ...base, otherMemberships: 1, hasApple: true, appleCodeGiven: true, appleConfigured: true });
    expect(p).toEqual({ step: 'keep', reason: 'other-apps' });
    expect(outcomeOf(p)).toBe('kept-shared');
  });
  it('deletes the sign in when no other app remains', () => {
    expect(planDeletion(base)).toEqual({ step: 'delete', revokeApple: false });
    expect(outcomeOf(planDeletion(base))).toBe('deleted');
  });
  it('revokes Apple first, and keeps the account when it cannot', () => {
    expect(planDeletion({ ...base, hasApple: true, appleCodeGiven: true, appleConfigured: true })).toEqual({ step: 'delete', revokeApple: true });
    for (const miss of [{ appleCodeGiven: false, appleConfigured: true }, { appleCodeGiven: true, appleConfigured: false }]) {
      const p = planDeletion({ ...base, hasApple: true, ...miss });
      expect(p).toEqual({ step: 'keep', reason: 'apple-revoke-unavailable' });
      expect(outcomeOf(p)).toBe('kept-needs-apple');
    }
  });
});

async function creds(): Promise<{ c: AppleCreds; pub: CryptoKey }> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
  let s = '';
  for (const b of der) s += String.fromCharCode(b);
  const pem = '-----BEGIN PRIVATE KEY-----\n' + btoa(s).replace(/(.{64})/g, '$1\n') + '\n-----END PRIVATE KEY-----';
  return { c: { teamId: 'TEAM123456', keyId: 'KEY1234567', privateKeyPem: pem, clientId: 'com.improvitinerary.app' }, pub: kp.publicKey };
}
const fromB64url = (v: string): Uint8Array<ArrayBuffer> => {
  const raw = atob(v.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

describe('Apple revocation', () => {
  it('signs a client secret Apple can verify, with the team, key and bundle id', async () => {
    const { c, pub } = await creds();
    const jwt = await appleClientSecret(c, 1_000);
    const [h, p, sig] = jwt.split('.');
    const header = JSON.parse(new TextDecoder().decode(fromB64url(h)));
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(p)));
    expect(header).toMatchObject({ alg: 'ES256', kid: 'KEY1234567' });
    expect(claims).toMatchObject({ iss: 'TEAM123456', sub: 'com.improvitinerary.app', aud: 'https://appleid.apple.com', iat: 1_000, exp: 1_300 });
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, fromB64url(sig), new TextEncoder().encode(h + '.' + p))).toBe(true);
  });
  it('exchanges the code, then revokes the refresh token', async () => {
    const { c } = await creds();
    const calls: { url: string; body: URLSearchParams }[] = [];
    const ok = await revokeAppleAccount('CODE', c, async (url, init) => {
      calls.push({ url, body: new URLSearchParams(init.body) });
      return { ok: true, status: 200, json: async () => ({ refresh_token: 'RT' }) };
    }, 5);
    expect(ok).toBe(true);
    expect(calls.map((x) => x.url)).toEqual(['https://appleid.apple.com/auth/token', 'https://appleid.apple.com/auth/revoke']);
    expect(calls[0].body.get('code')).toBe('CODE');
    expect(calls[1].body.get('token')).toBe('RT');
    expect(calls[1].body.get('token_type_hint')).toBe('refresh_token');
  });
  it('reports failure when Apple refuses the code or the revoke', async () => {
    const { c } = await creds();
    expect(await revokeAppleAccount('X', c, async () => ({ ok: false, status: 400, json: async () => ({}) }), 5)).toBe(false);
    let n = 0;
    expect(await revokeAppleAccount('X', c, async () => (++n === 1 ? { ok: true, status: 200, json: async () => ({ refresh_token: 'RT' }) } : { ok: false, status: 400, json: async () => ({}) }), 5)).toBe(false);
    expect(await revokeAppleAccount('X', c, async () => ({ ok: true, status: 200, json: async () => ({}) }), 5)).toBe(false);
  });
});
