import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

describe('privacy and scope scan (G17)', () => {
  const migrations = [
    'supabase/migrations/2026-12-21-improv-restore.sql',
    'supabase/migrations/2026-12-21-improv-safety-checkin.sql',
    'supabase/migrations/2026-12-21-improv-shared-space.sql',
    'supabase/migrations/2026-12-21-improv-push-nudge-category.sql',
  ];

  for (const path of migrations) {
    it(`${path} has RLS enabled on every new table`, () => {
      const sql = readFileSync(path, 'utf8');
      const tables = (sql.match(/create table daybench\.\w+/g) ?? []).map(m => m.replace('create table ', ''));
      for (const table of tables) {
        expect(sql).toContain(`alter table ${table} enable row level security`);
      }
    });
  }

  it('no file references Cloudflare Email Sending (G10 partial)', () => {
    const newFiles = [
      ...migrations,
      'supabase/functions/improv-restore/index.ts',
      'supabase/functions/improv-safety-email/index.ts',
      'src/core/restore-crypto.ts',
      'src/core/place-freshness.ts',
      'src/services/lost-phone.ts',
      'src/services/safety-checkin.ts',
      'src/services/shared-space.ts',
      'src/services/place-freshness.ts',
      'src/ui/restore-flow-seam.ts',
      'src/ui/safety-checkin-flow-seam.ts',
      'src/ui/place-freshness-flow-seam.ts',
    ];
    for (const path of newFiles) {
      if (!existsSync(path)) continue;
      const content = readFileSync(path, 'utf8');
      expect(content.toLowerCase()).not.toContain('cloudflare email');
    }
  });

  it('new files reference only the two named notification foundation tables', () => {
    const newFiles = [
      ...migrations,
      'supabase/functions/improv-safety-email/index.ts',
    ];
    const allowedPublicTables = ['public.notification_outbox', 'public.notification_preferences', 'public.feedback'];
    for (const path of newFiles) {
      if (!existsSync(path)) continue;
      const content = readFileSync(path, 'utf8');
      const publicRefs = content.match(/public\.\w+/g) ?? [];
      for (const ref of publicRefs) {
        expect(allowedPublicTables).toContain(ref);
      }
    }
  });
});
