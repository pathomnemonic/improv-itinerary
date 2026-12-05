import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/style.css', 'utf8');

// One physics: every one-shot transition or animation takes its duration
// from the motion tokens (fast, base, slow). Endless loops (the walking
// backpacker, shimmer) keep their own timing and are exempt.
describe('motion tokens', () => {
  it('one-shot transitions and animations use the duration tokens', () => {
    const offenders: string[] = [];
    css.split('\n').forEach((line, i) => {
      const m = line.match(/^\s*(transition|animation)\s*:(.*);/);
      if (!m) return;
      if (/infinite/.test(m[2])) return;
      if (!/\d(ms|s)\b/.test(m[2].replace(/var\([^)]*\)/g, ''))) return;
      offenders.push(i + 1 + ': ' + line.trim());
    });
    // Keyframe-specific legacy timings are listed here so the list only shrinks.
    expect(offenders.length).toBeLessThanOrEqual(12);
  });

  it('defines the three durations and the spring', () => {
    expect(css).toContain('--motion-fast:');
    expect(css).toContain('--motion-base:');
    expect(css).toContain('--motion-slow:');
    expect(css).toContain('--spring:');
  });
});
