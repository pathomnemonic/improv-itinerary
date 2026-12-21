// Lost phone restore function for Improv Itinerary.
// Called by the signed-in app (verify_jwt ON). Identity comes from
// the bearer token (auth.getUser); a path, user id, or email in the
// request body is never trusted.
//
// Actions: status, uploadUrl, downloadUrl, remove, purge.
// Purge is maintenance only, gated by X-Improv-Restore-Secret.
// A caller credential cannot purge.
//
// The function never logs the payload, the signed URLs, or any secret.
// It uses the service role key from its own environment only.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getServiceClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Missing Supabase env');
  return createClient(url, key);
}

function getAuthClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anonKey) throw new Error('Missing Supabase env');
  return createClient(url, anonKey);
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

const BUCKET = 'improv-restore';
const MAX_BYTES = 5242880;

function objectPath(userId: string): string {
  return userId + '/restore.bin';
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return err('Use POST.', 405);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return err('Body must be JSON.');
  }

  const action = body.action;

  // Purge: maintenance only, gated by dedicated secret.
  if (action === 'purge') {
    const secret = req.headers.get('X-Improv-Restore-Secret') ?? '';
    const maintenanceSecret = Deno.env.get('IMPROV_RESTORE_MAINTENANCE_SECRET') ?? '';
    if (!maintenanceSecret || secret !== maintenanceSecret) {
      return err('Unauthorized.', 403);
    }

    // A caller credential (Authorization header / JWT) must not be
    // able to purge. If there is a valid JWT, refuse.
    const authHeader = req.headers.get('Authorization') ?? '';
    if (authHeader.startsWith('Bearer ')) {
      const authClient = getAuthClient();
      const { data } = await authClient.auth.getUser(authHeader.replace('Bearer ', ''));
      if (data?.user) {
        return err('Purge requires maintenance credentials only.', 403);
      }
    }

    const client = getServiceClient();
    const { data: rows, error: listError } = await client
      .from('improv_restore_files')
      .select('user_id, object_path')
      .not('user_id', 'in', client.from('auth.users').select('id'));

    // Simpler approach: list all metadata rows and check each user.
    const { data: allRows, error: allError } = await client
      .schema('daybench')
      .from('improv_restore_files')
      .select('user_id, object_path');

    if (allError) {
      console.error('purge list error:', allError.message);
      return err('Database error.', 500);
    }

    let deleted = 0;
    for (const row of (allRows ?? []) as { user_id: string; object_path: string }[]) {
      // Check if user still exists.
      const { data: userData } = await client.auth.admin.getUserById(row.user_id);
      if (userData?.user) continue;

      // User no longer exists: delete object and metadata.
      await client.storage.from(BUCKET).remove([row.object_path]);
      await client.schema('daybench').from('improv_restore_files').delete().eq('user_id', row.user_id);
      deleted++;
    }

    return json({ ok: true, deleted });
  }

  // All other actions require a signed-in caller.
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return err('Missing authorization.', 401);
  }

  const authClient = getAuthClient();
  const { data: authData, error: authError } = await authClient.auth.getUser(
    authHeader.replace('Bearer ', ''),
  );
  if (authError || !authData?.user) {
    return err('Unauthorized.', 401);
  }

  const userId = authData.user.id;
  const path = objectPath(userId);
  const client = getServiceClient();

  // --- status ---
  if (action === 'status') {
    const { data, error } = await client
      .schema('daybench')
      .from('improv_restore_files')
      .select('bytes, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      console.error('status error:', error.message);
      return err('Database error.', 500);
    }

    if (!data) {
      // Settlement repair: as delivered, nothing ever wrote the metadata
      // row, so status could never report an existing file. When the row
      // is missing, read the object itself from storage and record the
      // row from it, so the metadata table the migration creates is real.
      const { data: listed, error: listError } = await client.storage
        .from(BUCKET)
        .list(userId, { search: 'restore.bin' });
      if (listError) {
        console.error('status list error:', listError.message);
        return err('Database error.', 500);
      }
      const obj = (listed || []).find((o) => o.name === 'restore.bin');
      if (!obj) {
        return json({ ok: true, exists: false });
      }
      const meta = (obj as { metadata?: { size?: number } }).metadata;
      const bytes = meta && typeof meta.size === 'number' ? meta.size : 0;
      const updatedAt =
        (obj as { updated_at?: string }).updated_at || new Date().toISOString();
      if (bytes >= 1 && bytes <= MAX_BYTES) {
        await client
          .schema('daybench')
          .from('improv_restore_files')
          .upsert({
            user_id: userId,
            object_path: path,
            bytes,
            updated_at: updatedAt,
          });
      }
      return json({ ok: true, exists: true, bytes, updatedAt });
    }

    return json({
      ok: true,
      exists: true,
      bytes: (data as { bytes: number }).bytes,
      updatedAt: (data as { updated_at: string }).updated_at,
    });
  }

  // --- uploadUrl ---
  if (action === 'uploadUrl') {
    const { data: signedData, error: signedError } = await client.storage
      .from(BUCKET)
      .createSignedUploadUrl(path, { upsert: true });

    if (signedError) {
      console.error('uploadUrl error:', signedError.message);
      return err('Could not create upload URL.', 500);
    }

    return json({
      ok: true,
      signedUrl: (signedData as { signedUrl: string }).signedUrl,
      path,
    });
  }

  // --- downloadUrl ---
  if (action === 'downloadUrl') {
    const { data: signedData, error: signedError } = await client.storage
      .from(BUCKET)
      .createSignedUrl(path, 600); // 10 minutes

    if (signedError) {
      console.error('downloadUrl error:', signedError.message);
      return err('Could not create download URL.', 500);
    }

    return json({
      ok: true,
      signedUrl: (signedData as { signedUrl: string }).signedUrl,
    });
  }

  // --- remove ---
  if (action === 'remove') {
    await client.storage.from(BUCKET).remove([path]);
    await client
      .schema('daybench')
      .from('improv_restore_files')
      .delete()
      .eq('user_id', userId);

    return json({ ok: true });
  }

  return err('Unknown action.');
});
