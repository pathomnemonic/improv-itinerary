import { describe, expect, it } from 'vitest';
import { adjustDayHandoff, tripCheckHandoff } from '../src/parse/ai-handoff';
import { adjustChooseHtml } from '../src/ui/adjust-day';
import type { Day, Item, Trip } from '../src/core/types';

const trip = { title: 'Lisbon', destinations: ['Lisbon'], startDate: '2027-06-12', endDate: '2027-06-14' } as Trip;
const day = { id: 'd1', tripId: 't', date: '2027-06-12', title: 'Arrival' } as Day;
const mk = (o: Partial<Item>): Item => ({ id: 'i', dayId: 'd1', tripId: 't', kind: 'anchor', title: 'x', startMin: null, endMin: null, status: 'planned', sortOrder: 0, notes: '', ...o }) as Item;

describe('AI handoffs', () => {
  const items = [
    mk({ id: 'a', title: 'Tram 28', startMin: 600, notes: 'See https://example.com/x ref TESTX1' }),
    mk({ id: 'b', kind: 'booking', title: 'Tour', startMin: 540, booking: { subtype: 'tour', reference: 'SECRET99', provider: 'P' } as never }),
  ];
  it('lists the day in time order and never carries booking references or links', () => {
    const t = adjustDayHandoff(trip, day, items, 700);
    expect(t.indexOf('Tour')).toBeLessThan(t.indexOf('Tram 28'));
    expect(t).not.toContain('SECRET99');
    expect(t).not.toContain('https://');
    expect(t).toContain('anything booked cannot move');
  });
  it('the trip check covers every day and asks for hedged advice', () => {
    const t = tripCheckHandoff(trip, [day], items);
    expect(t).toContain('2027-06-12');
    expect(t).toContain('"check this"');
    expect(t).not.toContain('SECRET99');
  });
  it('Adjust my day offers the handoff', () => {
    expect(adjustChooseHtml(day, items, 600, 0)).toContain('data-action="adjust-ask-ai"');
  });
});
