import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { COMPLETE_BEAT_MS } from '../src/ui/complete-motion';

describe('complete motion', () => {
  it('holds the action for one short beat', () => {
    expect(COMPLETE_BEAT_MS).toBeGreaterThan(100);
    expect(COMPLETE_BEAT_MS).toBeLessThanOrEqual(300);
  });
  it('has reduced motion and fill styles', () => {
    const css = readFileSync('src/style.css', 'utf8');
    expect(css).toContain('.row--completing');
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.row--completing/);
  });
});
