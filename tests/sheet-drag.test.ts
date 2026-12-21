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

import { dragOwner, DAY_DETENTS } from '../src/ui/sheet-drag';
describe('day canvas detents and drag arbitration', () => {
  it('has three detents and cycles through them', () => {
    expect(DAY_DETENTS).toEqual(['peek', 'quarter', 'full']);
    expect(nextSnap('peek', DAY_DETENTS)).toBe('quarter');
    expect(nextSnap('quarter', DAY_DETENTS)).toBe('full');
    expect(nextSnap('full', DAY_DETENTS)).toBe('peek');
  });
  it('finger up raises the sheet until detail, then scrolls', () => {
    expect(dragOwner(0, -40, 'peek', 0)).toBe('sheet');
    expect(dragOwner(0, -40, 'quarter', 0)).toBe('sheet');
    expect(dragOwner(0, -40, 'full', 0)).toBe('scroll');
  });
  it('finger down lowers the sheet only from detail at the top; at list it is left for Adjust my day', () => {
    expect(dragOwner(0, 40, 'full', 0)).toBe('sheet');
    expect(dragOwner(0, 40, 'full', 120)).toBe('scroll');
    expect(dragOwner(0, 40, 'quarter', 0)).toBe('scroll');
  });
  it('a mostly sideways drag is never the sheet', () => {
    expect(dragOwner(60, -40, 'quarter', 0)).toBe('scroll');
  });
});
