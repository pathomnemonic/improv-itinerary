import { describe, it, expect } from 'vitest';
import { buildDayRecap, moneyTotalsLabel, recapLine, type DayRecap } from '../src/core/recap';
import type { Check, Day, DayRecapRecord, Item, ItemEvent } from '../src/core/types';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-06-10', title: 'Lisbon', note: '' };

function item(o: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: o.id,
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
    createdBy: 'u1',
    visibility: 'shared',
    createdAtISO: '2025-06-01T00:00:00Z',
    ...o,
  };
}

function event(id: string, itemId: string, type: ItemEvent['type'], o: Partial<ItemEvent> = {}): ItemEvent {
  return { id, tripId: 'trip_1', itemId, type, atISO: '2025-06-10T12:00:00Z', detail: '', ...o };
}

function check(o: Partial<Check> & { id: string }): Check {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    itemId: null,
    title: o.id,
    deadline: '2025-06-10',
    done: false,
    createdBy: 'u1',
    createdAtISO: '2025-06-01T00:00:00Z',
    ...o,
  };
}

function recap(o: Partial<DayRecap> = {}): DayRecap {
  return {
    dayId: 'day_1',
    date: '2025-06-10',
    itemsDone: 0,
    itemsDropped: 0,
    itemsTotal: 0,
    swaps: 0,
    checksCompleted: 0,
    checksTotal: 0,
    benchPromotions: 0,
    photoPrompt: { needed: false },
    journalLine: null,
    recapPhotoId: null,
    ...o,
  };
}

function record(o: Partial<DayRecapRecord> = {}): DayRecapRecord {
  return {
    id: 'recap_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    journalLine: '',
    photoId: null,
    createdBy: 'u1',
    createdAtISO: '2025-06-10T21:00:00Z',
    updatedAtISO: '2025-06-10T21:00:00Z',
    ...o,
  };
}

describe('buildDayRecap: done and dropped items', () => {
  it('counts done and dropped items on the day only', () => {
    const items = [
      item({ id: 'i1', status: 'done' }),
      item({ id: 'i2', status: 'done', kind: 'booking' }),
      item({ id: 'i3', status: 'dropped' }),
      item({ id: 'i4', status: 'planned', kind: 'bench' }),
      item({ id: 'i5', status: 'done', dayId: 'day_2' }),
      item({ id: 'i6', status: 'done', tripId: 'trip_2' }),
    ];
    const r = buildDayRecap({ day, items, events: [], checks: [] });
    expect(r.itemsDone).toBe(2);
    expect(r.itemsDropped).toBe(1);
    expect(r.photoPrompt).toEqual({ needed: true });
    expect(r.dayId).toBe('day_1');
    expect(r.date).toBe('2025-06-10');
  });

  it('does not prompt for a photo when nothing is done', () => {
    const items = [item({ id: 'i1', status: 'dropped' }), item({ id: 'i2' })];
    const r = buildDayRecap({ day, items, events: [], checks: [] });
    expect(r.itemsDone).toBe(0);
    expect(r.photoPrompt.needed).toBe(false);
  });
});

describe('buildDayRecap: swaps and bench promotions from events', () => {
  const items = [
    item({ id: 'b1', branchId: 'br_1', branchOptionId: 'opt_a' }),
    item({ id: 'plain', kind: 'anchor' }),
    item({ id: 'b2', branchId: 'br_9', branchOptionId: 'opt_x', dayId: 'day_2' }),
    item({ id: 'bench1', kind: 'bench' }),
  ];

  it('counts moved events on branch members as swaps', () => {
    const events = [
      event('e1', 'b1', 'moved'),
      event('e2', 'plain', 'moved'),
      event('e3', 'b2', 'moved'),
      event('e4', 'b1', 'moved', { tripId: 'trip_2' }),
      event('e5', 'b1', 'created'),
      event('e1', 'b1', 'moved'),
    ];
    const r = buildDayRecap({ day, items, events, checks: [] });
    expect(r.swaps).toBe(1);
  });

  it('counts promoted events on the day as bench promotions', () => {
    const events = [
      event('p1', 'bench1', 'promoted'),
      event('p2', 'b2', 'promoted'),
      event('p3', 'bench1', 'demoted'),
    ];
    const r = buildDayRecap({ day, items, events, checks: [] });
    expect(r.benchPromotions).toBe(1);
    expect(r.swaps).toBe(0);
  });

  it('ignores events for unknown items', () => {
    const r = buildDayRecap({ day, items, events: [event('x', 'ghost', 'moved')], checks: [] });
    expect(r.swaps).toBe(0);
  });
});

describe('buildDayRecap: checks filtered to the day', () => {
  it('counts direct and item-linked checks, excluding other days and trips', () => {
    const items = [item({ id: 'i1' }), item({ id: 'i2', dayId: 'day_2' })];
    const checks = [
      check({ id: 'c1', done: true }),
      check({ id: 'c2', done: false }),
      check({ id: 'c3', dayId: null, itemId: 'i1', done: true }),
      check({ id: 'c4', dayId: 'day_2', itemId: 'i1', done: true }),
      check({ id: 'c5', dayId: null, itemId: 'i2', done: true }),
      check({ id: 'c6', dayId: null, itemId: null }),
      check({ id: 'c7', tripId: 'trip_2', done: true }),
    ];
    const r = buildDayRecap({ day, items, events: [], checks });
    expect(r.checksTotal).toBe(3);
    expect(r.checksCompleted).toBe(2);
  });
});

describe('buildDayRecap: empty day', () => {
  it('reports zeros and no photo prompt', () => {
    const r = buildDayRecap({ day, items: [], events: [], checks: [] });
    expect(r).toEqual(recap());
    expect(recapLine(r)).toBe('Nothing logged for this day.');
  });
});

describe('buildDayRecap: journal line and photo pick from the recap record', () => {
  const items = [item({ id: 'i1', status: 'done' })];
  const photos = [
    { id: 'photo_a', dayId: 'day_1' },
    { id: 'photo_b', dayId: 'day_2' },
  ];

  it('exposes the journal line, trimmed, from the record', () => {
    const r = buildDayRecap({
      day,
      items,
      events: [],
      checks: [],
      record: record({ journalLine: '  Ate our way through the old town.  ' }),
      photos,
    });
    expect(r.journalLine).toBe('Ate our way through the old town.');
  });

  it('treats a blank journal line as no journal line', () => {
    const r = buildDayRecap({
      day,
      items,
      events: [],
      checks: [],
      record: record({ journalLine: '   ' }),
      photos,
    });
    expect(r.journalLine).toBeNull();
  });

  it('attaches the picked photo when it is one of the day\u2019s photos', () => {
    const r = buildDayRecap({
      day,
      items,
      events: [],
      checks: [],
      record: record({ photoId: 'photo_a' }),
      photos,
    });
    expect(r.recapPhotoId).toBe('photo_a');
    // A picked photo ends the prompt: the day no longer needs asking.
    expect(r.photoPrompt.needed).toBe(false);
  });

  it('rejects a pick that names another day\u2019s photo or no known photo', () => {
    const otherDay = buildDayRecap({
      day,
      items,
      events: [],
      checks: [],
      record: record({ photoId: 'photo_b' }),
      photos,
    });
    expect(otherDay.recapPhotoId).toBeNull();
    expect(otherDay.photoPrompt.needed).toBe(true);
    const unknown = buildDayRecap({
      day,
      items,
      events: [],
      checks: [],
      record: record({ photoId: 'photo_ghost' }),
      photos,
    });
    expect(unknown.recapPhotoId).toBeNull();
  });

  it('ignores a record for another day or trip', () => {
    const r = buildDayRecap({
      day,
      items,
      events: [],
      checks: [],
      record: record({ dayId: 'day_2', journalLine: 'Not this day.', photoId: 'photo_a' }),
      photos,
    });
    expect(r.journalLine).toBeNull();
    expect(r.recapPhotoId).toBeNull();
  });

  it('without a record, behaves exactly as before: no journal, no pick, prompt as today', () => {
    const r = buildDayRecap({ day, items, events: [], checks: [] });
    expect(r.journalLine).toBeNull();
    expect(r.recapPhotoId).toBeNull();
    expect(r.photoPrompt).toEqual({ needed: true });
  });
});

describe('recapLine', () => {
  it('matches the caption seed example', () => {
    const line = recapLine(
      recap({ itemsDone: 4, swaps: 1, checksTotal: 2, checksCompleted: 2, photoPrompt: { needed: true } }),
    );
    expect(line).toBe('4 things done, 1 swap, all checks complete.');
  });

  it('includes every non-zero part with correct plurals', () => {
    const line = recapLine(
      recap({
        itemsDone: 1,
        itemsDropped: 2,
        itemsTotal: 5,
        swaps: 2,
        benchPromotions: 1,
        checksTotal: 3,
        checksCompleted: 1,
        photoPrompt: { needed: true },
      }),
    );
    expect(line).toBe('1 thing done, 2 dropped, 2 swaps, 1 pulled from the bench, 1 of 3 checks complete.');
  });

  it('capitalizes when nothing was done', () => {
    expect(recapLine(recap({ itemsDropped: 1, itemsTotal: 2 }))).toBe('No things done, 1 dropped.');
  });

  it('omits the checks clause when the day has no checks', () => {
    expect(recapLine(recap({ itemsDone: 3, photoPrompt: { needed: true } }))).toBe('3 things done.');
  });

  it('builds a line straight from buildDayRecap output', () => {
    const items = [
      item({ id: 'i1', status: 'done' }),
      item({ id: 'i2', status: 'done', branchId: 'br_1', branchOptionId: 'opt_b' }),
    ];
    const events = [event('e1', 'i2', 'moved')];
    const checks = [check({ id: 'c1', done: true })];
    const r = buildDayRecap({ day, items, events, checks });
    expect(recapLine(r)).toBe('2 things done, 1 swap, all checks complete.');
  });

  it('says the plan rewrote itself when everything was dropped (panel 24)', () => {
    const items = [item({ id: 'i1', status: 'dropped' }), item({ id: 'i2', status: 'dropped' })];
    const r = buildDayRecap({ day, items, events: [], checks: [] });
    expect(r.itemsTotal).toBe(2);
    expect(recapLine(r)).toBe('Everything on this day was dropped; the plan rewrote itself.');
  });
});

describe('moneyTotalsLabel', () => {
  it('renders every total with exactly two decimals, trailing zeros kept', () => {
    expect(
      moneyTotalsLabel([
        { currency: 'EUR', amount: 10.1, itemCount: 1 },
        { currency: 'USD', amount: 30, itemCount: 2 },
      ]),
    ).toBe('10.10 EUR · 30.00 USD');
  });
});
