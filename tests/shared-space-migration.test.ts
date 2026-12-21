import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/2026-12-21-improv-shared-space.sql', 'utf8');

describe('shared space migration SQL (G4, G11, G12, G13)', () => {
  it('creates trip_reactions', () => {
    expect(migration).toContain('create table daybench.trip_reactions');
  });

  it('creates trip_nudges', () => {
    expect(migration).toContain('create table daybench.trip_nudges');
  });

  it('enables RLS on both tables', () => {
    expect(migration).toContain('alter table daybench.trip_reactions enable row level security');
    expect(migration).toContain('alter table daybench.trip_nudges enable row level security');
  });

  it('two partial unique indexes for reaction toggle (G11)', () => {
    expect(migration).toContain('trip_reactions_item_unique');
    expect(migration).toContain('trip_reactions_day_unique');
    expect(migration).toContain('where item_id is not null');
    expect(migration).toContain('where day_id is not null and item_id is null');
  });

  it('no anon grants', () => {
    expect(migration).not.toMatch(/grant\b.*\bto\s+anon\b/i);
  });

  it('reactions have no update policy or update grant', () => {
    expect(migration).not.toContain('trip_reactions_update');
    // The grant line should not include update for reactions.
    // Settlement repair: the delivered test sliced a fixed 200 characters,
    // which runs past the end of the grant statement into the nudges comment
    // (which contains the word update). Slice to the end of the statement.
    const grantStart = migration.indexOf('grant select, insert, delete on daybench.trip_reactions');
    const reactionsGrant = migration.slice(
      grantStart,
      migration.indexOf(';', grantStart) + 1,
    );
    expect(reactionsGrant).not.toContain('update');
  });

  it('nudge select requires can_read_trip and author or recipient (G12)', () => {
    const nudgeSelect = migration.slice(
      migration.indexOf('trip_nudges_select'),
      migration.indexOf('trip_nudges_update'),
    );
    expect(nudgeSelect).toContain('can_read_trip');
    expect(nudgeSelect).toContain('recipient_id = (select auth.uid())');
    expect(nudgeSelect).toContain('author_id = (select auth.uid())');
  });

  it('improv_nudge_send refuses non member recipient and self (G13)', () => {
    const sendFn = migration.slice(
      migration.indexOf('improv_nudge_send'),
      migration.indexOf('improv_nudge_read'),
    );
    expect(sendFn).toContain('not a member of this trip');
    expect(sendFn).toContain('cannot nudge yourself');
  });

  it('improv_nudge_read stamps read_at for recipient only', () => {
    const readFn = migration.slice(migration.indexOf('improv_nudge_read'));
    expect(readFn).toContain('recipient_id = uid');
  });

  it('delete_my_app_data includes reactions and nudges (G4)', () => {
    const deleteFunc = migration.slice(migration.lastIndexOf('delete_my_app_data'));
    expect(deleteFunc).toContain('trip_reactions where author_id = uid');
    expect(deleteFunc).toContain('trip_nudges where author_id = uid or recipient_id = uid');
    // Preserves all prior deletes.
    expect(deleteFunc).toContain('improv_restore_files');
    expect(deleteFunc).toContain('improv_safety_checkins');
    expect(deleteFunc).toContain('improv_safety_email_queue');
    expect(deleteFunc).toContain('improv_email_inbox');
    expect(deleteFunc).toContain('improv_email_addresses');
    expect(deleteFunc).toContain('profiles');
    expect(deleteFunc).toContain('public.feedback');
  });
});
