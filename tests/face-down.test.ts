import { describe, expect, it } from 'vitest';
import { makeFaceDownDetector } from '../src/core/face-down';

const s = (t: number, x: number, y: number, z: number) => ({ t, x, y, z });

describe('face down', () => {
  it('needs the hold before going down', () => {
    const d = makeFaceDownDetector();
    expect(d(s(0, 0, 0, -9.8))).toBeNull();
    expect(d(s(1000, 0.2, 0.1, -9.8))).toBeNull();
    expect(d(s(1600, 0.2, 0.1, -9.7))).toBe('down');
    expect(d(s(2000, 0, 0, -9.8))).toBeNull();
  });
  it('a face up phone or a tilted one never counts', () => {
    const d = makeFaceDownDetector();
    for (let t = 0; t < 4000; t += 200) expect(d(s(t, 0, 0, 9.8))).toBeNull();
    for (let t = 0; t < 4000; t += 200) expect(d(s(5000 + t, 6, 0, -8.5))).toBeNull();
  });
  it('a brief flip resets the timer', () => {
    const d = makeFaceDownDetector();
    d(s(0, 0, 0, -9.8));
    d(s(1000, 0, 0, 5));
    expect(d(s(1700, 0, 0, -9.8))).toBeNull();
  });
  it('comes back up when lifted', () => {
    const d = makeFaceDownDetector();
    d(s(0, 0, 0, -9.8));
    expect(d(s(1600, 0, 0, -9.8))).toBe('down');
    expect(d(s(1800, 0, 0, 2))).toBe('up');
  });
});
