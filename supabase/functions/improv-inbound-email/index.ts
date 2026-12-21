// Inbound email receiver for Improv Itinerary.
// Called only by the Email Worker (preflight, receive) and the
// maintenance path (purge), never by a browser. No CORS.
// Deployed with verify_jwt OFF (set at deploy time).
//
// Two secrets gate access:
//   IMPROV_EMAIL_RECEIVER_SECRET  -> preflight, receive
//   IMPROV_EMAIL_MAINTENANCE_SECRET -> purge
// A receiver credential cannot purge; a maintenance credential cannot receive.
//
// The function uses the service role key from its own environment only.
// It never logs secrets, authorization headers, or email bodies.
// It never calls the document reading function and never calls any
// AI: there is no receive-time parsing.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------

function getReceiverSecret(): string {
  return Deno.env.get('IMPROV_EMAIL_RECEIVER_SECRET') ?? '';
}

function getMaintenanceSecret(): string {
  return Deno.env.get('IMPROV_EMAIL_MAINTENANCE_SECRET') ?? '';
}

function getServiceClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Missing Supabase env');
  return createClient(url, key, { db: { schema: 'daybench' } });
}

// ---------------------------------------------------------------------------
// Recipient validation
// ---------------------------------------------------------------------------

const RECIPIENT_RE = /^trip-([0-9a-f]{32})@in\..+$/i;

function extractToken(recipient: string): string | null {
  const m = RECIPIENT_RE.exec(recipient);
  return m ? m[1].toLowerCase() : null;
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function err(message: string, status = 400): Response {
  return json({ ok: false, error: message }, status);
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return err('Use POST.', 405);
  }

  const secret = req.headers.get('X-Improv-Email-Secret') ?? '';
  if (!secret) {
    return err('Missing secret.', 401);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return err('Body must be JSON.');
  }

  const action = body.action;

  if (action === 'preflight' || action === 'receive') {
    const receiverSecret = getReceiverSecret();
    if (!receiverSecret || secret !== receiverSecret) {
      return err('Unauthorized.', 403);
    }
  } else if (action === 'purge') {
    const maintenanceSecret = getMaintenanceSecret();
    if (!maintenanceSecret || secret !== maintenanceSecret) {
      return err('Unauthorized.', 403);
    }
  } else {
    return err('Unknown action.');
  }

  const client = getServiceClient();

  // --- preflight ---
  if (action === 'preflight') {
    const recipient = typeof body.recipient === 'string' ? body.recipient : '';
    const token = extractToken(recipient);
    if (!token) {
      return json({ ok: true, exists: false });
    }
    const { data, error } = await client.rpc('improv_email_preflight', { p_token: token });
    if (error) {
      console.error('preflight rpc error:', error.message);
      return err('Database error.', 500);
    }
    return json({ ok: true, exists: data === true });
  }

  // --- receive ---
  if (action === 'receive') {
    const recipient = typeof body.recipient === 'string' ? body.recipient : '';
    const token = extractToken(recipient);
    if (!token) {
      return json({ ok: true, result: 'rejected' });
    }

    const deliveryKey = typeof body.deliveryKey === 'string' ? body.deliveryKey : '';
    const rawBytes = typeof body.rawBytes === 'number' ? body.rawBytes : 0;
    const senderDisplay = typeof body.senderDisplay === 'string' ? body.senderDisplay : '';
    const subject = typeof body.subject === 'string' ? body.subject : '';
    const dateHeader = typeof body.dateHeader === 'string' ? body.dateHeader : '';
    const bodyText = typeof body.bodyText === 'string' ? body.bodyText : '';
    const attachmentsDiscarded = body.attachmentsDiscarded === true;
    const bodyAvailable = body.bodyAvailable !== false;

    const { data, error } = await client.rpc('improv_email_receive', {
      p_token: token,
      p_delivery_key: deliveryKey,
      p_raw_bytes: rawBytes,
      p_sender_display: senderDisplay,
      p_subject: subject,
      p_date_header: dateHeader,
      p_body_text: bodyText,
      p_attachments_discarded: attachmentsDiscarded,
      p_body_available: bodyAvailable,
    });

    if (error) {
      console.error('receive rpc error:', error.message);
      return err('Database error.', 500);
    }

    const result = typeof data === 'string' ? data : 'rejected';
    return json({ ok: true, result });
  }

  // --- purge ---
  if (action === 'purge') {
    const { data, error } = await client.rpc('improv_email_purge');
    if (error) {
      console.error('purge rpc error:', error.message);
      return err('Database error.', 500);
    }
    return json({ ok: true, deleted: data });
  }

  return err('Unknown action.');
});
