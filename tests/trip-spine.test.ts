import { describe, expect, it } from 'vitest';
import { spineFor } from '../src/core/trip-spine';

const t = { startDate: '2027-05-14', endDate: '2027-05-16', destinations: [] as string[] };
describe('trip spine', () => {
  it('during, before, after', () => {
    expect(spineFor(t, '2027-05-15T10:00:00Z')).toEqual({ fraction: 2 / 3, label: 'Day 2 of 3' });
    expect(spineFor(t, '2027-05-10T10:00:00Z').label).toBe('Starts in 4 days');
    expect(spineFor(t, '2027-05-13T10:00:00Z').label).toBe('Starts tomorrow');
    expect(spineFor(t, '2027-06-01T10:00:00Z')).toEqual({ fraction: 1, label: 'Trip finished' });
  });
  it('junk dates do not throw', () => {
    expect(() => spineFor({ startDate: 'x', endDate: 'y', destinations: [] }, 'z')).not.toThrow();
  });
});
