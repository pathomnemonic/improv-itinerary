// delete-account: the last step of "Delete my account" in Improv Itinerary.
//
// Account deletion is siloed per app. The app has already run daybench.delete_my_app_data() as the
// signed in user. This function, with the service role, then:
//   1. checks this app's own rows are really gone (else 409, nothing changes);
//   2. closes this app's membership and learns how many other apps still use the sign in, through
//      public.close_app_membership(p_user, p_app) (a cross app function the project owner provides,
//      see docs/account-deletion.md). If that cannot be read the function changes nothing;
//   3. when no other app remains: revokes the Sign in with Apple token (if the user signed in with
//      Apple) and only then deletes the shared auth user.
// The shared auth user is never deleted while another app still has a membership.
//
// Secrets: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (provided), and for Apple users
// APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 text), optional APPLE_CLIENT_ID
// (default com.improvitinerary.app). Deploy with verify_jwt on: the caller's own session is the only
// authority, and the user is read from it.
//
// Request: POST { "appleAuthorizationCode": "<fresh code>" }  (code only for Apple sign ins)
// Reply:   { "outcome": "deleted" | "kept-shared" | "kept-needs-apple" } or { "error": "..." }

// deno-lint-ignore-file no-explicit-any
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { planDeletion, outcomeOf } from './decide.ts';
import { revokeAppleAccount } from './apple.ts';

const APP_ID = 'improv';
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'not signed in' });
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !serviceKey) return json(500, { error: 'not configured' });

  const admin: any = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return json(401, { error: 'not signed in' });
  const user = who.user;

  let body: { appleAuthorizationCode?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const code = typeof body.appleAuthorizationCode === 'string' ? body.appleAuthorizationCode : '';

  // 1. This app's own rows must already be gone.
  const app: any = createClient(url, serviceKey, { auth: { persistSession: false }, db: { schema: 'daybench' } });
  const count = async (table: string, col: string): Promise<number> => {
    const { count: n, error } = await app.from(table).select('*', { count: 'exact', head: true }).eq(col, user.id);
    if (error) throw new Error('count failed');
    return n ?? 0;
  };
  let appRowsRemaining = 0;
  try {
    appRowsRemaining = (await count('trip_members', 'user_id')) + (await count('trips', 'owner_id')) + (await count('pro_entitlements', 'user_id'));
  } catch {
    return json(500, { error: 'could not check' });
  }

  // 2. Close this app's membership; learn what other apps remain. Only when the app data is gone.
  let otherMemberships: number | null = null;
  if (appRowsRemaining === 0) {
    const { data, error } = await admin.rpc('close_app_membership', { p_user: user.id, p_app: APP_ID });
    otherMemberships = error || typeof data !== 'number' ? null : data;
  }

  const hasApple = (user.identities ?? []).some((i: { provider?: string }) => i.provider === 'apple');
  const creds = {
    teamId: Deno.env.get('APPLE_TEAM_ID') ?? '',
    keyId: Deno.env.get('APPLE_KEY_ID') ?? '',
    privateKeyPem: Deno.env.get('APPLE_PRIVATE_KEY') ?? '',
    clientId: Deno.env.get('APPLE_CLIENT_ID') ?? 'com.improvitinerary.app',
  };
  const appleConfigured = !!(creds.teamId && creds.keyId && creds.privateKeyPem);
  const plan = planDeletion({ appRowsRemaining, otherMemberships, hasApple, appleCodeGiven: !!code, appleConfigured });

  if (plan.step === 'refuse') return json(plan.reason === 'app-data-remains' ? 409 : 503, { error: plan.reason });
  if (plan.step === 'delete') {
    if (plan.revokeApple) {
      let ok = false;
      try {
        ok = await revokeAppleAccount(code, creds, (u, i) => fetch(u, i as any) as any, Math.floor(Date.now() / 1000));
      } catch {
        ok = false;
      }
      // Never delete the sign in if Apple still holds a live token for this app: keep it and say why.
      if (!ok) return json(200, { outcome: 'kept-needs-apple' });
    }
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) return json(500, { error: 'delete failed' });
  }
  return json(200, { outcome: outcomeOf(plan) });
});
