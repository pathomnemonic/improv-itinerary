import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('journey time scaling', () => {
  const css = readFileSync('src/style.css', 'utf8');
  const js = readFileSync('src/ui/journey.ts', 'utf8');

  it('every segment carries its minutes to the stylesheet', () => {
    expect(js).toContain("li.style.setProperty('--span-min'");
    // Forks are no longer excluded from --span-min (D8 fix).
  });

  it('the stylesheet grows a segment with its span, with a minimum and no cap', () => {
    const rule = css.slice(css.indexOf('.journey--ts .journey__seg--stop,'));
    // Strict proportionality: no cap (D1 fix).
    expect(rule).toContain('calc(var(--span-min, 0) * var(--journey-px-per-min))');
    expect(rule).not.toContain('--journey-max-seg');
    // Explicit minimum for very short events (D3 fix).
    expect(rule).toContain('--journey-min-seg: 2.75rem');
    expect(rule).toContain('max(var(--journey-min-seg)');
    // Forks are time-scaled (D8 fix).
    expect(rule).toContain('.journey--ts .journey__seg--fork');
  });

  it('the dead .journey__hero CSS is removed (D9)', () => {
    expect(css).not.toContain('.journey__hero {');
    expect(css).not.toContain('.journey__hero--photo');
    expect(css).not.toContain('.journey__hero-scrim');
  });

  it('the Plan .day__hero CSS is removed (D10)', () => {
    expect(css).not.toContain('.day__hero {');
    expect(css).not.toContain('.day__hero img');
    expect(css).not.toContain('.day__hero-credit');
  });
});
