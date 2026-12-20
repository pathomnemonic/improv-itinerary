import { describe, expect, it } from 'vitest';
import { tripHealthHtml } from '../src/ui/trip-health-card';

describe('trip health card', () => {
  it('says nothing stands out when clean', () => {
    expect(tripHealthHtml([], 't1')).toContain('Nothing stands out');
  });
  it('lists findings with a link to the day, escaped', () => {
    const html = tripHealthHtml([{ kind: 'tight-transfer', severity: 'warn', itemIds: [], text: 'A <b> & B', dayId: 'd1', date: '2027-04-01' }], 't1');
    expect(html).toContain('A &lt;b&gt; &amp; B');
    expect(html).toContain('data-health-day="d1"');
    expect(html).toContain('trip-health__item--warn');
  });
});
