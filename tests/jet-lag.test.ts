import { describe, expect, it } from 'vitest';
import { jetLagFor } from '../src/core/jet-lag';

const flight = (from: string, to: string, dep: string, arr: string, toCity = to) =>
  ({ id: 'f-' + from + to, kind: 'booking', title: 'Flight', status: 'planned', booking: { subtype: 'flight', fromCode: from, toCode: to, departureUtc: dep, arrivalUtc: arr, toCity } }) as never;

describe('jet lag', () => {
  // New York to Lisbon, arrives 2027-05-15 morning local (5 hours east in May).
  const east = flight('JFK', 'LIS', '2027-05-14T22:00:00Z', '2027-05-15T05:30:00Z', 'Lisbon');

  it('notes the landing day and the two after, and says east is harder', () => {
    const d1 = jetLagFor([east], '2027-05-15')!;
    expect(d1.dayNumber).toBe(1);
    expect(d1.hours).toBe(5);
    expect(d1.text).toContain('5 hours east');
    expect(d1.text).toContain('harder');
    expect(jetLagFor([east], '2027-05-17')!.dayNumber).toBe(3);
  });

  it('says nothing before landing or after the third day', () => {
    expect(jetLagFor([east], '2027-05-14')).toBeNull();
    expect(jetLagFor([east], '2027-05-18')).toBeNull();
  });

  it('is quiet for a short shift', () => {
    expect(jetLagFor([flight('JFK', 'ORD', '2027-05-14T12:00:00Z', '2027-05-14T15:00:00Z')], '2027-05-14')).toBeNull();
  });

  it('notes a westward trip without the harder way line', () => {
    const west = flight('LIS', 'JFK', '2027-05-20T10:00:00Z', '2027-05-20T18:00:00Z', 'New York');
    const f = jetLagFor([west], '2027-05-20')!;
    expect(f.hours).toBe(-5);
    expect(f.text).toContain('west');
    expect(f.text).not.toContain('harder');
  });

  it('skips airports it has no zone for', () => {
    expect(jetLagFor([flight('QQQ', 'LIS', '2027-05-14T22:00:00Z', '2027-05-15T05:30:00Z')], '2027-05-15')).toBeNull();
  });
});
