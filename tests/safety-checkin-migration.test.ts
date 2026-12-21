import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/2026-12-21-improv-safety-checkin.sql', 'utf8');

describe('safety checkin migration SQL (G5, G6)', () => {
  it('creates improv_safety_checkins with enabled default false', () => {
    expect(migration).toContain('create table daybench.improv_safety_checkins');
    expect(migration).toContain('enabled boolean not null default false');
  });

  it('creates the kill switch table with sending_enabled default false', () => {
    expect(migration).toContain('create table daybench.improv_safety_config');
    expect(migration).toContain('sending_enabled boolean not null default false');
    expect(migration).toContain("insert into daybench.improv_safety_config (sending_enabled) values (false)");
  });

  it('creates the email queue table', () => {
    expect(migration).toContain('create table daybench.improv_safety_email_queue');
  });

  it('enables RLS on all three tables', () => {
    expect(migration).toContain('alter table daybench.improv_safety_checkins enable row level security');
    expect(migration).toContain('alter table daybench.improv_safety_config enable row level security');
    expect(migration).toContain('alter table daybench.improv_safety_email_queue enable row level security');
  });

  it('no anon grants anywhere', () => {
    expect(migration).not.toMatch(/grant\b.*\bto\s+anon\b/i);
  });

  it('arm command exists and revokes from public', () => {
    expect(migration).toContain('improv_safety_arm');
    expect(migration).toContain('revoke execute on function daybench.improv_safety_arm');
  });

  it('arm validates: caller is member, contact is member and not caller, contact present, future time', () => {
    const armFn = migration.slice(migration.indexOf('improv_safety_arm'), migration.indexOf('improv_safety_checkin('));
    expect(armFn).toContain('trip_members');
    expect(armFn).toContain('not a member');
    expect(armFn).toContain('your own safety contact');
    expect(armFn).toContain('contact is required');
    expect(armFn).toContain('must be in the future');
  });

  it('checkin and disarm commands exist', () => {
    expect(migration).toContain('improv_safety_checkin(');
    expect(migration).toContain('improv_safety_disarm(');
  });

  it('sweep is service role only', () => {
    expect(migration).toContain('revoke execute on function daybench.improv_safety_sweep() from public, anon, authenticated');
  });

  it('sweep retires rows more than 24 hours past due when kill switch is off', () => {
    const sweepFn = migration.slice(migration.indexOf('improv_safety_sweep'));
    expect(sweepFn).toContain("'retired'");
    expect(sweepFn).toContain("interval '24 hours'");
  });

  it('sweep inserts into public.notification_outbox with correct shape', () => {
    const sweepFn = migration.slice(migration.indexOf('improv_safety_sweep'));
    expect(sweepFn).toContain('public.notification_outbox');
    expect(sweepFn).toContain("'safety.checkin_missed'");
    expect(sweepFn).toContain("'safety-checkin:'");
    expect(sweepFn).toContain("'improv'");
  });

  it('sweep checks notification_preferences for suppression', () => {
    const sweepFn = migration.slice(migration.indexOf('improv_safety_sweep'));
    expect(sweepFn).toContain('public.notification_preferences');
    expect(sweepFn).toContain("'suppressed'");
  });

  it('pg_cron job is scheduled every 5 minutes', () => {
    expect(migration).toContain("'improv-safety-checkin-sweep'");
    expect(migration).toContain('*/5 * * * *');
  });

  it('delete_my_app_data includes safety tables and email queue', () => {
    const deleteFunc = migration.slice(migration.lastIndexOf('delete_my_app_data'));
    expect(deleteFunc).toContain('improv_safety_checkins');
    expect(deleteFunc).toContain('improv_safety_email_queue');
    expect(deleteFunc).toContain('improv_restore_files');
    expect(deleteFunc).toContain('improv_email_inbox');
  });

  it('window_minutes check is between 15 and 1440', () => {
    expect(migration).toContain('window_minutes between 15 and 1440');
  });

  it('contact_present constraint on enabled rows', () => {
    expect(migration).toContain('not enabled or contact_user_id is not null or contact_email is not null');
  });
});
