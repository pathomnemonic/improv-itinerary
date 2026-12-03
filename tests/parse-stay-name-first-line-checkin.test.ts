import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedStay } from '../src/parse/tier1';

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

describe('stay name resolution when check-in is the first line (fix/stay-name-first-line-checkin)', () => {
  it('resolves the property name from a Property label printed after a first-line check-in', () => {
    const text = [
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'Property: Seaside Retreat Hotel',
      'Double Room, Sea View',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].propertyName).toBe('Seaside Retreat Hotel');
    expect(found[0].checkInDate).toBe('2027-03-12');
    expect(found[0].checkOutDate).toBe('2027-03-14');
    expect(found[0].nights).toBe(2);
  });

  it('returns null when check-in is line 0 and no property label or plausible name exists', () => {
    const text = [
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(0);
  });
});