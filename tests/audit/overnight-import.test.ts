import { describe, it, expect } from 'vitest';
import { parseItineraryJson } from '../../src/parse/itinerary-json';

describe('past-midnight items on import', () => {
  const doc = (start: string, end: string): string =>
    JSON.stringify({ title: 'T', startDate: '2027-03-05', endDate: '2027-03-05', days: [{ date: '2027-03-05', items: [{ type: 'anchor', title: 'Night train', start, end }] }] });
  it('stores an evening to early-morning item past 1440', () => {
    const r = parseItineraryJson(doc('23:00', '01:30'));
    expect(r.ok).toBe(true);
    if (r.ok) expect((r.plan.days[0].entries[0] as { item: { endMin: number | null } }).item.endMin).toBe(1530);
  });
  it('leaves an ordinary same-day end alone, and a small typo alone', () => {
    const a = parseItineraryJson(doc('09:00', '10:30'));
    const b = parseItineraryJson(doc('14:00', '13:00'));
    if (a.ok) expect((a.plan.days[0].entries[0] as { item: { endMin: number | null } }).item.endMin).toBe(630);
    if (b.ok) expect((b.plan.days[0].entries[0] as { item: { endMin: number | null } }).item.endMin).toBe(780);
  });
});
