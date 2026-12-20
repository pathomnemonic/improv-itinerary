import { describe, expect, it } from 'vitest';
import { tripHealth, uncoveredNights, windowCloseMin } from '../src/core/trip-health';
import type { Day, Item } from '../src/core/types';

const day = (n: number): Day => ({ id: 'd' + n, tripId: 't', date: '2027-04-' + String(n).padStart(2, '0'), title: '', note: '' }) as Day;
function item(p: Partial<Item> & { id: string; dayId: string }): Item {
  return { tripId: 't', kind: 'anchor', title: 'Stop', notes: '', startMin: null, endMin: null, durationMin: null, status: 'planned', booking: null, ...p } as Item;
}
const hotel = (id: string, dayId: string, checkIn: string, nights: number) =>
  item({ id, dayId, kind: 'booking', title: 'Hotel ' + id, booking: { subtype: 'hotel', provider: '', reference: '', address: '', cutoffs: [], checkInDate: checkIn, nights } as never });
const flight = (id: string, dayId: string, s: number, e: number) =>
  item({ id, dayId, kind: 'booking', title: 'Flight ' + id, startMin: s, endMin: e, booking: { subtype: 'flight', provider: '', reference: '', address: '', cutoffs: [] } as never });

describe('trip health', () => {
  const days = [1, 2, 3, 4].map(day);
  it('finds nights no stay covers and groups them', () => {
    const items = [hotel('a', 'd1', '2027-04-01', 1)];
    expect(uncoveredNights(days, items)).toEqual([['2027-04-02', '2027-04-03']]);
    const f = tripHealth(days, items);
    expect(f.some((x) => x.severity === 'warn' && /2 nights/.test(x.text))).toBe(true);
  });
  it('is quiet about stays when the trip has none', () => {
    expect(tripHealth(days, []).some((x) => /No stay/.test(x.text))).toBe(false);
  });
  it('warns on a connection under an hour and notes one under ninety minutes', () => {
    const items = [flight('a', 'd1', 480, 600), flight('b', 'd1', 640, 720), flight('c', 'd2', 480, 600), flight('d', 'd2', 675, 720)];
    const f = tripHealth(days, items).filter((x) => /minutes between/.test(x.text));
    expect(f.find((x) => x.dayId === 'd1')?.severity).toBe('warn');
    expect(f.find((x) => x.dayId === 'd2')?.severity).toBe('note');
  });
  it('notes an arrival with no transfer, and accepts one when planned', () => {
    const base = [flight('a', 'd1', 480, 600), item({ id: 's', dayId: 'd1', title: 'Old town walk', startMin: 780, endMin: 840 })];
    expect(tripHealth(days, base).some((x) => /No way from/.test(x.text))).toBe(true);
    const withTransfer = [...base, item({ id: 'x', dayId: 'd1', title: 'Airport train', startMin: 640, endMin: 700 })];
    expect(tripHealth(days, withTransfer).some((x) => /No way from/.test(x.text))).toBe(false);
  });
  it('does not call an overnight flight a missing stay', () => {
    const items = [hotel('a', 'd1', '2027-04-01', 1), flight('o', 'd2', 1260, 1500)];
    expect(uncoveredNights(days, items).flat()).not.toContain('2027-04-02');
  });
  it('reads a check in window close and warns on a late landing', () => {
    expect(windowCloseMin('3:00 PM - 11:00 PM')).toBe(1380);
    expect(windowCloseMin('from 15:00 to 22:00')).toBe(1320);
    expect(windowCloseMin('anytime')).toBeNull();
    const h = hotel('h', 'd1', '2027-04-01', 2);
    (h.booking as { arrival?: { checkInWindow?: string } }).arrival = { checkInWindow: '3:00 PM - 11:00 PM' };
    const late = tripHealth(days, [h, flight('f', 'd1', 1200, 1350)]);
    expect(late.some((x) => /stops checking in/.test(x.text))).toBe(true);
    const early = tripHealth(days, [h, flight('f', 'd1', 600, 700)]);
    expect(early.some((x) => /stops checking in/.test(x.text))).toBe(false);
  });
});

describe('confirmation numbers', () => {
  it('notes a live booking with no reference, and not one that has one or is dropped', () => {
    const day = { id: 'd1', tripId: 't', date: '2027-03-10' } as never;
    const mk = (id: string, reference: string, status = 'planned') =>
      ({ id, tripId: 't', dayId: 'd1', kind: 'booking', status, title: 'Item ' + id, startMin: 600, endMin: 660,
         booking: { subtype: 'tour', provider: '', reference, address: '', cutoffs: [] } }) as never;
    const out = tripHealth([day], [mk('a', ''), mk('b', 'XY12'), mk('c', '', 'dropped')]);
    const refs = out.filter((f) => f.kind === 'no-reference');
    expect(refs).toHaveLength(1);
    expect(refs[0].itemIds).toEqual(['a']);
    expect(refs[0].severity).toBe('note');
  });
});
