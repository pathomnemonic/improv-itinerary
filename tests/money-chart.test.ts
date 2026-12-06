import { describe, expect, it } from 'vitest';
import { moneyGroups, moneyChartHtml } from '../src/ui/money-chart';
import type { Item } from '../src/core/types';

const item = (id: string, subtype: string | null): Item =>
  ({ id, booking: subtype ? { subtype } : null }) as unknown as Item;

describe('money chart', () => {
  const spend = {
    currency: 'EUR',
    items: [
      { itemId: 'a', title: 'Hotel', date: '2027-05-14', amount: 300, booking: true },
      { itemId: 'b', title: 'Flight', date: null, amount: 100, booking: true },
      { itemId: 'c', title: 'Tour', date: null, amount: 100, booking: false },
    ],
  };
  const items = [item('a', 'hotel'), item('b', 'flight'), item('c', null)];
  it('groups by kind, biggest first, shares add to one', () => {
    const g = moneyGroups(spend, items);
    expect(g.map((x) => x.label)).toEqual(['Stays', 'Flights', 'Things to do']);
    expect(g.reduce((n, x) => n + x.share, 0)).toBeCloseTo(1);
    expect(g[0].lines[0].title).toBe('Hotel');
  });
  it('renders nothing without costs and escapes titles', () => {
    expect(moneyChartHtml([], [])).toBe('');
    const html = moneyChartHtml([{ currency: 'EUR', items: [{ itemId: 'x', title: '<b>', date: null, amount: 5, booking: false }] }], []);
    expect(html).toContain('&lt;b&gt;');
  });
});
