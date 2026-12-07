import { describe, expect, it } from 'vitest';
import { makeShakeDetector } from '../src/core/shake';

const run = (det: (s: { t: number; x: number; y: number; z: number }) => boolean, pts: [number, number][]): boolean[] =>
  pts.map(([t, v]) => det({ t, x: v, y: 0, z: 9.8 }));

describe('shake', () => {
  it('fires on a vigorous shake', () => {
    const d = makeShakeDetector();
    const out = run(d, [[0, 0], [100, 20], [200, -20], [300, 20], [400, -20], [500, 20]]);
    expect(out.some(Boolean)).toBe(true);
  });
  it('ignores a single bump and gentle walking', () => {
    const d = makeShakeDetector();
    expect(run(d, [[0, 0], [100, 30], [200, 0], [300, 0]]).some(Boolean)).toBe(false);
    const w = makeShakeDetector();
    expect(run(w, Array.from({ length: 30 }, (_, i): [number, number] => [i * 100, i % 2 ? 3 : 0])).some(Boolean)).toBe(false);
  });
  it('cools down and survives bad numbers', () => {
    const d = makeShakeDetector();
    const out = run(d, Array.from({ length: 12 }, (_, i): [number, number] => [i * 100, i % 2 ? 20 : -20]));
    expect(out.filter(Boolean).length).toBe(1);
    expect(d({ t: 5000, x: NaN, y: 0, z: 0 })).toBe(false);
  });
});
