// improv-iap-verify — checks a phone-store purchase (Apple App Store) and
// attaches it to the signed-in account. Adapted from the house stack's
// iap-verify (Dx Dash) for Improv Itinerary.
//
// The app sends { platform: 'ios', product_id, token } with the user's
// sign-in (for iOS the token is the transaction id). The function asks
// Apple whether the purchase is real, binds it to this account (one
// purchase, one account), and grants Pro through the EXISTING pro_grant
// path (service role only) in the daybench schema. The client can grant
// itself nothing.
//
// Deploy:  supabase functions deploy improv-iap-verify
// Secrets:
//   APPLE_BUNDLE_ID: com.improvitinerary.app
//   APPLE_IAP_ISSUER_ID, APPLE_IAP_KEY_ID, APPLE_IAP_PRIVATE_KEY
//   (from App Store Connect → Users and Access → Integrations → In-App Purchase)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const APPLE_BUNDLE_ID = Deno.env.get('APPLE_BUNDLE_ID') || 'com.improvitinerary.app';
const APPLE_IAP_ISSUER_ID = Deno.env.get('APPLE_IAP_ISSUER_ID') || '';
const APPLE_IAP_KEY_ID = Deno.env.get('APPLE_IAP_KEY_ID') || '';
const APPLE_IAP_PRIVATE_KEY = Deno.env.get('APPLE_IAP_PRIVATE_KEY') || '';

const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
  db: { schema: 'daybench' },
});

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}

function appleConfigured(): boolean {
  return APPLE_IAP_ISSUER_ID.length > 0 && APPLE_IAP_KEY_ID.length > 0 && APPLE_IAP_PRIVATE_KEY.length > 10;
}

/** Build a JWT for the App Store Server API. */
async function appleJwt(nowSec: number): Promise<string> {
  const header = { alg: 'ES256', kid: APPLE_IAP_KEY_ID, typ: 'JWT' };
  const payload = { iss: APPLE_IAP_ISSUER_ID, iat: nowSec, exp: nowSec + 3600, aud: 'appstoreconnect-v1', bid: APPLE_BUNDLE_ID };

  const enc = (obj: unknown): string => btoa(JSON.stringify(obj)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const signingInput = enc(header) + '.' + enc(payload);

  // Import the private key
  const pem = APPLE_IAP_PRIVATE_KEY.replace(/-----BEGIN PRIVATE KEY-----/, '').replace(/-----END PRIVATE KEY-----/, '').replace(/\s/g, '');
  const keyData = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', keyData, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sigBytes = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(signingInput));
  const sig = btoa(String.fromCharCode(...new Uint8Array(sigBytes))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return signingInput + '.' + sig;
}

/** Decode the payload of a JWS (the middle part, base64url). */
function decodeJwsPayload(jws: string): Record<string, unknown> {
  const parts = jws.split('.');
  if (parts.length !== 3) throw new Error('Invalid JWS');
  const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(payload));
}

/** Known Pro subscription products. */
function isProProduct(productId: string): boolean {
  return productId === 'com.improvitinerary.app.pro.monthly' || productId === 'com.improvitinerary.app.pro.annual';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { body = {}; }

  try {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const who = jwt ? await admin.auth.getUser(jwt) : null;
    const user = who?.data?.user;
    if (!user) return json({ error: 'Sign in first.' }, 401);

    const platform = String(body.platform || '');
    const productId = String(body.product_id || '');
    const token = String(body.token || '');

    if (platform !== 'ios') return json({ error: 'Only iOS is supported in this build.' }, 400);
    if (!isProProduct(productId)) return json({ error: 'Unknown product.' }, 400);
    if (token.length < 6 || token.length > 5000) return json({ error: 'That purchase could not be read.' }, 400);
    if (!appleConfigured()) return json({ error: 'Purchase checking is not set up for this store yet.' }, 503);

    const nowSec = Math.floor(Date.now() / 1000);

    // Ask Apple for the transaction.
    const appleJwtToken = await appleJwt(nowSec);
    const urls = [
      `https://api.storekit.itunes.apple.com/inApps/v1/transactions/${token}`,
      `https://api.storekit-sandbox.itunes.apple.com/inApps/v1/transactions/${token}`,
    ];

    let txPayload: Record<string, unknown> | null = null;
    for (const url of urls) {
      const res = await fetch(url, { headers: { Authorization: 'Bearer ' + appleJwtToken } });
      if (res.status === 404) continue;
      if (!res.ok) throw new Error('Apple said ' + res.status);
      const data = await res.json();
      txPayload = decodeJwsPayload(data.signedTransactionInfo);
      break;
    }

    if (!txPayload) return json({ ok: true, valid: false, granted: false });

    // Verify the transaction belongs to this app and product.
    if (txPayload.bundleId !== APPLE_BUNDLE_ID) return json({ error: 'Wrong app.' }, 400);
    if (txPayload.productId && txPayload.productId !== productId) return json({ error: 'That purchase is for a different product.' }, 400);

    // A purchase made while signed in carries the buyer's account id as
    // Apple's appAccountToken. When present it must be this user's; a
    // different one means someone is replaying another account's receipt.
    const accountToken = typeof txPayload.appAccountToken === 'string' ? txPayload.appAccountToken.toLowerCase() : '';
    if (accountToken && accountToken !== String(user.id).toLowerCase()) {
      return json({ error: 'That purchase belongs to a different account.' }, 403);
    }

    // Check expiration.
    const expiresMs = typeof txPayload.expiresDate === 'number' ? txPayload.expiresDate : 0;
    const revoked = typeof txPayload.revocationDate === 'number' && txPayload.revocationDate > 0;
    const valid = expiresMs > Date.now() && !revoked;

    if (!valid) return json({ ok: true, valid: false, revoked, granted: false });

    // Grant Pro through the existing server machinery.
    const plan = productId.includes('annual') ? 'annual' : 'monthly';
    const expiresIso = new Date(expiresMs).toISOString();

    const { error: grantError } = await admin.rpc('pro_grant', {
      p_user_id: user.id,
      p_plan: plan,
      p_source: 'apple',
      p_until: expiresIso,
    });

    if (grantError) {
      console.error('improv-iap-verify: grant failed', grantError.message);
      return json({ error: 'Could not save the purchase.' }, 500);
    }

    return json({ ok: true, valid: true, revoked: false, granted: true });
  } catch (e) {
    console.error('improv-iap-verify failed', e instanceof Error ? e.message : e);
    return json({ error: 'Something went wrong.' }, 400);
  }
});
