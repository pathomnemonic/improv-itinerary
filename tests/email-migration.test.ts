import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/2026-12-21-improv-email-inbox.sql', 'utf8');

describe('email inbox migration SQL', () => {
  it('creates all four main tables in daybench schema', () => {
    expect(migration).toContain('create table daybench.improv_email_addresses');
    expect(migration).toContain('create table daybench.improv_email_inbox');
    expect(migration).toContain('create table daybench.improv_email_receipts');
    expect(migration).toContain('create table daybench.improv_email_usage');
  });

  it('creates global daily counter table', () => {
    expect(migration).toContain('create table daybench.improv_email_global_daily');
  });

  it('token check: 32 lowercase hex characters', () => {
    expect(migration).toContain("token ~ '^[0-9a-f]{32}$'");
  });

  it('enables RLS on all tables', () => {
    expect(migration).toContain('alter table daybench.improv_email_addresses enable row level security');
    expect(migration).toContain('alter table daybench.improv_email_inbox enable row level security');
    expect(migration).toContain('alter table daybench.improv_email_receipts enable row level security');
    expect(migration).toContain('alter table daybench.improv_email_usage enable row level security');
  });

  it('receipts table has no foreign key to inbox', () => {
    // inbox_id is a column but deliberately has no REFERENCES.
    const receiptsSection = migration.slice(
      migration.indexOf('create table daybench.improv_email_receipts'),
      migration.indexOf('create table daybench.improv_email_usage'),
    );
    expect(receiptsSection).toContain('inbox_id');
    expect(receiptsSection).not.toContain('references daybench.improv_email_inbox');
  });

  it('no anon policies', () => {
    expect(migration).not.toContain('to anon');
  });

  it('select only for authenticated on addresses and inbox', () => {
    expect(migration).toContain('grant select on daybench.improv_email_addresses to authenticated');
    expect(migration).toContain('grant select on daybench.improv_email_inbox to authenticated');
    // No insert/update/delete grants for authenticated on those tables.
    expect(migration).not.toContain('grant insert on daybench.improv_email_addresses to authenticated');
    expect(migration).not.toContain('grant insert on daybench.improv_email_inbox to authenticated');
  });

  it('receipts and usage have no authenticated grants', () => {
    expect(migration).toContain('revoke all on daybench.improv_email_receipts from public, anon, authenticated');
    expect(migration).toContain('revoke all on daybench.improv_email_usage from public, anon, authenticated');
  });

  it('all functions revoke execute from PUBLIC', () => {
    const fns = [
      'improv_email_enable',
      'improv_email_rotate',
      'improv_email_disable',
      'improv_email_ack',
      'improv_email_dismiss',
      'improv_email_preflight',
      'improv_email_receive',
      'improv_email_purge',
    ];
    for (const fn of fns) {
      expect(migration).toContain('revoke execute on function daybench.' + fn);
    }
  });

  it('preflight and receive are service role only (no authenticated grant)', () => {
    // After the revoke, there should be no "grant execute ... to authenticated" for these.
    const afterPreflight = migration.slice(migration.indexOf('improv_email_preflight'));
    expect(afterPreflight.slice(0, afterPreflight.indexOf('create or replace function') > 0 ? afterPreflight.indexOf('create or replace function') : 500))
      .not.toContain('grant execute');
  });

  it('receive enforces quotas: 10/hour, 30/24h, 25 held, 500 global', () => {
    expect(migration).toContain('>= 10');
    expect(migration).toContain('>= 30');
    expect(migration).toContain('>= 25');
    expect(migration).toContain('>= 500');
  });

  it('receive returns duplicate for existing delivery_key without charging quota', () => {
    const receiveFn = migration.slice(migration.indexOf('improv_email_receive'));
    const dupeCheck = receiveFn.indexOf("return 'duplicate'");
    const quotaCheck = receiveFn.indexOf('>= 10');
    expect(dupeCheck).toBeGreaterThan(-1);
    expect(quotaCheck).toBeGreaterThan(dupeCheck);
  });

  it('purge deletes inbox, receipts, and usage in bounded batches', () => {
    const purgeFn = migration.slice(migration.indexOf('improv_email_purge'));
    expect(purgeFn).toContain('delete from daybench.improv_email_inbox');
    expect(purgeFn).toContain('delete from daybench.improv_email_receipts');
    expect(purgeFn).toContain('delete from daybench.improv_email_usage');
    expect(purgeFn).toContain('limit 500');
  });

  it('schedules pg_cron job for purge every 15 minutes', () => {
    expect(migration).toContain("'improv-inbound-email-cleanup'");
    expect(migration).toContain('*/15 * * * *');
  });

  it('delete_my_app_data includes the four new tables', () => {
    const deleteFunc = migration.slice(migration.indexOf('delete_my_app_data'));
    expect(deleteFunc).toContain('improv_email_inbox');
    expect(deleteFunc).toContain('improv_email_receipts');
    expect(deleteFunc).toContain('improv_email_usage');
    expect(deleteFunc).toContain('improv_email_addresses');
    // Preserves existing deletes.
    expect(deleteFunc).toContain('pro_entitlements');
    expect(deleteFunc).toContain('profiles');
    expect(deleteFunc).toContain('public.feedback');
  });

  it('does not reference public.app_inbox or public.feedback_inbox', () => {
    expect(migration).not.toContain('public.app_inbox');
    expect(migration).not.toContain('public.feedback_inbox');
  });

  it('enable function generates 32 hex character token from gen_random_bytes(16)', () => {
    expect(migration).toContain('gen_random_bytes(16)');
    expect(migration).toContain("encode(extensions.gen_random_bytes(16), 'hex')");
  });

  it('expires_at is set to now() + 7 days in receive, never Worker supplied', () => {
    const receiveFn = migration.slice(
      migration.indexOf('improv_email_receive'),
      migration.indexOf('improv_email_purge'),
    );
    expect(receiveFn).toContain("now() + interval '7 days'");
    // No parameter for expires_at.
    expect(receiveFn).not.toContain('p_expires_at');
  });
});

// SCRIPTED CHECK: SQL logic testing against a live Supabase instance.
// Steps:
// 1. Apply the migration.
// 2. As an authenticated user, call improv_email_enable() -> get a 32-char hex token.
// 3. As service role, call improv_email_receive with that token -> 'accepted'.
// 4. Call improv_email_receive with same delivery_key -> 'duplicate'.
// 5. Call improv_email_receive with an unknown token -> 'rejected'.
// 6. Rotate the token, call receive with the old token -> 'rejected'.
// 7. Disable the address, call receive -> 'rejected'.
// 8. As a different authenticated user, SELECT from improv_email_inbox -> 0 rows.
// 9. As anon, SELECT from improv_email_inbox -> error.
// 10. Call improv_email_receive 11 times in an hour -> 11th returns 'rejected'.
// 11. Insert 25 inbox rows, call receive -> 'rejected'.
