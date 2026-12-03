import { describe, it, expect } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { cutOrderEntries, effectiveCutOrder, moveInCutOrder } from '../src/core/cut-order';
import { reflowDay } from '../src/core/reflow';
import { planDisruption } from '../src/core/disruption';

let counter = 0;
const opts = { atISO: '2027-03-13T08:00:00.000Z', makeId: (p: string) => p + '_' + ++counter };

function day(over: Partial<Day> = {}): Day {
  return { id: 'day_1', tripId: 'trip_1', date: '2027-03-13', title: 'Lisbon', note: '', ...over };
}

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
    createdAtISO: '2027-03-01T00:00:00.000Z',
    ...over,
  };
}

function benchSet(): Item[] {
  return [
    item({ id: 'cafe', kind: 'bench', title: 'Cafe', sortOrder: 1 }),
    item({ id: 'park', kind: 'bench', title: 'Park walk', sortOrder: 2 }),
    item({ id: 'market', kind: 'bench', title: 'Market', sortOrder: 3 }),
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 540, endMin: 600, sortOrder: 4 }),
  ];
}

describe('effectiveCutOrder', () => {
  it('falls back to plain bench order when no cut order is set', () => {
    const ordered = effectiveCutOrder(day(), benchSet());
    expect(ordered.map((i) => i.id)).toEqual(['cafe', 'park', 'market']);
  });

  it('puts the explicit ranking first and the unranked tail in bench order', () => {
    const ordered = effectiveCutOrder(day({ cutOrder: ['market', 'cafe'] }), benchSet());
    expect(ordered.map((i) => i.id)).toEqual(['market', 'cafe', 'park']);
  });

  it('ignores stale, duplicate, and non droppable ids in the stored order', () => {
    const ordered = effectiveCutOrder(
      day({ cutOrder: ['gone', 'museum', 'park', 'park'] }),
      benchSet(),
    );
    expect(ordered.map((i) => i.id)).toEqual(['park', 'cafe', 'market']);
  });

  it('excludes dropped bench and other days items', () => {
    const items = [
      ...benchSet(),
      item({ id: 'old', kind: 'bench', title: 'Old idea', status: 'dropped', sortOrder: 0 }),
      item({ id: 'elsewhere', kind: 'bench', title: 'Elsewhere', dayId: 'day_2', sortOrder: 0 }),
    ];
    expect(effectiveCutOrder(day(), items).map((i) => i.id)).toEqual(['cafe', 'park', 'market']);
  });
});

describe('cutOrderEntries', () => {
  it('marks which entries the traveler ranked explicitly', () => {
    const entries = cutOrderEntries(day({ cutOrder: ['park'] }), benchSet());
    expect(entries).toEqual([
      { itemId: 'park', title: 'Park walk', explicit: true },
      { itemId: 'cafe', title: 'Cafe', explicit: false },
      { itemId: 'market', title: 'Market', explicit: false },
    ]);
  });
});

describe('moveInCutOrder', () => {
  it('materializes the full order on the first move and swaps neighbours', () => {
    const moved = moveInCutOrder(day(), benchSet(), 'park', -1);
    expect(moved.cutOrder).toEqual(['park', 'cafe', 'market']);
    const movedBack = moveInCutOrder(moved, benchSet(), 'park', 1);
    expect(movedBack.cutOrder).toEqual(['cafe', 'park', 'market']);
  });

  it('returns the day unchanged at the edges and for unknown items', () => {
    const d = day();
    expect(moveInCutOrder(d, benchSet(), 'cafe', -1)).toBe(d);
    expect(moveInCutOrder(d, benchSet(), 'market', 1)).toBe(d);
    expect(moveInCutOrder(d, benchSet(), 'museum', -1)).toBe(d);
  });
});

describe('reflow drop priority', () => {
  function fixture(): Item[] {
    return [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 540, endMin: 600, sortOrder: 1 }),
      item({ id: 'cafe', kind: 'bench', title: 'Cafe', sortOrder: 2 }),
      item({ id: 'park', kind: 'bench', title: 'Park walk', sortOrder: 3 }),
      item({ id: 'market', kind: 'bench', title: 'Market', sortOrder: 4 }),
    ];
  }

  it('drops in bench order when no cut order is set', () => {
    const r = reflowDay(day(), fixture(), 30, 500, opts);
    expect(r.drops.map((d) => d.itemId)).toEqual(['cafe', 'park', 'market']);
  });

  it('drops in cut order when one is set, in drops and in the event log', () => {
    const r = reflowDay(day({ cutOrder: ['market', 'cafe'] }), fixture(), 30, 500, opts);
    expect(r.drops.map((d) => d.itemId)).toEqual(['market', 'cafe', 'park']);
    expect(r.events.filter((e) => e.type === 'dropped').map((e) => e.itemId)).toEqual([
      'market',
      'cafe',
      'park',
    ]);
    // Everything still drops and undo still restores the whole set.
    expect(r.items.filter((i) => i.kind === 'bench').every((i) => i.status === 'dropped')).toBe(true);
    expect(r.undo.entries.map((e) => e.itemId)).toContain('park');
  });

  it('the disruption path, which shares reflowDay, drops in cut order too', () => {

    const items = [
      item({
        id: 'flight',
        kind: 'booking',
        title: 'Flight to Porto',
        startMin: 780,
        endMin: 900,
        sortOrder: 1,
        booking: { subtype: 'flight', provider: 'ZZ', reference: 'SAMPLE-LIS-001', address: '', cutoffs: [] },
      }),
      ...fixture().slice(1),
    ];
    const plan = planDisruption(
      day({ cutOrder: ['park', 'market', 'cafe'] }),
      items,
      { kind: 'delay', itemId: 'flight', delayMin: 45 },
      { nowMinutes: 500, ...opts },
    );
    expect(plan.result.drops.map((d) => d.itemId)).toEqual(['park', 'market', 'cafe']);
    expect(plan.plainEnglish).toContain("Park walk drops off today's plan.");
  });
});

describe('reflow cut order under competition', () => {
  // Two timed bench items whose windows overlap each other and
  // nothing else: only one can stay, and the cut order decides which.
  function timedPair(): Item[] {
    return [
      item({ id: 'sketch', kind: 'bench', title: 'Sketch stop', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'garden', kind: 'bench', title: 'Garden hour', startMin: 630, endMin: 690, sortOrder: 2 }),
    ];
  }

  it('timed: the least protected drops first when two bench items compete', () => {
    const r = reflowDay(day({ cutOrder: ['sketch', 'garden'] }), timedPair(), 30, 500, opts);
    expect(r.drops.map((d) => d.itemId)).toEqual(['sketch']);
    expect(r.drops[0].reason).toContain('Garden hour');
    expect(r.items.find((i) => i.id === 'garden')?.status).toBe('planned');
  });

  it('timed: reversing the ranking reverses who drops', () => {
    const r = reflowDay(day({ cutOrder: ['garden', 'sketch'] }), timedPair(), 30, 500, opts);
    expect(r.drops.map((d) => d.itemId)).toEqual(['garden']);
    expect(r.drops[0].reason).toContain('Sketch stop');
    expect(r.items.find((i) => i.id === 'sketch')?.status).toBe('planned');
  });

  it('timed: a clash with a fixed booking drops even the most protected item', () => {
    const items = [
      item({ id: 'train', kind: 'booking', title: 'Train to Porto', startMin: 600, endMin: 700, sortOrder: 1 }),
      item({ id: 'inside', kind: 'bench', title: 'Station cafe', startMin: 620, endMin: 680, sortOrder: 2 }),
      item({ id: 'clear', kind: 'bench', title: 'Evening stroll', startMin: 720, endMin: 780, sortOrder: 3 }),
    ];
    // 'inside' is the most protected entry and still drops: its only
    // clash is with the fixed booking, which no ranking can move.
    const r = reflowDay(day({ cutOrder: ['clear', 'inside'] }), items, 30, 500, opts);
    expect(r.drops.map((d) => d.itemId)).toEqual(['inside']);
    expect(r.drops[0].reason).toContain('Train to Porto');
    expect(r.items.find((i) => i.id === 'clear')?.status).toBe('planned');
  });

  // Two untimed bench items of 90 minutes each and one 120 minute
  // free stretch between two bookings: only one can be held.
  function untimedPair(): Item[] {
    return [
      item({ id: 'train-in', kind: 'booking', title: 'Train in', startMin: 540, endMin: 600, sortOrder: 1 }),
      item({ id: 'train-out', kind: 'booking', title: 'Train out', startMin: 720, endMin: 780, sortOrder: 2 }),
      item({ id: 'long-a', kind: 'bench', title: 'Long lunch', durationMin: 90, sortOrder: 3 }),
      item({ id: 'long-b', kind: 'bench', title: 'Long museum', durationMin: 90, sortOrder: 4 }),
    ];
  }

  it('untimed: the least protected drops first when the free stretch holds only one', () => {
    const r = reflowDay(day({ cutOrder: ['long-a', 'long-b'] }), untimedPair(), 30, 500, opts);
    expect(r.drops.map((d) => d.itemId)).toEqual(['long-a']);
    expect(r.drops[0].reason).toContain('No free stretch');
    expect(r.items.find((i) => i.id === 'long-b')?.status).toBe('planned');
  });

  it('untimed: reversing the ranking reverses who drops', () => {
    const r = reflowDay(day({ cutOrder: ['long-b', 'long-a'] }), untimedPair(), 30, 500, opts);
    expect(r.drops.map((d) => d.itemId)).toEqual(['long-b']);
    expect(r.items.find((i) => i.id === 'long-a')?.status).toBe('planned');
  });
});
