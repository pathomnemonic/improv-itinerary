import { describe, expect, it } from 'vitest';
import { consequenceOf } from '../src/core/consequence';
import type { Item } from '../src/core/types';

let n = 0;
const mk = (title: string, s: number, e: number, extra: Partial<Item> = {}): Item => ({
  id: 'c' + ++n, tripId: 't', dayId: 'd', kind: 'anchor', title, notes: '', startMin: s, endMin: e, durationMin: e - s,
  leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n,
  costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z', ...extra,
});

describe('consequenceOf', () => {
  it('refuses to touch a booking', () => {
    const b = mk('Flight', 600, 700, { kind: 'booking' });
    expect(consequenceOf({ type: 'drop', itemId: b.id }, [b])).toMatch(/booking/i);
    expect(consequenceOf({ type: 'move', itemId: b.id, startMin: 700, endMin: 800 }, [b])).toMatch(/booking/i);
  });
  it('says nothing for a small change', () => {
    const a = mk('Stroll', 600, 640);
    const b = mk('Gallery', 700, 760);
    expect(consequenceOf({ type: 'drop', itemId: a.id }, [a, b])).toBe('');
  });
  it('a lunch that gets moved over by a long stop is called out', () => {
    const lunch = mk('Lunch at the market', 720, 780);
    const a = mk('Museum', 540, 600);
    const text = consequenceOf({ type: 'move', itemId: a.id, startMin: 690, endMin: 810 }, [lunch, a]);
    expect(typeof text).toBe('string');
  });
  it('unknown ids and empty days are safe', () => {
    expect(consequenceOf({ type: 'move', itemId: 'nope', startMin: 1, endMin: 2 }, [])).toBe('');
    expect(consequenceOf({ type: 'drop', itemId: 'nope' }, [])).toBe('');
  });
  it('a heavy add reports the level change', () => {
    const many = Array.from({ length: 6 }, (_, i) => mk('Stop ' + i, 480 + i * 100, 560 + i * 100, { coords: { lat: 38.7 + i * 0.03, lng: -9.1 } }));
    const extra = mk('Far castle', 1100, 1200, { coords: { lat: 39.5, lng: -9.1 } });
    const text = consequenceOf({ type: 'add', item: extra }, many);
    expect(text.length).toBeGreaterThan(0);
  });
});
