import { describe, expect, it } from 'vitest';
import { blockHeightPx, cueForGap, gapHtml, gapsBetween } from '../src/ui/plan-timeline';
import type { Item } from '../src/core/types';

const it_ = (id: string, startMin: number | null, endMin: number | null, durationMin: number | null = null, extra: Partial<Item> = {}): Item => ({
  id, tripId: 't', dayId: 'd', kind: 'anchor', title: id, notes: '', startMin, endMin, durationMin,
  leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null,
  status: 'planned', sortOrder: 0, costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '', ...extra,
});

describe('plan timeline', () => {
  it('block height follows duration within bounds', () => {
    expect(blockHeightPx(it_('a', 600, 620))).toBe(56);
    expect(blockHeightPx(it_('a', 600, 720))).toBe(84);
    expect(blockHeightPx(it_('a', 480, 1080))).toBe(168);
    expect(blockHeightPx(it_('a', null, null))).toBe(56);
  });
  it('finds gaps of 40 minutes or more before each stop', () => {
    const g = gapsBetween([it_('a', 540, 600), it_('b', 610, 660), it_('c', 780, 840)]);
    expect([...g.keys()]).toEqual(['c']);
    expect(g.get('c')).toEqual({ startMin: 660, endMin: 780 });
  });
  it('cues the best ranked idea that fits, honouring a suggested start', () => {
    const gap = { startMin: 660, endMin: 780 };
    const ideas = [
      { item: it_('long', null, null, 240, { kind: 'bench' }), rank: 1, startMin: null },
      { item: it_('early', null, null, 60, { kind: 'bench' }), rank: 2, startMin: 540 },
      { item: it_('ok', null, null, 90, { kind: 'bench' }), rank: 3, startMin: 690 },
    ];
    expect(cueForGap(gap, ideas)?.item.id).toBe('ok');
    const html = gapHtml(gap, cueForGap(gap, ideas), 'd1');
    expect(html).toContain('2 hours free');
    expect(html).toContain('data-action="gap-add"');
    expect(html).toContain('#3 idea: ok');
  });
});
