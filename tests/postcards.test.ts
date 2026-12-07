import { describe, expect, it } from 'vitest';
import { awardsFor, captionFor, postcardsFor } from '../src/core/postcards';
import { buildSampleThreeWeeks } from '../src/data/fixture-long-trip';

describe('postcards and awards', () => {
  const { days, items } = buildSampleThreeWeeks();
  it('makes one postcard per stay with a stable hue', () => {
    const cards = postcardsFor(days, items);
    expect(cards.map((c) => c.city)).toEqual(['Lisbon', 'Seville', 'Rome', 'Athens', 'Istanbul']);
    expect(cards[0]!.nights).toBe(5);
    expect(cards[0]!.country).toBe('Portugal');
    expect(postcardsFor(days, items)[2]!.hue).toBe(cards[2]!.hue);
  });
  it('words the caption by count', () => {
    expect(captionFor('Rome', 1, 1)).toBe('One night, 1 plan. Wish you were here.');
    expect(captionFor('Rome', 3, 0)).toContain('Nothing planned');
  });
  it('awards state their facts', () => {
    const a = awardsFor(days, items);
    expect(a.find((x) => x.id === 'roamer')?.detail).toContain('countries');
    expect(a.find((x) => x.id === 'flyer')?.detail).toBe('4 flights.');
    expect(a.every((x) => x.detail.length > 0)).toBe(true);
  });
  it('names the most walked day only when it was a real walk', () => {
    const day = { id: 'wd', tripId: 't', date: '2027-05-01', title: 'Hills', note: '' } as never;
    const mk = (n: number, lat: number) => ({ id: 'w' + n, tripId: 't', dayId: 'wd', kind: 'anchor', title: 'S' + n, notes: '', startMin: 540 + n * 120, endMin: 600 + n * 120, durationMin: 60, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n, costAmount: null, costCurrency: null, createdBy: 't', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z', coords: { lat, lng: 0 } }) as never;
    const far = awardsFor([day], [mk(0, 0), mk(1, 0.05), mk(2, 0.1)]);
    expect(far.find((x) => x.id === 'walker')?.detail).toContain('Hills');
    const near = awardsFor([day], [mk(0, 0), mk(1, 0.001)]);
    expect(near.find((x) => x.id === 'walker')).toBeUndefined();
  });
  it('gives nothing for an empty trip', () => {
    expect(postcardsFor([], [])).toEqual([]);
    expect(awardsFor([], [])).toEqual([]);
  });
});
