import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The shared Supabase project also hosts another app's `iap-verify`.
// Improv's function has its own slug so deploying it never replaces
// the other app's purchase checking.
describe('Improv purchase verification slug', () => {
  const src = readFileSync('src/services/pro.ts', 'utf8');
  it('calls its own slug, never the shared one', () => {
    expect(src).toContain("invoke('improv-iap-verify'");
    expect(src).not.toContain("invoke('iap-verify'");
  });
  it('has a function folder of that name and none of the old one', () => {
    expect(existsSync('supabase/functions/improv-iap-verify/index.ts')).toBe(true);
    expect(existsSync('supabase/functions/iap-verify')).toBe(false);
  });
});
