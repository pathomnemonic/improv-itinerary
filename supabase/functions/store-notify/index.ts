// store-notify: receives App Store Server Notifications V2 and Google Play RTDN pushes. See handle.ts for
// why the payload is only a hint. Deploy with verify_jwt OFF (the stores cannot send a Supabase token) and
// protect it with the shared secret in the URL:
//   https://<project>.supabase.co/functions/v1/store-notify?store=apple&key=<STORE_NOTIFY_SECRET>
//   https://<project>.supabase.co/functions/v1/store-notify?store=google&key=<STORE_NOTIFY_SECRET>
// Secrets: STORE_NOTIFY_SECRET (a long random string) plus the same store secrets as verify-purchase.

// deno-lint-ignore-file no-explicit-any
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { handleAppleNotification, handleGoogleNotification, secretMatches, type NotifyDeps } from './handle.ts';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const env = (k: string): string => Deno.env.get(k) ?? '';
const pem = (v: string): string => v.replace(/\\n/g, '\n');

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const secret = env('STORE_NOTIFY_SECRET');
  if (!secret) return json(503, { error: 'not-configured' });
  const u = new URL(req.url);
  if (!secretMatches(u.searchParams.get('key'), secret)) return json(401, { error: 'bad-secret' });
  const url = env('SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json(500, { error: 'not configured' });
  const db = (createClient(url, serviceKey, { auth: { persistSession: false } }) as any).schema('daybench');

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const deps: NotifyDeps = {
    apple:
      env('APPSTORE_ISSUER_ID') && env('APPSTORE_KEY_ID') && env('APPSTORE_PRIVATE_KEY')
        ? { issuerId: env('APPSTORE_ISSUER_ID'), keyId: env('APPSTORE_KEY_ID'), privateKeyPem: pem(env('APPSTORE_PRIVATE_KEY')), bundleId: env('APPSTORE_BUNDLE_ID') || 'com.improvitinerary.app' }
        : null,
    google:
      env('GOOGLE_PLAY_CLIENT_EMAIL') && env('GOOGLE_PLAY_PRIVATE_KEY')
        ? { clientEmail: env('GOOGLE_PLAY_CLIENT_EMAIL'), privateKeyPem: pem(env('GOOGLE_PLAY_PRIVATE_KEY')), packageName: env('GOOGLE_PLAY_PACKAGE') || 'com.improvitinerary.app' }
        : null,
    fetchFn: ((x: string, init: any) => fetch(x, init)) as any,
    nowMs: Date.now(),
    async record(p) {
      const { data, error } = await db.rpc('pro_record_purchase', {
        p_user: p.userId, p_store: p.store, p_original_id: p.originalId, p_product: p.productId, p_until: p.untilIso, p_environment: p.environment,
      });
      if (error || typeof data !== 'string') throw new Error('record failed');
      return data;
    },
  };
  try {
    const store = u.searchParams.get('store');
    const out = store === 'google' ? await handleGoogleNotification(body, deps) : store === 'apple' ? await handleAppleNotification(body, deps) : { status: 400, body: { error: 'bad-request' } };
    return json(out.status, out.body);
  } catch {
    return json(503, { error: 'store-unavailable' });
  }
});
