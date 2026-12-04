import { describe, expect, it } from 'vitest';
import { nearestSnap, nextSnap, snapOffsets } from '../src/ui/sheet-drag';

describe('sheet snap math', () => {
  const o = snapOffsets(600, 160);
  it('places full at 0, half at the middle, peek leaving the peek height', () => {
    expect(o).toEqual({ full: 0, quarter: 150, half: 300, peek: 440 });
  });
  it('never offsets past the sheet when it is shorter than the peek', () => {
    expect(snapOffsets(100, 160).peek).toBe(0);
  });
  it('snaps to the nearest point at rest', () => {
    expect(nearestSnap(20, 0, o)).toBe('full');
    expect(nearestSnap(320, 0, o)).toBe('half');
    expect(nearestSnap(160, 0, o)).toBe('quarter');
    expect(nearestSnap(400, 0, o)).toBe('peek');
  });
  it('a flick carries past the nearest point', () => {
    expect(nearestSnap(330, -1.5, o)).toBe('full');
    expect(nearestSnap(330, 1.5, o)).toBe('peek');
  });
  it('steps peek, half, full, peek from the keyboard', () => {
    expect(nextSnap('peek')).toBe('half');
    expect(nextSnap('half')).toBe('quarter');
    expect(nextSnap('quarter')).toBe('full');
    expect(nextSnap('full')).toBe('peek');
  });
});

describe('peek height', () => {
  it('a taller peek lifts the peek offset target', () => {
    expect(snapOffsets(600, 252).peek).toBe(348);
    expect(snapOffsets(600).peek).toBe(432);
  });
});
