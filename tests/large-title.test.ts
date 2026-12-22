import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

describe('scroll-linked large titles', () => {
  const css = readFileSync('src/style.css', 'utf8');
  it('is scroll driven, supported-gated and off under reduced motion', () => {
    const at = css.indexOf('@keyframes large-title-collapse');
    const block = css.slice(css.lastIndexOf('@supports (animation-timeline: scroll())', at), at + 200);
    expect(block).toContain('prefers-reduced-motion: no-preference');
    expect(block).toContain('animation-timeline: scroll(root block)');
    expect(block).toContain('.home-head h1');
  });
});
