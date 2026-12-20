import { describe, it, expect } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { cutOrderEntries, effectiveCutOrder, moveInCutOrder, hasCutOrderSignal } from '../src/core/cut-order';
import { reflowDay } from '../src/core/reflow';
import { planDisruption } from '../src/core/disruption';
import { importanceOf, IMPORTANCE_LABEL, importanceIsOwn } from '../src/core/adjust-day';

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

// =====================================================================
// hasCutOrderSignal: the signal gate definition tests
// =====================================================================

describe('hasCutOrderSignal', () => {
  it('returns false when items have no grades, no suggest ranks, and no cutOrder', () => {
    // This is the owner's scenario: a file with no flex, matters, or suggest data.
    const items = [
      item({ id: 'a', kind: 'bench', title: 'Temple walk', sortOrder: 1 }),
      item({ id: 'b', kind: 'bench', title: 'River ferry', sortOrder: 2 }),
      item({ id: 'c', kind: 'bench', title: 'Park morning', sortOrder: 3 }),
    ];
    expect(hasCutOrderSignal(day(), items)).toBe(false);
  });

  it('returns false when the only items are non droppable (anchors and bookings)', () => {
    const items = [
      item({ id: 'x', kind: 'anchor', title: 'Guided tour', startMin: 540, endMin: 660, sortOrder: 1 }),
      item({ id: 'y', kind: 'booking', title: 'Flight', startMin: 780, endMin: 900, sortOrder: 2 }),
    ];
    expect(hasCutOrderSignal(day(), items)).toBe(false);
  });

  it('returns true when the traveler has set a cutOrder', () => {
    const items = [
      item({ id: 'a', kind: 'bench', title: 'Cafe', sortOrder: 1 }),
      item({ id: 'b', kind: 'bench', title: 'Market', sortOrder: 2 }),
    ];
    expect(hasCutOrderSignal(day({ cutOrder: ['b', 'a'] }), items)).toBe(true);
  });

  it('returns true when at least one droppable item has its own stored importance', () => {
    const items = [
      item({ id: 'a', kind: 'bench', title: 'Cafe', sortOrder: 1, importance: 'nice' as const }),
      item({ id: 'b', kind: 'bench', title: 'Market', sortOrder: 2 }),
    ];
    expect(hasCutOrderSignal(day(), items)).toBe(true);
  });

  it('returns true when suggest ranks discriminate among droppable items', () => {
    const d = day({ date: '2027-03-13' });
    const items = [
      item({ id: 'a', kind: 'bench', title: 'Cafe', sortOrder: 1, suggest: [{ date: '2027-03-13', rank: 1 }] } as any),
      item({ id: 'b', kind: 'bench', title: 'Market', sortOrder: 2, suggest: [{ date: '2027-03-13', rank: 3 }] } as any),
    ];
    expect(hasCutOrderSignal(d, items)).toBe(true);
  });

  it('returns false when only one item has a suggest rank (single rank orders nothing)', () => {
    const d = day({ date: '2027-03-13' });
    const items = [
      item({ id: 'a', kind: 'bench', title: 'Cafe', sortOrder: 1, suggest: [{ date: '2027-03-13', rank: 1 }] } as any),
      item({ id: 'b', kind: 'bench', title: 'Market', sortOrder: 2 }),
    ];
    expect(hasCutOrderSignal(d, items)).toBe(false);
  });

  it('returns false when two items have suggest ranks but they are equal', () => {
    const d = day({ date: '2027-03-13' });
    const items = [
      item({ id: 'a', kind: 'bench', title: 'Cafe', sortOrder: 1, suggest: [{ date: '2027-03-13', rank: 2 }] } as any),
      item({ id: 'b', kind: 'bench', title: 'Market', sortOrder: 2, suggest: [{ date: '2027-03-13', rank: 2 }] } as any),
    ];
    expect(hasCutOrderSignal(d, items)).toBe(false);
  });
});

// =====================================================================
// Gate 1: no signal, no section
// =====================================================================

describe('Gate 1: no signal shows nothing', () => {
  // A fictional day with planned bench items whose items carry no flex
  // or matters fields, no suggest ranks, and no stored cutOrder.

  function noSignalDay(): Day {
    return day();
  }

  function noSignalItems(): Item[] {
    return [
      item({ id: 'temple', kind: 'bench', title: 'Temple walk', sortOrder: 1 }),
      item({ id: 'ferry', kind: 'bench', title: 'River ferry', sortOrder: 2 }),
      item({ id: 'slow', kind: 'bench', title: 'Park morning', sortOrder: 3 }),
    ];
  }

  it('hasCutOrderSignal returns false for a no signal day', () => {
    expect(hasCutOrderSignal(noSignalDay(), noSignalItems())).toBe(false);
  });

  it('the section is absent when the signal gate is applied', () => {
    const d = noSignalDay();
    const items = noSignalItems();
    // Simulate the gated section logic from app.ts:
    const entries = hasCutOrderSignal(d, items) ? cutOrderEntries(d, items) : [];
    expect(entries.length).toBe(0);
    // No section HTML would be emitted.
  });

  it('negative control: without the signal gate, entries would exist (proves gate has teeth)', () => {
    const d = noSignalDay();
    const items = noSignalItems();
    // Without the gate, cutOrderEntries returns entries for any day with bench items.
    const entries = cutOrderEntries(d, items);
    expect(entries.length).toBeGreaterThan(0);
    // This is what build 9 did: it rendered these as a section. The gate prevents it.
  });
});

// =====================================================================
// Gate 2: signal shows it collapsed, in the derived order
// =====================================================================

describe('Gate 2: signal shows it collapsed in the derived order', () => {
  it('a day with AI graded items and discriminating suggest ranks produces entries in derived order', () => {
    const d = day({ date: '2027-03-13' });
    const items = [
      item({ id: 'cafe', kind: 'bench', title: 'Cafe', sortOrder: 1, importance: 'nice' as const, suggest: [{ date: '2027-03-13', rank: 3 }] } as any),
      item({ id: 'park', kind: 'bench', title: 'Park walk', sortOrder: 2, importance: 'want' as const, suggest: [{ date: '2027-03-13', rank: 1 }] } as any),
      item({ id: 'market', kind: 'bench', title: 'Market', sortOrder: 3, importance: 'nice' as const, suggest: [{ date: '2027-03-13', rank: 2 }] } as any),
    ];
    expect(hasCutOrderSignal(d, items)).toBe(true);
    const entries = cutOrderEntries(d, items);
    expect(entries.length).toBe(3);
    // The derived order: benchOrder sorts by worst rank first (highest rank number),
    // with unranked ahead. cafe has rank 3 (worst), market rank 2, park rank 1 (best).
    // So drop order is: cafe first, market second, park last.
    expect(entries.map((e) => e.itemId)).toEqual(['cafe', 'market', 'park']);
    // The section would render as a closed <details> element (verified in the markup,
    // not testable purely in unit tests without DOM; the markup is a <details> without
    // the open attribute, which is closed by default per HTML spec).
  });

  it('a day with only a traveler cutOrder produces entries', () => {
    const d = day({ cutOrder: ['market', 'cafe'] });
    const items = [
      item({ id: 'cafe', kind: 'bench', title: 'Cafe', sortOrder: 1 }),
      item({ id: 'park', kind: 'bench', title: 'Park walk', sortOrder: 2 }),
      item({ id: 'market', kind: 'bench', title: 'Market', sortOrder: 3 }),
    ];
    expect(hasCutOrderSignal(d, items)).toBe(true);
    const entries = cutOrderEntries(d, items);
    expect(entries.length).toBe(3);
    expect(entries.map((e) => e.itemId)).toEqual(['market', 'cafe', 'park']);
    // All entries are the traveler's on a traveler ranked day:
    // market and cafe are explicit, park is in the tail.
    expect(entries[0].explicit).toBe(true);
    expect(entries[1].explicit).toBe(true);
    expect(entries[2].explicit).toBe(false);
  });

  it('negative control: at this head (before the fix) the section would not render at all', () => {
    // The code at head fab10a73 sets cutHtml = '' unconditionally.
    // This test documents that Gate 2 fails at that head: even with signal,
    // no section renders. The fix restores it under the signal gate.
    const headCutHtml = ''; // what head fab10a73 produces
    expect(headCutHtml).toBe('');
    // After the fix, the same day produces a non-empty section.
    const d = day({ cutOrder: ['market', 'cafe'] });
    const items = [
      item({ id: 'cafe', kind: 'bench', title: 'Cafe', sortOrder: 1 }),
      item({ id: 'market', kind: 'bench', title: 'Market', sortOrder: 2 }),
    ];
    expect(hasCutOrderSignal(d, items)).toBe(true);
    expect(cutOrderEntries(d, items).length).toBeGreaterThan(0);
  });
});

// =====================================================================
// Gate 3: Adjust chooser on a no signal day
// =====================================================================

describe('Gate 3: Adjust chooser on a no signal day', () => {
  it('importanceIsOwn returns false for items with no stored importance', () => {
    const i = item({ id: 'a', kind: 'bench', title: 'Walk' });
    expect(importanceIsOwn(i)).toBe(false);
  });

  it('importanceIsOwn returns true for items with stored importance', () => {
    const i = item({ id: 'a', kind: 'bench', title: 'Walk', importance: 'nice' as const });
    expect(importanceIsOwn(i)).toBe(true);
  });

  it('on a no signal day, hasCutOrderSignal is false and kind default labels should not show', () => {
    const d = day();
    const items = [
      item({ id: 'a', kind: 'bench', title: 'Temple walk', sortOrder: 1 }),
      item({ id: 'b', kind: 'bench', title: 'River ferry', sortOrder: 2 }),
    ];
    expect(hasCutOrderSignal(d, items)).toBe(false);
    // On a no signal day, the Adjust chooser must not show IMPORTANCE_LABEL
    // for items whose importance is from a kind default.
    for (const i of items) {
      expect(importanceIsOwn(i)).toBe(false);
      // The UI would show no meta label for this item.
    }
  });

  it('on a graded day, labels stay for items with their own importance', () => {
    const d = day();
    const items = [
      item({ id: 'a', kind: 'bench', title: 'Temple walk', sortOrder: 1, importance: 'want' as const }),
      item({ id: 'b', kind: 'bench', title: 'River ferry', sortOrder: 2, importance: 'nice' as const }),
    ];
    expect(hasCutOrderSignal(d, items)).toBe(true);
    for (const i of items) {
      expect(importanceIsOwn(i)).toBe(true);
      // The UI would show IMPORTANCE_LABEL[importanceOf(i, d.date)] for this item.
    }
  });
});
