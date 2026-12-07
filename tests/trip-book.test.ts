import { describe, expect, it } from 'vitest';
import { buildTripBook } from '../src/core/trip-book';
import type { Day, Item, Trip } from '../src/core/types';

const trip: Trip = { id: 't', title: 'Spring in Lisbon', startDate: '2027-05-01', endDate: '2027-05-02', destinations: ['Lisbon'], createdBy: 'x', createdAtISO: '2027-01-01T00:00:00Z' } as Trip;
const days: Day[] = [
  { id: 'd2', tripId: 't', date: '2027-05-02', title: 'Second', note: '' },
  { id: 'd1', tripId: 't', date: '2027-05-01', title: 'First', note: '' },
];
let n = 0;
const mk = (dayId: string, title: string, startMin: number | null, extra: Partial<Item> = {}): Item => {
  n++;
  return { id: 'i' + n, tripId: 't', dayId, kind: 'anchor', title, notes: 'Private line\nmore', startMin, endMin: startMin === null ? null : startMin + 60, durationMin: 60, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n, costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z', ...extra } as Item;
};

describe('trip book', () => {
  const items = [mk('d1', 'Tram', 600), mk('d1', 'Lunch', 720, { status: 'done', visibility: 'shared' }), mk('d2', 'Museum', 540, { status: 'dropped' })];
  it('orders days and stops and counts only what was not skipped', () => {
    const b = buildTripBook(trip, days, items);
    expect(b.pages.map((p) => p.date)).toEqual(['2027-05-01', '2027-05-02']);
    expect(b.pages[0].stops.map((s) => s.title)).toEqual(['Tram', 'Lunch']);
    expect(b.stopCount).toBe(2);
    expect(b.pages[1].stops[0].fate).toBe('skipped');
  });
  it('leaves private notes out unless asked', () => {
    const quiet = buildTripBook(trip, days, items);
    expect(quiet.pages[0].stops[0].note).toBe('');
    expect(quiet.pages[0].stops[1].note).toBe('Private line');
    expect(buildTripBook(trip, days, items, { includePrivateNotes: true }).pages[0].stops[0].note).toBe('Private line');
  });
});
