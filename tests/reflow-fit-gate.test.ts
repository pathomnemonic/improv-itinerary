// The reflow fit gate (2026-11-30): bench drops are need based on
// both the stay longer path and the running late path. A bench item
// drops only when the day as shifted no longer holds it, the cause
// is recorded on the drop, and two guards hold for every caller: a
// timed bench item that has already started or ended never drops,
// and a branch option that is not the chosen side is an alternative,
// not a plan item, and never drops. All data fictional.
import { describe, it, expect } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { reflowDay } from '../src/core/reflow';
import { visibleUnderBranch } from '../src/core/derive';
import { buildStayChangeReview } from '../src/core/change-review';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };
let counter = 0;
const opts = { atISO: '2027-05-10T08:00:00.000Z', makeId: (p: string) => p + '_' + ++counter };

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...over,
  };
}

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;

describe('frame 20: the Lisbon sample day, stay longer at the monastery', () => {
  function frame20(now: number) {
    const fixture = buildSampleLisbonPorto();
    const day2 = fixture.days.find((d) => d.date === '2027-05-15') as Day;
    const dayItems = fixture.items.filter((i) => i.dayId === day2.id);
    const selections = new Map(fixture.branches.map((b) => [b.id, b.selectedOptionId] as const));
    const visible = visibleUnderBranch(dayItems, selections);
    const monastery = visible.find((i) => i.id === 'item-lisporto-jeronimos') as Item;
    // The exact call the Today view makes after the preview clock
    // fix: the extension as the delay, the real clock as now, and
    // the day's branch selections passed through.
    const result = reflowDay(day2, visible, 30, now, { ...opts, branchSelections: selections });
    const review = buildStayChangeReview({
      item: monastery,
      extMin: 30,
      newEndMin: 780,
      result,
      items: visible,
    });
    return { result, review, visible };
  }

  it('drops nothing at the capture clock, with the flea market in progress', () => {
    // Sat May 15 2027, 9:20 AM: the flea market (9:00 to 10:00) is
    // the current stop. The old blanket rule dropped it and six
    // more; the gate drops none of the seven.
    const { result, review, visible } = frame20(560);
    expect(result.drops).toEqual([]);
    expect(review.removals).toEqual([]);
    expect(review.summaryLine).toContain('nothing leaves the plan');
    for (const b of visible.filter((i) => i.kind === 'bench')) {
      expect(byId(result.items, b.id).status).toBe('planned');
    }
  });

  it('drops nothing at the stayed item start either, with the flea market ended', () => {
    // At 11:00 AM the flea market has ended; the ended guard, not
    // luck, is what keeps it (and everything else) on the plan.
    const { result } = frame20(660);
    expect(result.drops).toEqual([]);
  });
});

describe('the started and ended guard', () => {
  it('an ended bench item and an in progress one survive a delay that drops a later idea', () => {
    const items = [
      item({ id: 'ended', kind: 'bench', title: 'Morning market', startMin: 540, endMin: 600, sortOrder: 1 }),
      item({ id: 'current', kind: 'bench', title: 'Riverside cafe', startMin: 630, endMin: 700, sortOrder: 2 }),
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 800, endMin: 860, sortOrder: 3 }),
      item({
        id: 'train',
        kind: 'booking',
        title: 'Train to Porto',
        startMin: 1200,
        endMin: 1260,
        sortOrder: 4,
        booking: { subtype: 'transport', provider: 'Sample Rail', reference: 'SAMPLE-2', address: '', cutoffs: [] },
      }),
      item({ id: 'hike', kind: 'bench', title: 'All day hike', durationMin: 500, sortOrder: 5 }),
    ];
    // Now is 11:00 AM: the market has ended, the cafe is under way.
    const r = reflowDay(day, items, 30, 660, opts);
    expect(byId(r.items, 'ended').status).toBe('planned');
    expect(byId(r.items, 'current').status).toBe('planned');
    // The hike is the only drop: no free stretch left holds 500.
    expect(r.drops.map((d) => d.itemId)).toEqual(['hike']);
  });

  it('the guards hold under the blanket mode too', () => {
    const items = [
      item({ id: 'ended', kind: 'bench', title: 'Morning market', startMin: 540, endMin: 600, sortOrder: 1 }),
      item({ id: 'later', kind: 'bench', title: 'Later idea', durationMin: 30, sortOrder: 2 }),
    ];
    const r = reflowDay(day, items, 30, 660, { ...opts, benchDrop: 'all' });
    expect(byId(r.items, 'ended').status).toBe('planned');
    expect(byId(r.items, 'later').status).toBe('dropped');
  });
});

describe('fork protection', () => {
  function forkFixture(chosenWindow: { startMin: number; endMin: number }) {
    return [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({
        id: 'dinner',
        kind: 'booking',
        title: 'Fado dinner',
        startMin: 1200,
        endMin: 1260,
        sortOrder: 2,
        booking: { subtype: 'other', provider: 'Sample Fado House', reference: 'SAMPLE-3', address: '', cutoffs: [] },
      }),
      item({
        id: 'walk',
        kind: 'bench',
        title: 'Riverside walk',
        startMin: chosenWindow.startMin,
        endMin: chosenWindow.endMin,
        branchId: 'fork',
        branchOptionId: 'river',
        sortOrder: 3,
      }),
      item({
        id: 'maat',
        kind: 'bench',
        title: 'MAAT museum',
        startMin: 810,
        endMin: 930,
        branchId: 'fork',
        branchOptionId: 'museum',
        sortOrder: 4,
      }),
    ];
  }

  it('the unchosen side is untouched and the chosen side survives when its window is clear', () => {
    const items = forkFixture({ startMin: 810, endMin: 930 });
    const selections = new Map<string, string | null>([['fork', 'river']]);
    const r = reflowDay(day, items, 30, 500, { ...opts, branchSelections: selections });
    expect(r.drops).toEqual([]);
    expect(byId(r.items, 'maat').status).toBe('planned');
    expect(byId(r.items, 'walk').status).toBe('planned');
  });

  it('the chosen side drops only when its window genuinely clashes, naming what it clashes with', () => {
    const items = forkFixture({ startMin: 1190, endMin: 1250 });
    const selections = new Map<string, string | null>([['fork', 'river']]);
    const r = reflowDay(day, items, 30, 500, { ...opts, branchSelections: selections });
    expect(r.drops.map((d) => d.itemId)).toEqual(['walk']);
    expect(r.drops[0].reason).toBe('Its time clashes with Fado dinner at 8:00 PM.');
    expect(byId(r.items, 'maat').status).toBe('planned');
  });

  it('with no selection made, both sides are alternatives and neither drops, even into a clash', () => {
    const items = forkFixture({ startMin: 1190, endMin: 1250 });
    const selections = new Map<string, string | null>([['fork', null]]);
    const r = reflowDay(day, items, 30, 500, { ...opts, branchSelections: selections });
    expect(r.drops).toEqual([]);
    expect(byId(r.items, 'walk').status).toBe('planned');
    expect(byId(r.items, 'maat').status).toBe('planned');
  });

  it('with no selections passed at all, branch items never drop, even under the blanket mode', () => {
    const items = [
      ...forkFixture({ startMin: 810, endMin: 930 }),
      item({ id: 'plain', kind: 'bench', title: 'Plain idea', durationMin: 30, sortOrder: 5 }),
    ];
    const r = reflowDay(day, items, 30, 500, { ...opts, benchDrop: 'all' });
    expect(byId(r.items, 'walk').status).toBe('planned');
    expect(byId(r.items, 'maat').status).toBe('planned');
    expect(byId(r.items, 'plain').status).toBe('dropped');
  });
});

describe('recorded reasons and the review summary', () => {
  function twoCauses(): Item[] {
    return [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({
        id: 'train',
        kind: 'booking',
        title: 'Train to Porto',
        startMin: 900,
        endMin: 960,
        sortOrder: 2,
        booking: { subtype: 'transport', provider: 'Sample Rail', reference: 'SAMPLE-4', address: '', cutoffs: [] },
      }),
      // Timed so its window runs into the shifted museum.
      item({ id: 'gallery', kind: 'bench', title: 'Gallery', startMin: 620, endMin: 680, sortOrder: 3 }),
      // Untimed and far longer than any stretch the day leaves.
      item({ id: 'hike', kind: 'bench', title: 'Long hike', durationMin: 400, sortOrder: 4 }),
    ];
  }

  it('two drops with different causes carry different reasons, each naming its cause', () => {
    const items = twoCauses();
    const r = reflowDay(day, items, 30, 500, opts);
    expect(r.drops.map((d) => d.itemId)).toEqual(['gallery', 'hike']);
    const gallery = r.drops.find((d) => d.itemId === 'gallery');
    const hike = r.drops.find((d) => d.itemId === 'hike');
    expect(gallery?.reason).toBe('Its time clashes with Museum at 10:30 AM.');
    expect(hike?.reason).toBe('No free stretch of the day is long enough for it any more.');
    expect(gallery?.reason).not.toBe(hike?.reason);
    // The review carries both reasons on their own entries, and the
    // summary no longer claims nothing moves beside the removals:
    // it says no other stop changes its time.
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result: r, items });
    expect(review.removals.map((x) => x.reason)).toEqual([gallery?.reason, hike?.reason]);
    expect(review.summaryLine).toContain('No other stop changes its time');
    expect(review.summaryLine).not.toContain('Nothing moves');
  });

  it('a reason shared by several removals is stated once, in the summary', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({
        id: 'train',
        kind: 'booking',
        title: 'Train to Porto',
        startMin: 900,
        endMin: 960,
        sortOrder: 2,
        booking: { subtype: 'transport', provider: 'Sample Rail', reference: 'SAMPLE-5', address: '', cutoffs: [] },
      }),
      item({ id: 'hike', kind: 'bench', title: 'Long hike', durationMin: 400, sortOrder: 3 }),
      item({ id: 'trek', kind: 'bench', title: 'Longer trek', durationMin: 500, sortOrder: 4 }),
    ];
    const r = reflowDay(day, items, 30, 500, opts);
    expect(r.drops.map((d) => d.itemId)).toEqual(['hike', 'trek']);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result: r, items });
    expect(review.removals).toHaveLength(2);
    expect(review.removals.every((x) => x.reason === undefined)).toBe(true);
    const reason = 'No free stretch of the day is long enough for it any more.';
    expect(review.summaryLine.split(reason).length - 1).toBe(1);
    expect(review.summaryLine).toContain('2 leave the plan: Long hike, Longer trek');
  });
});
