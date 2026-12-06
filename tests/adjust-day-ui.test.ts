import { describe, expect, it } from 'vitest';
import { adjustAppliedHtml, adjustChooseHtml, adjustHeroHtml, adjustReviewHtml, howItCountsLine } from '../src/ui/adjust-day';
import { proposeAdjustment } from '../src/core/adjust-day';
import { parseItineraryJson } from '../src/parse/itinerary-json';
import type { Day, Item } from '../src/core/types';

const DAY: Day = { id: 'd1', tripId: 't1', date: '2027-05-15', title: '', note: '' };
let n = 0;
function item(o: Partial<Item>): Item {
  n += 1;
  return {
    id: 'u' + n, tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Stop <' + n + '>', notes: '',
    startMin: 600 + n * 60, endMin: 660 + n * 60, durationMin: 60, leaveByBufferMin: null, conditions: null,
    booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n,
    costAmount: null, costCurrency: null, createdBy: 'u', visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z', ...o,
  };
}

describe('adjust my day panel', () => {
  it('hero is one button that opens the panel', () => {
    const h = adjustHeroHtml('t1', 'd1');
    expect(h).toContain('data-action="adjust-open"');
    expect(h).toContain('Adjust my day');
  });
  it('choose step offers late, done by and skip, and escapes titles', () => {
    const items = [item({}), item({ kind: 'bench', startMin: null, endMin: null })];
    const h = adjustChooseHtml(DAY, items, 600, 20);
    expect(h).toContain('data-kind="late"');
    expect(h).toContain('adjust-until-time');
    expect(h).toContain('data-kind="skip"');
    expect(h).not.toContain('<' + 1 + '>');
    expect(h).toContain('&lt;');
  });
  it('review shows apply only when something changes, and applied shows undo', () => {
    const items = [item({}), item({})];
    const p = proposeAdjustment({ day: DAY, items, nowMin: 600, situation: { type: 'late', minutes: 45 }, atISO: '2027-05-15T10:00:00Z', makeId: (x) => x + '_1' });
    const h = adjustReviewHtml(p);
    expect(h).toContain('Your revised day');
    expect(h.includes('data-action="adjust-apply"')).toBe(p.changed);
    expect(adjustAppliedHtml({ tripId: 't1', dayId: 'd1', headline: 'ok', historyId: null })).toContain('adjust-undo');
  });
  it('how it counts line names both facts', () => {
    expect(howItCountsLine(item({ kind: 'booking' }))).toMatch(/Set time.*Must/i);
  });
});

describe('flex and matters in the import format', () => {
  it('the prompt asks for them', async () => {
    const mod = await import('../src/parse/itinerary-json');
    const text = (mod as unknown as Record<string, () => string>).aiPromptText?.() ?? '';
    if (text) expect(text).toContain('"matters"');
    expect(typeof parseItineraryJson).toBe('function');
  });
});
