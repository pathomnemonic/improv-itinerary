import { describe, it, expect } from 'vitest';
import { passUnderway } from '../src/core/wallet';
import type { Day, Item } from '../src/core/types';

const day = { date: '2027-05-15' } as Day;
const item = (startMin: number | null, status = 'planned') => ({ startMin, status }) as unknown as Item;

describe('passUnderway', () => {
  it('is true once a timed booking has started today', () => {
    expect(passUnderway(item(600), day, { date: '2027-05-15', minutes: 601 })).toBe(true);
    expect(passUnderway(item(600), day, { date: '2027-05-15', minutes: 599 })).toBe(false);
  });
  it('is false on other days, untimed, or when not planned', () => {
    expect(passUnderway(item(600), day, { date: '2027-05-14', minutes: 900 })).toBe(false);
    expect(passUnderway(item(null), day, { date: '2027-05-15', minutes: 900 })).toBe(false);
    expect(passUnderway(item(600, 'done'), day, { date: '2027-05-15', minutes: 900 })).toBe(false);
  });
});
