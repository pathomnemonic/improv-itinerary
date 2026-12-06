import { describe, it, expect } from 'vitest';
import { isNewerBuild } from '../src/ui/update-check';
import { FIXED_TIP, fixedBadgeHtml } from '../src/ui/fixed-badge';

describe('update check', () => {
  it('offers a refresh only when a different served id exists', () => {
    expect(isNewerBuild('1', '2')).toBe(true);
    expect(isNewerBuild('1', '1')).toBe(false);
    expect(isNewerBuild('', '2')).toBe(false);
    expect(isNewerBuild('1', null)).toBe(false);
  });
});

describe('fixed lock', () => {
  it('is a lock with a tip, the word kept for screen readers only', () => {
    const html = fixedBadgeHtml();
    expect(html).toContain('data-tip="' + FIXED_TIP + '"');
    expect(html).toContain('class="visually-hidden">Fixed');
  });
});
