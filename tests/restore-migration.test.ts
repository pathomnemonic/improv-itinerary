import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/2026-12-21-improv-restore.sql', 'utf8');

describe('restore migration SQL (G1)', () => {
  it('creates the private improv-restore bucket', () => {
    expect(migration).toContain("insert into storage.buckets");
    expect(migration).toContain("'improv-restore'");
    // Settlement repair: the delivered assertion looked for the literal
    // 'public = false'; the migration names the column in the insert list
    // and passes false as the value, which is the same fact.
    expect(migration).toContain("values ('improv-restore', 'improv-restore', false)");
  });

  it('creates daybench.improv_restore_files', () => {
    expect(migration).toContain('create table daybench.improv_restore_files');
  });

  it('enables RLS on improv_restore_files', () => {
    expect(migration).toContain('alter table daybench.improv_restore_files enable row level security');
  });

  it('grants select to authenticated for own rows only', () => {
    expect(migration).toContain('grant select on daybench.improv_restore_files to authenticated');
    expect(migration).toContain("user_id = (select auth.uid())");
  });

  it('grants nothing to anon', () => {
    expect(migration).not.toContain('to anon');
    expect(migration).toContain('revoke all on daybench.improv_restore_files from public, anon');
  });

  it('contains no storage policy for any client role', () => {
    // Settlement repair: the delivered test also asserted the file contains
    // no 'create policy' at all, which contradicts its own count check below:
    // the one policy is on improv_restore_files, and that is allowed. The
    // gate is that no policy touches storage.objects.
    // The only policy is on improv_restore_files, not on storage.
    const policyCount = (migration.match(/create policy/g) || []).length;
    expect(policyCount).toBe(1); // only the select policy on improv_restore_files
    expect(migration).not.toContain('storage.objects');
  });

  it('bytes check is between 1 and 5242880', () => {
    expect(migration).toContain('bytes between 1 and 5242880');
  });

  it('delete_my_app_data includes improv_restore_files', () => {
    const deleteFunc = migration.slice(migration.indexOf('delete_my_app_data'));
    expect(deleteFunc).toContain('improv_restore_files');
    // Preserves existing email deletes.
    expect(deleteFunc).toContain('improv_email_inbox');
    expect(deleteFunc).toContain('improv_email_addresses');
    expect(deleteFunc).toContain('profiles');
    expect(deleteFunc).toContain('public.feedback');
  });
});
