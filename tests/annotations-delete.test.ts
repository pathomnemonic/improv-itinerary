import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('account deletion removes the caller own annotations and keeps every earlier deletion', () => {
  const sql = readFileSync('supabase/migrations/2026-12-21-sync-annotations-delete.sql', 'utf8');
  expect(sql).toContain('delete from daybench.annotations where updated_by = uid');
  for (const t of ['improv_email_inbox', 'improv_restore_files', 'improv_safety_checkins', 'trip_reactions', 'trip_nudges', 'public.feedback', 'pro_entitlements', 'profiles']) {
    expect(sql).toContain(t);
  }
  expect(sql).toContain('security definer');
});
