import { describe, it, expect } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { reflowDay, undoReflow, undoReflowDetail } from '../src/core/reflow';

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
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 540, endMin: 600, sortOrder: 1 }),
    item({ id: 'lunch', kind: 'anchor', title: 'Lunch', startMin: 660, endMin: 720, sortOrder: 2 }),
    item({
      id: 'flight',
      kind: 'booking',
      title: 'Flight to Porto',
      startMin: 780,
      endMin: 900,
      sortOrder: 3,
      booking: { subtype: 'flight', provider: 'TAP', reference: 'ABC123', address: '', cutoffs: [] },
    }),
    item({ id: 'cafe', kind: 'bench', title: 'Cafe', durationMin: 45, sortOrder: 4 }),
    item({ id: 'park', kind: 'bench', title: 'Park walk', sortOrder: 5 }),
  ];
}

const byId = (items: Item[], id: string) => items.find((i) => i.id === id) as Item;

describe('reflowDay', () => {
  it('never moves a booking', () => {
    const items = fixture();
    const r = reflowDay(day, items, 120, 500, opts);
    const flight = byId(r.items, 'flight');
    expect(flight.startMin).toBe(780);
    expect(flight.endMin).toBe(900);
    expect(r.shifts.some((s) => s.itemId === 'flight')).toBe(false);
    expect(r.events.some((e) => e.itemId === 'flight')).toBe(false);
  });

  it('shifts a soft anchor by the full delay', () => {
    const r = reflowDay(day, fixture(), 30, 500, opts);
    expect(byId(r.items, 'museum')).toMatchObject({ startMin: 570, endMin: 630 });
    expect(byId(r.items, 'lunch')).toMatchObject({ startMin: 690, endMin: 750 });
    expect(r.shifts.map((s) => s.itemId)).toEqual(['museum', 'lunch']);
    expect(r.squeezes).toHaveLength(0);
    const moved = r.events.filter((e) => e.type === 'moved').map((e) => e.itemId);
    expect(moved).toEqual(['museum', 'lunch']);
  });

  it('does not shift an anchor that has already ended', () => {
    const r = reflowDay(day, fixture(), 30, 610, opts);
    expect(byId(r.items, 'museum')).toMatchObject({ startMin: 540, endMin: 600 });
    expect(byId(r.items, 'lunch')).toMatchObject({ startMin: 690, endMin: 750 });
  });

  it('reports squeezes instead of silent overlaps', () => {
    const r = reflowDay(day, fixture(), 120, 500, opts);
    // Lunch wants 780 to 840, which hits the flight, so lunch stays and
    // becomes fixed. Museum then wants 660 to 720, lunch's own slot, so
    // museum is squeezed against lunch and also stays. Nothing overlaps.
    const lunch = byId(r.items, 'lunch');
    expect(lunch.startMin).toBe(660);
    expect(lunch.endMin).toBe(720);
    expect(r.squeezes).toHaveLength(2);
    const lunchSqueeze = r.squeezes.find((s) => s.itemId === 'lunch');
    expect(lunchSqueeze).toMatchObject({ wantedStartMin: 780, wantedEndMin: 840 });
    expect(lunchSqueeze?.collision.itemId).toBe('flight');
    expect(lunchSqueeze?.message).toContain('Flight to Porto');
    const museumSqueeze = r.squeezes.find((s) => s.itemId === 'museum');
    expect(museumSqueeze).toMatchObject({ wantedStartMin: 660, wantedEndMin: 720 });
    expect(museumSqueeze?.collision.itemId).toBe('lunch');
    expect(r.shifts).toHaveLength(0);
    expect(byId(r.items, 'museum')).toMatchObject({ startMin: 540, endMin: 600 });
  });

  it('a booking with a duration but no end occupies its whole span', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 540, endMin: 600, sortOrder: 1 }),
      item({ id: 'lunch', kind: 'anchor', title: 'Lunch', startMin: 660, endMin: 720, sortOrder: 2 }),
      item({
        id: 'blocker',
        kind: 'booking',
        title: 'Duration booking',
        startMin: 780,
        endMin: null,
        durationMin: 120,
        sortOrder: 3,
        booking: { subtype: 'other', provider: 'Test', reference: 'DUR1', address: '', cutoffs: [] },
      }),
    ];
    const r = reflowDay(day, items, 120, 500, opts);
    // Lunch wants 780 to 840, inside the booking's 780 to 900 span:
    // it squeezes instead of shifting through it.
    const lunchSqueeze = r.squeezes.find((s) => s.itemId === 'lunch');
    expect(lunchSqueeze).toBeDefined();
    expect(lunchSqueeze?.collision.itemId).toBe('blocker');
    expect(byId(r.items, 'lunch')).toMatchObject({ startMin: 660, endMin: 720 });
  });

  it('a dropped booking occupies no time: anchors shift through its slot', () => {
    const items = fixture().map((i) => (i.id === 'flight' ? { ...i, status: 'dropped' as const } : i));
    const r = reflowDay(day, items, 120, 500, opts);
    // With the flight dropped, lunch's wanted slot is free: it shifts
    // instead of squeezing against the dead booking.
    expect(byId(r.items, 'lunch')).toMatchObject({ startMin: 780, endMin: 840 });
    expect(r.squeezes.some((s) => s.collision.itemId === 'flight')).toBe(false);
  });

  it('reports a squeeze against a booking that started earlier and is still running', () => {
    // Regression, ported from the panel reflow evaluation (docs/panel/25):
    // the collision filter only considered fixed items starting at or after
    // the anchor, so an anchor inside a long booking shifted silently.
    const items = [
      item({
        id: 'longstay',
        kind: 'booking',
        title: 'Long booking',
        startMin: 540,
        endMin: 660,
        sortOrder: 1,
        booking: { subtype: 'other', provider: 'Test', reference: 'TEST1', address: '', cutoffs: [] },
      }),
      item({
        id: 'overlapstay',
        kind: 'booking',
        title: 'Overlapping booking',
        startMin: 570,
        endMin: 630,
        sortOrder: 2,
        booking: { subtype: 'other', provider: 'Test', reference: 'TEST2', address: '', cutoffs: [] },
      }),
      item({ id: 'inside', kind: 'anchor', title: 'Inside anchor', startMin: 600, endMin: 610, sortOrder: 3 }),
    ];
    const r = reflowDay(day, items, 10, 500, opts);
    expect(byId(r.items, 'inside')).toMatchObject({ startMin: 600, endMin: 610 });
    const squeeze = r.squeezes.find((s) => s.itemId === 'inside');
    expect(squeeze).toBeDefined();
    expect(squeeze?.collision.itemId).toBe('longstay');
    expect(r.shifts.some((s) => s.itemId === 'inside')).toBe(false);
  });

  it('drops only the bench items that no longer fit', () => {
    // Updated with the fit gate (owner ruling, 2026-11-30): drops are
    // need based on both the stay longer and running late paths, so
    // this test's old blanket expectation (a 30 minute delay drops
    // every bench item) is gone. After the delay the shifted day
    // leaves a 60 minute stretch and a 30 minute one, room for only
    // one of the two bench ideas. With no explicit cut order the
    // drop order is bench order (core/cut-order.ts: first entry
    // drops first), so the cafe, earlier on the bench, is the least
    // protected: the park walk (an hour by default) claims the 60
    // minute stretch and stays, and the cafe (45) fits nowhere and
    // drops, its reason recorded. (Before the cut order consumption
    // fix this test expected the cafe to stay: the fit loops walked
    // the drop order front to back, which made it a retention order.)
    const r = reflowDay(day, fixture(), 30, 500, opts);
    expect(byId(r.items, 'park').status).toBe('planned');
    expect(byId(r.items, 'cafe').status).toBe('dropped');
    expect(r.drops.map((d) => d.itemId)).toEqual(['cafe']);
    expect(r.drops[0].reason).toBe('No free stretch of the day is long enough for it any more.');
    expect(r.events.filter((e) => e.type === 'dropped').map((e) => e.itemId)).toEqual(['cafe']);
  });

  it("benchDrop 'all' keeps the old blanket rule for callers that ask for it", () => {
    const r = reflowDay(day, fixture(), 30, 500, { ...opts, benchDrop: 'all' });
    expect(byId(r.items, 'cafe').status).toBe('dropped');
    expect(byId(r.items, 'park').status).toBe('dropped');
    expect(r.drops.map((d) => d.itemId)).toEqual(['cafe', 'park']);
    expect(r.drops[0].reason).toContain('Ideas fall away first');
  });

  it('undo restores the original times', () => {
    const original = fixture();
    const r = reflowDay(day, original, 30, 500, opts);
    const u = undoReflow(r.items, r.undo, opts);
    expect(u.items.map((i) => [i.id, i.startMin, i.endMin, i.status])).toEqual(
      original.map((i) => [i.id, i.startMin, i.endMin, i.status]),
    );
    // Two shifts and one need based drop (the cafe) to restore.
    expect(u.events.map((e) => e.type)).toEqual(['restored', 'restored', 'restored']);
    expect(original.map((i) => i.status)).toEqual(['planned', 'planned', 'planned', 'planned', 'planned']);
  });
});

describe('panel 21 reflow guards', () => {
  it('treats a sub minute delay as no delay at all', () => {
    const items = fixture();
    const r = reflowDay(day, items, 0.4, 500, opts);
    expect(r.delayMinutes).toBe(0.4);
    expect(r.shifts).toHaveLength(0);
    expect(r.drops).toHaveLength(0);
    expect(r.events).toHaveLength(0);
    expect(r.items).toEqual(items);
  });

  it('rejects a NaN now without touching anything', () => {
    const items = fixture();
    const r = reflowDay(day, items, 30, Number.NaN, opts);
    expect(r.shifts).toHaveLength(0);
    expect(r.drops).toHaveLength(0);
    expect(r.items).toEqual(items);
  });

  it('leaves hidden branch items alone when branch selections are given', () => {
    const items = [
      item({ id: 'a1', kind: 'anchor', title: 'Chosen', startMin: 540, endMin: 600, branchId: 'b', branchOptionId: 'x' }),
      item({ id: 'a2', kind: 'anchor', title: 'Hidden', startMin: 540, endMin: 600, branchId: 'b', branchOptionId: 'y' }),
      item({ id: 'benchHidden', kind: 'bench', title: 'Hidden bench', branchId: 'b', branchOptionId: 'y' }),
      item({ id: 'benchSeen', kind: 'bench', title: 'Seen bench' }),
    ];
    const selections = new Map<string, string | null>([['b', 'x']]);
    const r = reflowDay(day, items, 30, 500, { ...opts, branchSelections: selections });
    expect(byId(r.items, 'a1').startMin).toBe(570);
    expect(byId(r.items, 'a2').startMin).toBe(540);
    expect(r.squeezes).toHaveLength(0);
    expect(byId(r.items, 'benchHidden').status).toBe('planned');
    expect(byId(r.items, 'benchSeen').status).toBe('dropped');
  });

  it('undo reports entries whose item no longer exists as skipped', () => {
    const r = reflowDay(day, fixture(), 30, 500, opts);
    const withoutMuseum = r.items.filter((i) => i.id !== 'museum');
    const undone = undoReflow(withoutMuseum, r.undo, opts);
    expect(undone.skipped).toContain('museum');
    // The surviving entries still restore normally.
    expect(byId(undone.items, 'lunch').startMin).toBe(660);
  });

  it('undo skips an item edited after the reflow instead of clobbering it', () => {
    const r = reflowDay(day, fixture(), 30, 500, opts);
    const edited = r.items.map((i) =>
      i.id === 'museum' ? { ...i, startMin: 999 } : i,
    );
    const undone = undoReflow(edited, r.undo, opts);
    expect(undone.skipped).toEqual(['museum']);
    expect(byId(undone.items, 'museum').startMin).toBe(999);
    expect(byId(undone.items, 'lunch').startMin).toBe(660);
    expect(byId(undone.items, 'cafe').status).toBe('planned');
    expect(undone.events.some((e) => e.itemId === 'museum')).toBe(false);
  });

  it('infers cancel only when every undo entry item survives', () => {
    const droppedA = item({ id: 'a', kind: 'anchor', title: 'A', startMin: 540, endMin: 600, status: 'dropped' });
    const droppedB = item({ id: 'b', kind: 'anchor', title: 'B', startMin: 660, endMin: 720, status: 'dropped' });
    const legacyCancel = {
      dayId: 'day_1',
      delayMinutes: 0,
      kind: undefined,
      entries: [
        { itemId: 'a', startMin: 540, endMin: 600, status: 'planned' as const },
        { itemId: 'b', startMin: 660, endMin: 720, status: 'planned' as const },
      ],
    };
    // Complete set: both entries' items survive and read as dropped.
    expect(undoReflowDetail(legacyCancel, [droppedA, droppedB])).toBe('Undo cancellation');
    // One entry's item has been deleted since: the survivor alone
    // cannot prove the whole reflow was a cancellation.
    expect(undoReflowDetail(legacyCancel, [droppedA])).toBe('Undo reflow');
  });

  it('pins the known legacy missed behavior: inference never yields missed, restore stays exact', () => {
    // A missed booking reflow is this same reflow with kind 'missed'
    // recorded over it. A record written before kind existed carries
    // no kind, and inferUndoKind cannot tell it apart (see its
    // comment): with a knock on delay it names a delay, never the miss.
    const original = fixture();
    const r = reflowDay(day, original, 30, 500, opts);
    const legacyMissed = { ...r.undo, kind: undefined };
    expect(undoReflowDetail(legacyMissed, r.items)).toBe('Undo running late by 30 minutes');
    expect(undoReflowDetail(legacyMissed, r.items)).not.toBe('Undo missed booking reflow');
    // With no knock on delay it names a generic reflow instead.
    const r0 = reflowDay(day, fixture(), 0, 500, opts);
    expect(undoReflowDetail({ ...r0.undo, kind: undefined }, r0.items)).toBe('Undo reflow');
    // The limitation is only in the name: the restore itself is exact.
    const undone = undoReflow(r.items, legacyMissed, opts);
    expect(undone.items.map((i) => [i.id, i.startMin, i.endMin, i.status])).toEqual(
      original.map((i) => [i.id, i.startMin, i.endMin, i.status]),
    );
  });

  it('undo still restores entries written before after snapshots existed', () => {
    const r = reflowDay(day, fixture(), 30, 500, opts);
    const legacy = {
      ...r.undo,
      entries: r.undo.entries.map(({ after: _after, ...rest }) => rest),
    };
    const undone = undoReflow(r.items, legacy, opts);
    expect(undone.skipped).toEqual([]);
    expect(byId(undone.items, 'museum').startMin).toBe(540);
  });
});

describe('reflow flags bookings with their cutoffs', () => {
  it('lists every upcoming booking unmoved, with its own cutoffs', () => {
    const day = { id: 'd1', tripId: 't1' } as never;
    const base = { dayId: 'd1', tripId: 't1', status: 'planned', sortOrder: 1, durationMin: null, endMin: null, booking: null } as const;
    const items = [
      { ...base, id: 'b1', kind: 'booking', title: 'Flight', startMin: 900, endMin: 990, sortOrder: 1, booking: { cutoffs: [{ label: 'Check in closes', atISO: '2027-05-14T13:00:00Z' }] } },
      { ...base, id: 'b2', kind: 'booking', title: 'Old train', startMin: 300, endMin: 360, sortOrder: 2 },
      { ...base, id: 'a1', kind: 'anchor', title: 'Lunch', startMin: 720, endMin: 780, sortOrder: 3 },
    ] as never;
    const r = reflowDay(day, items, 30, 600);
    expect(r.flaggedBookings.map((b) => b.itemId)).toEqual(['b1']);
    expect(r.flaggedBookings[0].cutoffs[0].label).toBe('Check in closes');
    expect(r.items.find((i) => i.id === 'b1')?.startMin).toBe(900);
  });
});
