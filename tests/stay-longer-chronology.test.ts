// Stay longer chronology (2026-11-30, set I frame 20 audit): a panel
// model claimed the applied stay longer review moved the tram to the
// monastery later, to the very minute the monastery visit begins.
// Reproduction on the real sample data proved the claim: the stay
// longer preview borrowed the whole day running late reflow, which
// shifts every anchor that has not ended by now, including anchors
// earlier than the stayed item. Extending one stop's end cannot move
// an earlier leg. The fix is options.shiftFromMin on reflowDay: the
// stay longer caller passes the stayed item's start, earlier anchors
// hold their times and count as fixed, and whole day callers keep the
// whole day shift. All data fictional.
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

describe('frame 20: stay longer at the monastery, the tram before it', () => {
  function frame20() {
    const fixture = buildSampleLisbonPorto();
    const day2 = fixture.days.find((d) => d.date === '2027-05-15') as Day;
    const dayItems = fixture.items.filter((i) => i.dayId === day2.id);
    const selections = new Map(fixture.branches.map((b) => [b.id, b.selectedOptionId] as const));
    const visible = visibleUnderBranch(dayItems, selections);
    const monastery = visible.find((i) => i.id === 'item-lisporto-jeronimos') as Item;
    const tram = visible.find((i) => i.title === 'Tram or train to Belém') as Item;
    // The exact call the Today view makes since this fix: the
    // extension as the delay, the capture clock (Sat May 15 2027,
    // 9:20 AM) as now, branch selections, and the stayed item's
    // start as the point the delay begins.
    const result = reflowDay(day2, visible, 30, 560, {
      ...opts,
      branchSelections: selections,
      shiftFromMin: monastery.startMin ?? undefined,
    });
    // The exact applied list buildStayPreview builds from it.
    const newEnd = (monastery.endMin as number) + 30;
    const applied = result.items.map((ri) =>
      ri.id === monastery.id ? { ...ri, startMin: monastery.startMin, endMin: newEnd } : ri,
    );
    const review = buildStayChangeReview({
      item: monastery,
      extMin: 30,
      newEndMin: newEnd,
      result,
      items: visible,
    });
    return { result, review, visible, applied, monastery, tram };
  }

  it('the sample day really does put the tram before the monastery', () => {
    const { visible, tram, monastery } = frame20();
    expect(tram.startMin).toBe(630);
    expect(tram.endMin).toBeNull();
    expect(monastery.startMin).toBe(660);
    expect(monastery.endMin).toBe(750);
    expect(tram.sortOrder).toBeLessThan(monastery.sortOrder);
    expect(visible.indexOf(tram)).toBeLessThan(visible.indexOf(monastery));
  });

  it('the applied stay leaves the tram at 10:30 AM and extends only the monastery end', () => {
    const { applied, tram, monastery } = frame20();
    expect(byId(applied, tram.id).startMin).toBe(630);
    expect(byId(applied, monastery.id).startMin).toBe(660);
    expect(byId(applied, monastery.id).endMin).toBe(780);
  });

  it('the review names no moves and drops nothing', () => {
    const { result, review } = frame20();
    expect(result.shifts.map((s) => s.title)).toEqual(['Jerónimos Monastery']);
    expect(result.drops).toEqual([]);
    expect(review.moves).toEqual([]);
    expect(review.summaryLine).toContain('now ends 1:00 PM instead of 12:30 PM');
    expect(review.summaryLine).toContain('Nothing else moves and nothing leaves the plan.');
  });

  it('the recap names the stayed stop by its exact stored title', () => {
    const { review, monastery } = frame20();
    // The stored title is the plural form. A panel reading of
    // frame 20 reported a possessive variant in the recap; that
    // string exists nowhere in the code or the data (verified by
    // search, 2026-11-30), and the recap head is built from the
    // item's own title. This pins the recap to the stored title,
    // verbatim, so no surface can drift from it.
    expect(monastery.title).toBe('Jerónimos Monastery');
    expect(review.summaryLine).toContain('Stay longer at ' + monastery.title + ':');
    expect(review.summaryLine).not.toContain("Jerónimo's Monastery");
    expect(review.summaryLine).not.toContain('Jerónimo’s Monastery');
  });

  it('without shiftFromMin the whole day shift still moves the tram (running late semantics intact)', () => {
    const fixture = buildSampleLisbonPorto();
    const day2 = fixture.days.find((d) => d.date === '2027-05-15') as Day;
    const dayItems = fixture.items.filter((i) => i.dayId === day2.id);
    const selections = new Map(fixture.branches.map((b) => [b.id, b.selectedOptionId] as const));
    const visible = visibleUnderBranch(dayItems, selections);
    const tram = visible.find((i) => i.title === 'Tram or train to Belém') as Item;
    const result = reflowDay(day2, visible, 30, 560, { ...opts, branchSelections: selections });
    expect(byId(result.items, tram.id).startMin).toBe(660);
  });
});

describe('shiftFromMin at the engine level', () => {
  it('an anchor before the threshold holds, one after it shifts', () => {
    const items = [
      item({ id: 'tram', kind: 'anchor', title: 'Tram to the museum', startMin: 630, sortOrder: 1 }),
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 660, endMin: 750, sortOrder: 2 }),
      item({ id: 'lunch', kind: 'anchor', title: 'Lunch stop', startMin: 780, endMin: 840, sortOrder: 3 }),
    ];
    const r = reflowDay(day, items, 30, 560, { ...opts, shiftFromMin: 660 });
    expect(byId(r.items, 'tram').startMin).toBe(630);
    expect(byId(r.items, 'museum').startMin).toBe(690);
    expect(byId(r.items, 'lunch').startMin).toBe(810);
    expect(r.shifts.map((s) => s.itemId)).toEqual(['museum', 'lunch']);
  });

  it('a later anchor that would shift into a held anchor is squeezed, not moved silently', () => {
    const items = [
      item({ id: 'long', kind: 'anchor', title: 'Long gardens visit', startMin: 690, endMin: 800, sortOrder: 1 }),
      item({ id: 'kiosk', kind: 'anchor', title: 'Kiosk stop', startMin: 710, endMin: 720, sortOrder: 2 }),
    ];
    // The delay begins at 700: the gardens visit (690) holds, and the
    // kiosk stop sits inside its span, so shifting it later would
    // bury it deeper without a word. It is reported squeezed instead.
    const r = reflowDay(day, items, 30, 560, { ...opts, shiftFromMin: 700 });
    expect(byId(r.items, 'kiosk').startMin).toBe(710);
    expect(r.squeezes.map((s) => s.itemId)).toEqual(['kiosk']);
    expect(r.squeezes[0].collision.itemId).toBe('long');
  });
});
