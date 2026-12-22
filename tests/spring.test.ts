import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SPRINGS, overshoot, settleSeconds, springAt, springDurationMs, springEasing, springTokensCss } from '../src/core/spring';

const css = readFileSync(resolve(__dirname, '../src/style.css'), 'utf-8');

describe('spring system', () => {
  it('starts at 0 and settles at 1', () => {
    for (const s of Object.values(SPRINGS)) {
      expect(springAt(s, 0)).toBeCloseTo(0, 5);
      expect(springAt(s, 3)).toBeCloseTo(1, 3);
    }
  });
  it('heavier weights settle slower and stretch less', () => {
    expect(settleSeconds(SPRINGS.light)).toBeLessThan(settleSeconds(SPRINGS.medium));
    expect(settleSeconds(SPRINGS.medium)).toBeLessThan(settleSeconds(SPRINGS.heavy));
    expect(overshoot(SPRINGS.light)).toBeGreaterThan(overshoot(SPRINGS.heavy));
    expect(overshoot(SPRINGS.heavy)).toBeLessThan(0.05);
  });
  it('durations stay snappy', () => {
    for (const w of ['light', 'medium', 'heavy'] as const) expect(springDurationMs(w)).toBeLessThanOrEqual(520);
  });
  it('easing is a monotone-start linear() that ends on 1', () => {
    const e = springEasing(SPRINGS.medium);
    expect(e.startsWith('linear(0, ')).toBe(true);
    expect(e.endsWith(', 1)')).toBe(true);
  });
  it('the stylesheet carries exactly the generated tokens', () => {
    for (const line of springTokensCss().split('\n')) expect(css).toContain(line.trim());
    expect(css).toContain('@supports (transition-timing-function: linear(0, 1))');
  });
});
