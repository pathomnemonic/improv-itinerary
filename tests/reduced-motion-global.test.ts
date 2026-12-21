import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// C2: every animation and transition has a reduced-motion version because one rule stops them all.
// If this rule is ever narrowed, every keyframe in the stylesheet needs its own override instead.
describe('reduced motion', () => {
  const css = readFileSync('src/style.css', 'utf8');
  it('stops all animation and transitions under prefers-reduced-motion', () => {
    const m = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*html\s*\{[^}]*\}\s*\*,\s*\*::before,\s*\*::after\s*\{([^}]*)\}/);
    expect(m).not.toBeNull();
    expect(m![1]).toMatch(/animation:\s*none\s*!important/);
    expect(m![1]).toMatch(/transition:\s*none\s*!important/);
  });
});
