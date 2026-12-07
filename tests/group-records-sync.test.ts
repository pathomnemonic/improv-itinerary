import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { LOCAL_ONLY, SYNCED_COLLECTIONS } from '../src/services/supabase-store';

test('companions, votes and cost splits ride the envelope sync; third party contacts do not', () => {
  for (const c of ['companions', 'votes', 'costSplits'] as const) {
    expect(SYNCED_COLLECTIONS.has(c)).toBe(true);
    expect(LOCAL_ONLY.has(c)).toBe(false);
  }
  expect(LOCAL_ONLY.has('emergencyContacts')).toBe(true);
});

test('the migration creates the three tables with trip scoped policies', () => {
  const sql = readFileSync('supabase/migrations/2026-12-07-sync-group-records.sql', 'utf8');
  for (const t of ['companions', 'votes', 'cost_splits']) expect(sql).toContain("'" + t + "'");
  expect(sql).toContain('can_write_trip(trip_id)');
  expect(sql).toContain('revoke all');
  expect(sql).not.toMatch(/to anon/);
});
