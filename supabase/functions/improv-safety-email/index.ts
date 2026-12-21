// Safety check-in email sender for Improv Itinerary.
// Drains the improv_safety_email_queue when invoked.
// Deployed with verify_jwt OFF (set at deploy time).
// Gated by X-Improv-Safety-Secret matching IMPROV_SAFETY_EMAIL_SECRET.
//
// Uses Resend free tier (3,000/month, 100/day). Sends at most 90
// emails per UTC day to stay under the cap.
//
// When RESEND_API_KEY or the sender address is unset, answers
// "not configured" and sends nothing, leaving the queue intact.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getServiceClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Missing Supabase env');
  return createClient(url, key, { db: { schema: 'daybench' } });
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function err(message: string, status = 400): Response {
  return json({ ok: false, error: message }, status);
}

interface SendEmailFn {
  (to: string, subject: string, text: string): Promise<boolean>;
}

async function resendSend(
  apiKey: string,
  from: string,
  to: string,
  subject: string,
  text: string,
): Promise<boolean> {
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

const MAX_SENDS_PER_UTC_DAY = 90;

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return err('Use POST.', 405);
  }

  const secret = req.headers.get('X-Improv-Safety-Secret') ?? '';
  const expectedSecret = Deno.env.get('IMPROV_SAFETY_EMAIL_SECRET') ?? '';
  if (!expectedSecret || secret !== expectedSecret) {
    return err('Unauthorized.', 403);
  }

  const apiKey = Deno.env.get('RESEND_API_KEY') ?? '';
  const senderAddress = Deno.env.get('IMPROV_SAFETY_EMAIL_FROM') ?? '';
  if (!apiKey || !senderAddress) {
    return json({ ok: true, result: 'not configured', sent: 0 });
  }

  const client = getServiceClient();

  // Count sends already made today (UTC).
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const { count: sentTodayCount, error: countError } = await client
    .from('improv_safety_email_queue')
    .select('expectation_id', { count: 'exact', head: true })
    .gte('sent_at', todayStart.toISOString());

  if (countError) {
    console.error('count error:', countError.message);
    return err('Database error.', 500);
  }

  let sentToday = sentTodayCount ?? 0;
  if (sentToday >= MAX_SENDS_PER_UTC_DAY) {
    return json({ ok: true, result: 'daily limit reached', sent: 0 });
  }

  // Fetch unsent queue rows.
  const { data: queue, error: queueError } = await client
    .from('improv_safety_email_queue')
    .select('expectation_id, contact_email')
    .is('sent_at', null)
    .order('created_at', { ascending: true })
    .limit(MAX_SENDS_PER_UTC_DAY - sentToday);

  if (queueError) {
    console.error('queue error:', queueError.message);
    return err('Database error.', 500);
  }

  let sent = 0;
  for (const row of (queue ?? []) as { expectation_id: string; contact_email: string }[]) {
    if (sentToday >= MAX_SENDS_PER_UTC_DAY) break;

    // Build the email from the expectation's allowed fields.
    const { data: expectation } = await client
      .from('improv_safety_checkins')
      .select('user_id, trip_id, expected_at')
      .eq('id', row.expectation_id)
      .maybeSingle();

    if (!expectation) continue;
    const exp = expectation as { user_id: string; trip_id: string; expected_at: string };

    // Traveler name from profiles.
    const { data: profile } = await client
      .from('profiles')
      .select('display_name')
      .eq('user_id', exp.user_id)
      .maybeSingle();

    const travelerName = (profile as { display_name?: string } | null)?.display_name || 'A traveler';

    // Trip name from trips payload.
    const serviceClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const { data: trip } = await serviceClient
      .from('daybench.trips')
      .select('payload')
      .eq('id', exp.trip_id)
      .maybeSingle();

    // Try reading the trip from the daybench schema client instead.
    const { data: tripRow } = await client
      .from('trips')
      .select('payload')
      .eq('id', exp.trip_id)
      .maybeSingle();

    const tripName = (tripRow as { payload?: { title?: string } } | null)?.payload?.title || 'their trip';

    const expectedTime = new Date(exp.expected_at).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

    const subject = travelerName + ' has not checked in';
    const text = travelerName + ' asked you to be notified if they did not check in by '
      + expectedTime + ' during ' + tripName
      + '. They have not checked in yet.'
      + '\n\nThis message was sent because ' + travelerName
      + ' set you as their safety contact for this trip.';

    const ok = await resendSend(apiKey, senderAddress, row.contact_email, subject, text);

    if (ok) {
      // Mark sent.
      await client
        .from('improv_safety_email_queue')
        .update({ sent_at: new Date().toISOString() })
        .eq('expectation_id', row.expectation_id);

      // Stamp the expectation (it was already stamped by the sweep
      // with alert_channel = 'email', so this is just the email
      // delivery confirmation; the sweep already set alert_sent_at).
      sent++;
      sentToday++;
    }
  }

  return json({ ok: true, result: 'processed', sent });
});
