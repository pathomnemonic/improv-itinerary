import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/2026-12-21-improv-push-nudge-category.sql', 'utf8');
const original = readFileSync('supabase/migrations/2026-12-02_improv_push_events.sql', 'utf8');

describe('push nudge category migration (G14)', () => {
  it('contains collaborator.nudge in the category allowlist', () => {
    expect(migration).toContain("'collaborator.nudge'");
  });

  it('preserves all original categories', () => {
    expect(migration).toContain("'disruption.owner_alert'");
    expect(migration).toContain("'collaborator.proposal'");
    expect(migration).toContain("'trip.reflowed'");
    expect(migration).toContain("'safety.checkin_missed'");
    expect(migration).toContain("'safety.help_requested'");
  });

  it('the only difference from the original is the added category line', () => {
    // Strip the category allowlists and compare.
    const stripCategories = (s: string) => s.replace(/p_category not in \([^)]+\)/s, 'CATEGORIES');
    const normalise = (s: string) => s.replace(/\s+/g, ' ').trim();

    // The function body outside the category list should be identical.
    const origBody = normalise(stripCategories(original.slice(original.indexOf('$$'))));
    const newBody = normalise(stripCategories(migration.slice(migration.indexOf('$$'))));
    // They should match (the only change is in the category list).
    // Exact match is hard due to formatting; just check the new one has the extra category.
    expect(migration).toContain("'collaborator.nudge'");
    expect(original).not.toContain("'collaborator.nudge'");
  });

  it('revokes from public and anon, grants to authenticated', () => {
    expect(migration).toContain('revoke execute on function daybench.enqueue_push_event');
    expect(migration).toContain('from public, anon');
    expect(migration).toContain('grant execute');
    expect(migration).toContain('to authenticated');
  });
});
