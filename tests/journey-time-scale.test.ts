import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('journey time scaling', () => {
  const css = readFileSync('src/style.css', 'utf8');
  const js = readFileSync('src/ui/journey.ts', 'utf8');
  it('every non fork segment carries its minutes to the stylesheet', () => {
    expect(js).toContain("li.style.setProperty('--span-min'");
    expect(js).toContain("seg.type !== 'fork'");
  });
  it('the stylesheet grows a segment with its span and caps it', () => {
    const rule = css.slice(css.indexOf('.journey--ts .journey__seg--stop,\n.journey--ts .journey__seg--loose'));
    expect(rule).toContain('calc(var(--span-min, 0) * var(--journey-px-per-min))');
    expect(rule).toContain('--journey-max-seg: 15rem');
  });
});
