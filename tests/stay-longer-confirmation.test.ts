// Stay longer confirmation (iteration 10, leg A): one undo, and
// the recap names where the extension's time came from. When
// nothing moves and nothing leaves, the unscheduled span after the
// stayed item absorbs the extension, shrinking by exactly the
// extension while the next stop keeps its start; the strip shows
// the stayed item's end and that span, in the preview before the
// change commits as well as in the applied review. The strip
// states only what the day's own stop sequence arithmetic proves:
// an overlap, a squeeze in the strip's case, or no following stop
// proves nothing, and then nothing is claimed.
//
// Iteration 15 (scope items 1, 2a, 2c): the gap vocabulary is
// "unscheduled" everywhere; the ends row uses → not "to"; the
// summary clause that restated the strip's unscheduled time fact
// is removed (the strip bullet is the surviving site). All data
// fictional.
import { describe, expect, it, vi } from 'vitest';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { reflowDay } from '../src/core/reflow';
import { visibleUnderBranch } from '../src/core/derive';
import { buildStayChangeReview } from '../src/core/change-review';
import { renderChangeReview } from '../src/ui/change-review';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

function installFakeDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };
const opts = { atISO: '2027-05-10T08:00:00.000Z', makeId: (p: string) => p + '_x' };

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

function booking(over: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'transport', provider: 'Sample Rail', reference: 'SAMPLE-1', address: '', cutoffs: [], ...over };
}

// The real caller's construction: the extension as the delay,
// the stayed item's start as the point the delay begins.
function stayReview(items: Item[], ext: number) {
  const stayed = items[0];
  const result = reflowDay(day, items, ext, 560, {
    ...opts,
    shiftFromMin: stayed.startMin ?? undefined,
  });
  const newEndMin = (stayed.endMin as number) + ext;
  return buildStayChangeReview({ item: stayed, extMin: ext, newEndMin, result, items });
}

// A museum with a fixed train ninety minutes after it ends:
// nothing moves, nothing leaves, and the unscheduled span behind the
// museum is what gives the extension its time.
function absorbedFixture(): Item[] {
  return [
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    item({
      id: 'train',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 750,
      endMin: 840,
      sortOrder: 2,
      booking: booking(),
    }),
  ];
}

describe('the gap clause at core level', () => {
  // Iteration 15, scope item 2c: the summary clause that restated
  // the strip's unscheduled time fact is removed. The strip bullet
  // is the surviving site for that fact. The summary keeps every
  // other fact it carried.
  it('the summary no longer restates the unscheduled time fact the strip carries', () => {
    const review = stayReview(absorbedFixture(), 30);
    expect(review.moves).toEqual([]);
    expect(review.removals).toEqual([]);
    expect(review.summaryLine).toContain('Nothing else moves and nothing leaves the plan.');
    // The old absorbed clause is gone from the summary.
    expect(review.summaryLine).not.toContain('gives the');
    expect(review.summaryLine).not.toContain('unscheduled →');
    expect(review.summaryLine).not.toContain('open →');
  });

  it('builds the before and after strip for the simple case with the unscheduled vocabulary', () => {
    const review = stayReview(absorbedFixture(), 30);
    expect(review.beforeAfter).toEqual([
      { label: 'Museum ends', before: '11:00 AM', after: '11:30 AM' },
      { label: 'Unscheduled time after it', before: '1 hour 30 minutes', after: '1 hour', isDuration: true },
    ]);
  });

  it('says plainly when the span is used up entirely', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({
        id: 'train',
        kind: 'booking',
        title: 'Train to Porto',
        startMin: 690,
        endMin: 780,
        sortOrder: 2,
        booking: booking(),
      }),
    ];
    const review = stayReview(items, 30);
    expect(review.moves).toEqual([]);
    expect(review.removals).toEqual([]);
    expect(review.staysPut).toEqual([]);
    // The summary no longer carries the absorbed clause.
    expect(review.summaryLine).not.toContain('gives the');
    expect(review.beforeAfter).toEqual([
      { label: 'Museum ends', before: '11:00 AM', after: '11:30 AM' },
      { label: 'Unscheduled time after it', before: '30 minutes', after: '0 minutes', isDuration: true },
    ]);
  });

  it('claims nothing when later stops move: the moves clause already speaks', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'market', kind: 'anchor', title: 'Harbor Market', startMin: 690, endMin: 750, sortOrder: 2 }),
      item({ id: 'garden', kind: 'anchor', title: 'Hill Garden', startMin: 780, endMin: 840, sortOrder: 3 }),
    ];
    const result = reflowDay(day, items, 30, 560, opts);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
    expect(review.moves.length).toBeGreaterThan(0);
    expect(review.summaryLine).not.toContain('gives the');
    expect(review.beforeAfter).toBeUndefined();
  });

  it('claims nothing when no stop follows: trailing unscheduled time is unbounded', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    ];
    const review = stayReview(items, 30);
    expect(review.summaryLine).toContain('Nothing else moves and nothing leaves the plan.');
    expect(review.summaryLine).not.toContain('gives the');
    expect(review.beforeAfter).toBeUndefined();
  });

  it('withholds the strip beside a squeeze', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'tour', kind: 'anchor', title: 'Old Town Tour', startMin: 800, endMin: 860, sortOrder: 2 }),
      item({
        id: 'ferry',
        kind: 'booking',
        title: 'Ferry to Almada',
        startMin: 845,
        endMin: 905,
        sortOrder: 3,
        booking: booking({ subtype: 'transport' }),
      }),
    ];
    const result = reflowDay(day, items, 60, 560, { ...opts, shiftFromMin: 600 });
    expect(result.squeezes).toHaveLength(1);
    const review = buildStayChangeReview({ item: items[0], extMin: 60, newEndMin: 720, result, items });
    expect(review.moves).toEqual([]);
    expect(review.removals).toEqual([]);
    expect(review.staysPut).toHaveLength(1);
    // The summary no longer carries the absorbed clause.
    expect(review.summaryLine).not.toContain('gives the');
    expect(review.beforeAfter).toBeUndefined();
  });
});

describe('the set K scenario on the sample day', () => {
  function frame20Review() {
    const fixture = buildSampleLisbonPorto();
    const day2 = fixture.days.find((d) => d.date === '2027-05-15') as Day;
    const dayItems = fixture.items.filter((i) => i.dayId === day2.id);
    const selections = new Map(fixture.branches.map((b) => [b.id, b.selectedOptionId] as const));
    const visible = visibleUnderBranch(dayItems, selections);
    const monastery = visible.find((i) => i.id === 'item-lisporto-jeronimos') as Item;
    const result = reflowDay(day2, visible, 30, 560, {
      ...opts,
      branchSelections: selections,
      shiftFromMin: monastery.startMin ?? undefined,
    });
    const newEndMin = (monastery.endMin as number) + 30;
    return buildStayChangeReview({
      item: monastery,
      extMin: 30,
      newEndMin,
      result,
      items: visible,
    });
  }

  it('the unscheduled hour after the monastery is now thirty minutes, and the recap says so', () => {
    const review = frame20Review();
    expect(review.moves).toEqual([]);
    expect(review.removals).toEqual([]);
    expect(review.summaryLine).toContain(
      'Stay longer at Jerónimos Monastery: +30 minutes, now ends 1:00 PM instead of 12:30 PM.',
    );
    expect(review.summaryLine).toContain('Nothing else moves and nothing leaves the plan.');
    // Iteration 15: the summary no longer restates the strip's fact.
    expect(review.summaryLine).not.toContain('gives the');
    expect(review.beforeAfter).toEqual([
      { label: 'Jerónimos Monastery ends', before: '12:30 PM', after: '1:00 PM' },
      { label: 'Unscheduled time after it', before: '1 hour', after: '30 minutes', isDuration: true },
    ]);
  });
});

describe('the strip and the single undo at renderer level', () => {
  it('renders the strip under the summary in the preview, rows in the review type', () => {
    installFakeDom();
    const review = stayReview(absorbedFixture(), 30);
    const el = renderChangeReview(review, {
      onApply: () => {},
      onCancel: () => {},
    }) as unknown as FakeElement;
    const strip = findAll(el, 'div').find((d) => d.className.includes('change-review__before-after'));
    expect(strip).toBeDefined();
    const rows = findAll(strip as unknown as FakeElement, 'li').map((li) => li.textContent);
    // Iteration 15: all before/after rows use →; the label is
    // "Unscheduled time after it".
    expect(rows).toEqual([
      'Museum ends: 11:00 AM → 11:30 AM.',
      'Unscheduled time after it: 1 hour 30 minutes → 1 hour.',
    ]);
    // Under the summary: the strip follows the summary paragraph
    // among the box's children, ahead of the actions row.
    const classes = (el.children as FakeElement[]).map((c) => c.className);
    const summaryAt = classes.indexOf('change-review__summary');
    const stripAt = classes.findIndex((c) => c.includes('change-review__before-after'));
    const actionsAt = classes.findIndex((c) => c.includes('change-review__actions'));
    expect(summaryAt).toBeGreaterThanOrEqual(0);
    expect(stripAt).toBeGreaterThan(summaryAt);
    expect(actionsAt).toBeGreaterThan(stripAt);
  });

  it('renders the strip in the applied review too, beside exactly one undo', () => {
    installFakeDom();
    const onUndo = vi.fn();
    const review = stayReview(absorbedFixture(), 30);
    const el = renderChangeReview(review, {
      applied: true,
      onUndo,
      undoLabel: 'Undo stay longer',
    }) as unknown as FakeElement;
    const strip = findAll(el, 'div').find((d) => d.className.includes('change-review__before-after'));
    expect(strip).toBeDefined();
    expect(findAll(strip as unknown as FakeElement, 'li')).toHaveLength(2);
    const buttons = findAll(el, 'button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe('Undo stay longer');
    expect(
      findAll(el, 'button').filter((b) => b.className.includes('change-review__undo-inline')),
    ).toHaveLength(0);
    buttons[0].dispatch('click', {});
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('renders no strip when the core withheld it', () => {
    installFakeDom();
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    ];
    const review = stayReview(items, 30);
    const el = renderChangeReview(review) as unknown as FakeElement;
    expect(
      findAll(el, 'div').filter((d) => d.className.includes('change-review__before-after')),
    ).toHaveLength(0);
  });
});
