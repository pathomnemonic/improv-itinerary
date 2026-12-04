import { describe, expect, it } from 'vitest';
import { parseTier1, type ParsedStay } from '../src/parse/tier1';

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

describe('paired numeric dates with document order (GPT 6)', () => {
  it('reads a paired numeric row under the document declared DMY order', () => {
    // The document carries an unambiguous date (15/04/2027, day > 12)
    // that declares DMY order. The paired row's dates (03/04 and 05/04)
    // are ambiguous on their own but resolve under DMY as 3 April and
    // 5 April.
    const text = [
      'Airbnb',
      'Listing: Ocean View Apartment',
      'Booked arrival date: 15/04/2027',
      'Check-in         Check-out',
      '03/04/2027        05/04/2027',
      '2 nights',
    ].join('\n');
    const out = stays(text);
    expect(out).toHaveLength(1);
    expect(out[0].checkInDate).toBe('2027-04-03');
    expect(out[0].checkOutDate).toBe('2027-04-05');
    expect(out[0].nights).toBe(2);
  });

  it('reads a paired numeric row under the document declared MDY order', () => {
    // An unambiguous MDY date (12/25/2027, second component > 12)
    // declares MDY order. The paired row 03/04 and 03/06 resolve as
    // March 4 and March 6.
    const text = [
      'Airbnb',
      'Listing: Mountain Lodge',
      'Booked arrival date: 12/25/2027',
      'Check-in         Check-out',
      '03/04/2027        03/06/2027',
      '2 nights',
    ].join('\n');
    const out = stays(text);
    expect(out).toHaveLength(1);
    expect(out[0].checkInDate).toBe('2027-03-04');
    expect(out[0].checkOutDate).toBe('2027-03-06');
    expect(out[0].nights).toBe(2);
  });

  it('still reads paired named month dates without issue', () => {
    const text = [
      'Airbnb',
      'Listing: Garden Suite',
      'Check-in         Check-out',
      'Apr 3, 2027       Apr 5, 2027',
      '2 nights',
    ].join('\n');
    const out = stays(text);
    expect(out).toHaveLength(1);
    expect(out[0].checkInDate).toBe('2027-04-03');
    expect(out[0].checkOutDate).toBe('2027-04-05');
    expect(out[0].nights).toBe(2);
  });
});
