import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/style.css', 'utf8');

describe('weather ambience is off under reduced motion and calm mode', () => {
  it('hides the whole layer, not just its animation', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.wx, \.wx-drop \{ display: none !important; \} \}/);
    expect(css).toMatch(/:root\[data-calm='on'\] \.wx, :root\[data-calm='on'\] \.wx-drop \{ display: none !important; \}/);
  });
});
