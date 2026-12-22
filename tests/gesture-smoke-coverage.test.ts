import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GESTURES } from '../src/core/gestures';

// Every gesture the help page lists must be driven with real touch input in tools/gesture-smoke.mjs,
// or be exempt here with a reason. A new gesture therefore cannot ship without a real-touch check.
const EXEMPT: Record<string, string> = {
  shake: 'a motion sensor, not a touch; no browser input can fake it (core/shake.ts has its own tests)',
  ladder: 'a plain tap; covered by the app mount tests and the stop row tests',
  retime: 'mouse only by design (touch edits the stop); covered by retime-drag tests',
};

describe('gesture smoke coverage', () => {
  const src = readFileSync('tools/gesture-smoke.mjs', 'utf8');
  const covered = new Set([...src.matchAll(/covers:\s*\[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1])));
  it('has a real touch check for every touch gesture', () => {
    const missing = GESTURES.filter((g) => !covered.has(g.id) && !EXEMPT[g.id]).map((g) => g.id);
    expect(missing).toEqual([]);
  });
  it('keeps the exemptions honest: nothing exempt is also covered, and every exemption names a real gesture', () => {
    for (const id of Object.keys(EXEMPT)) {
      expect(GESTURES.some((g) => g.id === id)).toBe(true);
      expect(covered.has(id)).toBe(false);
    }
  });
});
