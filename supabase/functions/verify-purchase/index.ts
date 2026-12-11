// verify-purchase: the server side of Pro in Improv Itinerary. The app buys a subscription through the
// App Store or Google Play and then sends only a transaction id (Apple) or purchase token (Google) here.
// This function asks the store itself what that purchase is, checks it is this app's Pro product bought
// by the signed in account, and records it through daybench.pro_record_purchase, which writes the one
// table get_my_pro() already reads. The phone can grant itself nothing: it cannot write the table, and
// what it sends is only a key to a store lookup.
//
// Deploy with verify_jwt on. Secrets (see docs/pro-purchases.md):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY                        (provided)
//   APPSTORE_ISSUER_ID, APPSTORE_KEY_ID, APPSTORE_PRIVATE_KEY      (App Store Connect In-App Purchase key)
//   APPSTORE_BUNDLE_ID                                             (optional, default com.improvitinerary.app)
//   GOOGLE_PLAY_CLIENT_EMAIL, GOOGLE_PLAY_PRIVATE_KEY              (Play Console service account)
//   GOOGLE_PLAY_PACKAGE                                            (optional, default com.improvitinerary.app)
// A store whose secrets are missing answers 503 not-configured and changes nothing.

// deno-lint-ignore-file no-explicit-any
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { verifyPurchase, type Deps } from './handle.ts';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const env = (k: string): string => Deno.env.get(k) ?? '';
const pem = (v: string): string => v.replace(/\\n/g, '\n');

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'not signed in' });
  const url = env('SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json(500, { error: 'not configured' });

  const admin: any = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return json(401, { error: 'not signed in' });
  const userId: string = who.user.id;

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const db = admin.schema('daybench');
  const deps: Deps = {
    userId,
    apple:
      env('APPSTORE_ISSUER_ID') && env('APPSTORE_KEY_ID') && env('APPSTORE_PRIVATE_KEY')
        ? {
            issuerId: env('APPSTORE_ISSUER_ID'),
            keyId: env('APPSTORE_KEY_ID'),
            privateKeyPem: pem(env('APPSTORE_PRIVATE_KEY')),
            bundleId: env('APPSTORE_BUNDLE_ID') || 'com.improvitinerary.app',
          }
        : null,
    google:
      env('GOOGLE_PLAY_CLIENT_EMAIL') && env('GOOGLE_PLAY_PRIVATE_KEY')
        ? {
            clientEmail: env('GOOGLE_PLAY_CLIENT_EMAIL'),
            privateKeyPem: pem(env('GOOGLE_PLAY_PRIVATE_KEY')),
            packageName: env('GOOGLE_PLAY_PACKAGE') || 'com.improvitinerary.app',
          }
        : null,
    fetchFn: ((u: string, init: any) => fetch(u, init)) as any,
    nowMs: Date.now(),
    async record(p) {
      const { data, error } = await db.rpc('pro_record_purchase', {
        p_user: userId,
        p_store: p.store,
        p_original_id: p.originalId,
        p_product: p.productId,
        p_until: p.untilIso,
        p_environment: p.environment,
      });
      if (error || typeof data !== 'string') throw new Error('record failed');
      return data;
    },
    async latest() {
      const { data, error } = await db
        .from('pro_purchases')
        .select('store, original_id')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(1);
      if (error) throw new Error('read failed');
      const row = Array.isArray(data) ? data[0] : null;
      return row ? { store: row.store, originalId: row.original_id } : null;
    },
  };

  try {
    const out = await verifyPurchase(body, deps);
    return json(out.status, out.body);
  } catch {
    return json(503, { error: 'store-unavailable' });
  }
});
