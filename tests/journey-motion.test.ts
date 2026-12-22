import { describe, it, expect } from 'vitest';
import {
  overrunMinutes,
  stretchLevel,
  stretchNote,
  shouldDrawIn,
} from '../src/core/journey-motion';

describe('journey motion', () => {
  it('measures overrun past the planned end', () => {
    expect(overrunMinutes({ nowMin: 700, stop: { startMin: 600, durationMin: 60 } })).toBe(40);
    expect(overrunMinutes({ nowMin: 650, stop: { startMin: 600, durationMin: 60 } })).toBe(0);
    expect(overrunMinutes({ nowMin: 700, stop: { startMin: null, durationMin: 60 } })).toBe(0);
    expect(overrunMinutes({ nowMin: 700, stop: null })).toBe(0);
  });
  it('levels the stretch', () => {
    expect(stretchLevel(4)).toBe(0);
    expect(stretchLevel(5)).toBe(1);
    expect(stretchLevel(15)).toBe(2);
    expect(stretchLevel(45)).toBe(3);
  });
  it('states the delay in words only when there is one', () => {
    expect(stretchNote(2)).toBeNull();
    expect(stretchNote(20)).toContain('20 min');
  });
  it('draws in once and never under reduced motion', () => {
    expect(shouldDrawIn(false, false)).toBe(true);
    expect(shouldDrawIn(true, false)).toBe(false);
    expect(shouldDrawIn(false, true)).toBe(false);
  });
});

import { readFileSync } from 'node:fs';

describe('journey motion wiring', () => {
  const css = readFileSync('src/style.css', 'utf8');
  const js = readFileSync('src/ui/journey.ts', 'utf8');
  it('the rail draw-in has a reduced-motion off switch and plays once', () => {
    expect(js).toContain('shouldDrawIn(railDrawn');
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.journey__track--draw::before \{ animation: none/);
  });
  it('an overrun is stated as a status line, not only drawn', () => {
    expect(js).toContain('journey__stretch-note');
    expect(js).toContain("setAttribute('role', 'status')");
  });
});
