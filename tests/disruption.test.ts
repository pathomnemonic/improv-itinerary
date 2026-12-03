import { describe, it, expect } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { planDisruption } from '../src/core/disruption';
import { undoReflow } from '../src/core/reflow';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };
let counter = 0;
const opts = { atISO: '2025-05-10T08:00:00.000Z', makeId: (p: string) => p + '_' + ++counter };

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
    createdAtISO: '2025-05-01T00:00:00.000Z',
    ...over,
  };
}

function fixture(): Item[] {
  return [
    item({
      id: 'train',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 870, // 2:30 PM
      endMin: 960, // 4:00 PM
      sortOrder: 1,
      booking: { subtype: 'transport', provider: 'CP', reference: 'TEST9', address: '', cutoffs: [] },
    }),
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 1020, endMin: 1080, sortOrder: 2 }),
    item({ id: 'dinner', kind: 'anchor', title: 'Dinner', startMin: 1140, endMin: 1200, sortOrder: 3 }),
    item({ id: 'cafe', kind: 'bench', title: 'Cafe', durationMin: 45, sortOrder: 4 }),
  ];
}

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;

describe('planDisruption: delay', () => {
  it('reflows later anchors and tells the story in traveler words', () => {
    const plan = planDisruption(day, fixture(), { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    // The booking itself never moves; the anchors after it shift.
    expect(byId(plan.result.items, 'train')).toMatchObject({ startMin: 870, endMin: 960 });
    expect(byId(plan.result.items, 'museum')).toMatchObject({ startMin: 1050, endMin: 1110 });
    expect(byId(plan.result.items, 'dinner')).toMatchObject({ startMin: 1170, endMin: 1230 });
    expect(plan.plainEnglish[0]).toBe('Your 2:30 PM Train to Porto is running 30 minutes late.');
    expect(plan.plainEnglish).toContain('Museum moves from 5:00 PM to 5:30 PM.');
    expect(plan.plainEnglish).toContain('Dinner moves from 7:00 PM to 7:30 PM.');
    // Drops are need based (fit gate, 2026-11-30): the cafe still
    // fits the shifted day, which keeps a 90 minute stretch open
    // after the train, so nothing drops on a 30 minute delay.
    expect(plan.droppedItemIds).toEqual([]);
    expect(byId(plan.result.items, 'cafe').status).toBe('planned');
    expect(plan.plainEnglish).not.toContain("Cafe drops off today's plan.");
    expect(plan.squeezes).toEqual([]);
  });

  it('drops a bench item when the shifted day genuinely has no room for it', () => {
    const items = fixture().map((i) => (i.id === 'cafe' ? { ...i, durationMin: 100 } : i));
    const plan = planDisruption(day, items, { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    // The shifted day's free stretches are 90 and 60 minutes; a 100
    // minute cafe fits in neither, so it drops, with the reason
    // recorded on the drop itself.
    expect(plan.droppedItemIds).toEqual(['cafe']);
    expect(byId(plan.result.items, 'cafe').status).toBe('dropped');
    expect(plan.plainEnglish).toContain("Cafe drops off today's plan.");
    expect(plan.result.drops[0].reason).toBe('No free stretch of the day is long enough for it any more.');
  });

  it('is deterministic for the same inputs', () => {
    const a = planDisruption(day, fixture(), { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    const b = planDisruption(day, fixture(), { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    expect(a.plainEnglish).toEqual(b.plainEnglish);
    expect(a.result.items).toEqual(b.result.items);
  });
});

describe('planDisruption: cancel', () => {
  it('drops only the cancelled item and says what is now open', () => {
    const items = fixture();
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    expect(byId(plan.result.items, 'train').status).toBe('dropped');
    expect(plan.droppedItemIds).toEqual(['train']);
    // Nothing else moves or drops: a cancellation frees time.
    expect(byId(plan.result.items, 'museum')).toMatchObject({ startMin: 1020, endMin: 1080, status: 'planned' });
    expect(byId(plan.result.items, 'cafe').status).toBe('planned');
    expect(plan.plainEnglish).toEqual([
      'Your 2:30 PM Train to Porto is cancelled.',
      'That leaves 2:30 PM to 4:00 PM open.',
      'Cafe from the bench fits the open time, 2:30 PM to 3:15 PM.',
    ]);
    expect(plan.result.events).toHaveLength(1);
    expect(plan.result.events[0]).toMatchObject({ itemId: 'train', type: 'dropped' });
    // Undo restores the cancelled item exactly.
    const u = undoReflow(plan.result.items, plan.result.undo, opts);
    expect(u.items).toEqual(items);
  });
});

describe('planDisruption: missed', () => {
  function missedFixture(): Item[] {
    return [
      ...fixture(),
      // Starts 8 minutes after the train leaves: even with no travel time
      // counted, its leave by (start minus the default buffer) has passed
      // by the time the miss is known.
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 878, endMin: 900, sortOrder: 5 }),
    ];
  }

  it('keeps the booking in place, marks it, and shifts later anchors', () => {
    const plan = planDisruption(day, missedFixture(), { kind: 'missed', itemId: 'train', delayMin: 30 }, opts);
    const train = byId(plan.result.items, 'train');
    expect(train).toMatchObject({ startMin: 870, endMin: 960, status: 'planned' });
    const mark = plan.result.events.find((e) => e.itemId === 'train');
    expect(mark).toBeDefined();
    expect(mark?.detail).toContain('Missed');
    expect(plan.plainEnglish[0]).toBe('You missed your 2:30 PM Train to Porto.');
    expect(plan.plainEnglish).toContain('Train to Porto stays on the plan at 2:30 PM for the record.');
    expect(byId(plan.result.items, 'museum')).toMatchObject({ startMin: 1050, endMin: 1110 });
  });

  it('reports what becomes impossible, with travel time honestly unknown', () => {
    const plan = planDisruption(day, missedFixture(), { kind: 'missed', itemId: 'train', delayMin: 30 }, opts);
    const impossible = plan.plainEnglish.filter((l) => l.includes('impossible'));
    expect(impossible).toHaveLength(1);
    expect(impossible[0]).toContain('Gallery');
    expect(impossible[0]).toContain('2:38 PM');
    expect(impossible[0]).toContain('leave by 2:28 PM');
    expect(impossible[0]).toContain('travel time from here is unknown');
    // The museum, comfortably later, is not called impossible.
    expect(plan.plainEnglish.some((l) => l.includes('Museum') && l.includes('impossible'))).toBe(false);
  });

  it('with no knock on delay, nothing shifts but the miss is still marked', () => {
    const plan = planDisruption(day, fixture(), { kind: 'missed', itemId: 'train' }, opts);
    expect(byId(plan.result.items, 'museum')).toMatchObject({ startMin: 1020, endMin: 1080 });
    expect(plan.result.events.some((e) => e.itemId === 'train' && e.detail.includes('Missed'))).toBe(true);
    expect(plan.plainEnglish[0]).toBe('You missed your 2:30 PM Train to Porto.');
  });
});

describe('planDisruption: missed pacing (fix 2)', () => {
  function pacingFixture(): Item[] {
    return [
      item({
        id: 'train',
        kind: 'booking',
        title: 'Train to Porto',
        startMin: 870,
        endMin: 960,
        sortOrder: 1,
        booking: { subtype: 'transport', provider: 'CP', reference: 'TEST9', address: '', cutoffs: [] },
      }),
      // Gallery at 878: default buffer 10, so balanced buffer alone leave
      // by is 868 (2:28 PM), tight (buffer 5) is 873 (2:33 PM), plenty
      // (buffer 15) is 863 (2:23 PM).
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 878, endMin: 900, sortOrder: 5 }),
    ];
  }
  const impossible = (plan: ReturnType<typeof planDisruption>) =>
    plan.plainEnglish.filter((l) => l.includes('impossible'));

  it('no pacing supplied reproduces the balanced output exactly', () => {
    const plain = planDisruption(day, pacingFixture(), { kind: 'missed', itemId: 'train' }, opts);
    const balanced = planDisruption(
      day,
      pacingFixture(),
      { kind: 'missed', itemId: 'train' },
      { ...opts, pacing: 'balanced' },
    );
    expect(plain.plainEnglish).toEqual(balanced.plainEnglish);
    expect(impossible(plain)).toHaveLength(1);
    expect(impossible(plain)[0]).toContain('leave by 2:28 PM');
  });

  it('tight pacing moves the preview leave by by the scaled delta', () => {
    // now 875 is past both the balanced (868) and tight (873) buffer
    // alone leave bys, so the anchor is flagged in both, 5 minutes apart.
    const tight = planDisruption(
      day,
      pacingFixture(),
      { kind: 'missed', itemId: 'train' },
      { ...opts, nowMinutes: 875, pacing: 'tight' },
    );
    expect(impossible(tight)).toHaveLength(1);
    expect(impossible(tight)[0]).toContain('leave by 2:33 PM');
  });

  it('tight pacing unflags an anchor whose scaled buffer alone leave by has not passed', () => {
    // Default now is the train start, 870: past balanced 868 but before
    // tight 873, so lateOnBufferAlone must be computed on the scaled buffer.
    const tight = planDisruption(
      day,
      pacingFixture(),
      { kind: 'missed', itemId: 'train' },
      { ...opts, pacing: 'tight' },
    );
    expect(impossible(tight)).toHaveLength(0);
  });

  it('plenty pacing flags an anchor that balanced does not, at the scaled leave by', () => {
    // now 865: before balanced 868, past plenty 863.
    const balanced = planDisruption(
      day,
      pacingFixture(),
      { kind: 'missed', itemId: 'train' },
      { ...opts, nowMinutes: 865, pacing: 'balanced' },
    );
    expect(impossible(balanced)).toHaveLength(0);
    const plenty = planDisruption(
      day,
      pacingFixture(),
      { kind: 'missed', itemId: 'train' },
      { ...opts, nowMinutes: 865, pacing: 'plenty' },
    );
    expect(impossible(plenty)).toHaveLength(1);
    expect(impossible(plenty)[0]).toContain('Gallery');
    expect(impossible(plenty)[0]).toContain('leave by 2:23 PM');
  });

  it('plenty pacing keeps an anchor impossible at balanced flagged, at the scaled leave by', () => {
    const plenty = planDisruption(
      day,
      pacingFixture(),
      { kind: 'missed', itemId: 'train' },
      { ...opts, pacing: 'plenty' },
    );
    expect(impossible(plenty)).toHaveLength(1);
    expect(impossible(plenty)[0]).toContain('leave by 2:23 PM');
  });
});

describe('planDisruption: plan identity', () => {
  it('stamps the target item id and kind on every plan', () => {
    const delay = planDisruption(day, fixture(), { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    expect(delay.targetItemId).toBe('train');
    expect(delay.kind).toBe('delay');
    const cancel = planDisruption(day, fixture(), { kind: 'cancel', itemId: 'train' }, opts);
    expect(cancel.targetItemId).toBe('train');
    expect(cancel.kind).toBe('cancel');
    const missed = planDisruption(day, fixture(), { kind: 'missed', itemId: 'train' }, opts);
    expect(missed.targetItemId).toBe('train');
    expect(missed.kind).toBe('missed');
  });
});

describe('planDisruption: validation', () => {
  it('throws for an item that is not on the day', () => {
    expect(() => planDisruption(day, fixture(), { kind: 'cancel', itemId: 'nope' }, opts)).toThrow(
      'Disruption item is not on this day: nope',
    );
  });

  it('does not mutate its input', () => {
    const items = fixture();
    const before = JSON.parse(JSON.stringify(items));
    planDisruption(day, items, { kind: 'missed', itemId: 'train', delayMin: 45 }, opts);
    expect(items).toEqual(before);
  });
});
