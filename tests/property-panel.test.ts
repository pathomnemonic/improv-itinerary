// Panel property tests, ported to the repo's own harness.
//
// Source: docs/panel/30-property-tests.md. The panel wrote a fast-check
// file; this repo does not use fast-check, so every property here runs on
// the same hand rolled mulberry32 seeded PRNG as tests/invariants.test.ts
// (200 seeds per property, seed and generated shape embedded in assertion
// messages so a failure message IS the counterexample). No new dependency.
//
// Properties from the panel file that are SKIPPED here because
// tests/invariants.test.ts already covers them:
//   - derive: derived start and end bound every timed item, and are tight
//     (invariants asserts the exact min and max over counted items).
//   - derive: timedItems excludes bench, dropped, and untimed items, and
//     is time sorted (invariants asserts the exact id sequence).
//   - derive: gaps never overlap timed items, are positive, ordered, and
//     disjoint (invariants checks all of these, with and without fromMin).
//   - derive: leaveByMin is never later than the start and null with no
//     start (invariants checks the bound and the exact value).
//   - reflow: bookings never move, in times and status (invariants); the
//     panel's stronger reference identity and undo entry assertions are
//     ported below.
//   - reflow: undo restores the exact input, and reflow does not mutate
//     its input (invariants); the panel's untouched item identity and
//     restored event assertions are ported below.
//   - reflow: output items never overlap a booking on booking clear days
//     (invariants); the panel's no NEW overlap property on arbitrary days
//     is ported below.
//   - leaveby: unknown travel yields status unknown and null leave by, and
//     known travel stays at or before the start (invariants); the panel's
//     stronger exact value, key absence, and full invalid input set
//     assertions are ported below.
import { describe, it, expect } from 'vitest';
import type { Day, Item, ItemKind, ItemStatus } from '../src/core/types';
import { deriveDayTimes, isTimed, timedItems } from '../src/core/derive';
import { reflowDay, undoReflow } from '../src/core/reflow';
import {
  BUFFER_KINDS,
  computeLeaveBy,
  isValidMinutes,
  leaveByForNext,
  nextDeparture,
  parseUtcInstant,
  resolveBufferProfile,
  type BufferKind,
  type BufferProfile,
  type LeaveByContext,
  type LeaveByKnown,
  type LegInput,
} from '../src/core/leaveby';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-01-10', title: 'Generated', note: '' };
const BASE_UTC_MS = Date.UTC(2027, 0, 10, 0, 0, 0);
const SEEDS = 200;

// --- seeded PRNG (same idiom as tests/invariants.test.ts) ------------------

type Rng = () => number;

function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: Rng, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function pick<T>(rng: Rng, xs: readonly T[]): T {
  return xs[Math.floor(rng() * xs.length)];
}

// --- fixture builder (same idiom as tests/invariants.test.ts) -------------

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
    createdAtISO: '2027-01-01T00:00:00.000Z',
    ...over,
  };
}

// Occupancy semantics mirrored from reflow.ts: a zero length item still
// occupies one minute.
function occEnd(start: number, end: number | null): number {
  return Math.max(end ?? start, start + 1);
}
function occOverlaps(aS: number, aE: number | null, bS: number, bE: number | null): boolean {
  return aS < occEnd(bS, bE) && bS < occEnd(aS, aE);
}

function endOf(it: Item): number {
  return it.endMin ?? it.startMin ?? 0;
}

function reflowOpts() {
  let counter = 0;
  return { atISO: '2027-01-10T08:00:00.000Z', makeId: (p: string) => p + '_' + ++counter };
}

// --- panel item generator ----------------------------------------------------
// Mirrors the panel's itemsArb: any kind, planned or dropped, timed or
// untimed, startMin within the day, endMin = startMin + length (or null),
// spread over two days.

const PANEL_KINDS: readonly ItemKind[] = ['anchor', 'bench', 'booking'];
const PANEL_STATUSES: readonly ItemStatus[] = ['planned', 'dropped'];

function genPanelItems(rng: Rng): Item[] {
  const count = randInt(rng, 0, 14);
  const items: Item[] = [];
  for (let i = 0; i < count; i++) {
    const kind = pick(rng, PANEL_KINDS);
    const startMin = rng() < 0.8 ? randInt(rng, 0, 1439) : null;
    const length = rng() < 0.5 ? null : randInt(rng, 0, 300);
    items.push(
      item({
        id: 'item-' + i,
        kind,
        title: kind + ' ' + i,
        status: pick(rng, PANEL_STATUSES),
        dayId: pick(rng, ['day_1', 'day_2'] as const),
        startMin,
        endMin: startMin === null || length === null ? null : startMin + length,
        sortOrder: randInt(rng, 0, 20),
        durationMin: rng() < 0.5 ? null : randInt(rng, 0, 240),
        leaveByBufferMin: rng() < 0.5 ? null : randInt(rng, 0, 180),
      }),
    );
  }
  return items;
}

// Mirrors the panel's anyDelayArb: positive ints, non positive ints,
// fractional doubles, and non finite values.
function genAnyDelay(rng: Rng): number {
  const roll = rng();
  if (roll < 0.4) return randInt(rng, 1, 240);
  if (roll < 0.6) return randInt(rng, -60, 0);
  if (roll < 0.8) return 0.1 + rng() * 239.9;
  return pick(rng, [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as const);
}

function genNonPositiveOrNonFiniteDelay(rng: Rng): number {
  if (rng() < 0.6) return randInt(rng, -240, 0);
  return pick(rng, [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as const);
}

// --- derive ------------------------------------------------------------------

describe('panel derive: bench items never change the derived shape of the day', () => {
  it('holds over randomized days', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genPanelItems(rng);
      const ctx = 'seed ' + seed + ' items ' + JSON.stringify(items);
      const withoutBench = items.filter((i) => i.kind !== 'bench');
      expect(deriveDayTimes(items), ctx).toEqual(deriveDayTimes(withoutBench));
    }
  });
});

// --- reflow ------------------------------------------------------------------

describe('panel reflow: bookings keep reference identity and never appear in undo entries', () => {
  it('holds over randomized days, for any delay', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genPanelItems(rng);
      const delay = genAnyDelay(rng);
      const now = randInt(rng, 0, 1600);
      const ctx = 'seed ' + seed + ' delay ' + delay + ' now ' + now + ' items ' + JSON.stringify(items);
      const r = reflowDay(day, items, delay, now, reflowOpts());
      expect(r.items, ctx).toHaveLength(items.length);
      const kindById = new Map(items.map((i) => [i.id, i.kind]));
      items.forEach((orig, idx) => {
        if (orig.kind === 'booking') expect(r.items[idx], ctx).toBe(orig);
      });
      for (const s of r.shifts) expect(kindById.get(s.itemId), ctx).not.toBe('booking');
      for (const d of r.drops) expect(kindById.get(d.itemId), ctx).not.toBe('booking');
      for (const u of r.undo.entries) expect(kindById.get(u.itemId), ctx).not.toBe('booking');
    }
  });
});

describe('panel reflow: a shift never introduces an overlap with a timed booking', () => {
  it('holds over randomized days, and squeezed anchors stay exactly where they were', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genPanelItems(rng);
      const delay = genAnyDelay(rng);
      const now = randInt(rng, 0, 1600);
      const ctx = 'seed ' + seed + ' delay ' + delay + ' now ' + now + ' items ' + JSON.stringify(items);
      const r = reflowDay(day, items, delay, now, reflowOpts());
      const inById = new Map(items.map((i) => [i.id, i]));
      const outById = new Map(r.items.map((i) => [i.id, i]));
      const bookings = items.filter((i) => i.dayId === day.id && i.kind === 'booking' && isTimed(i));
      for (const s of r.shifts) {
        const before = inById.get(s.itemId) as Item;
        const after = outById.get(s.itemId) as Item;
        expect(after.startMin, ctx).toBe(s.toStartMin);
        expect(after.endMin, ctx).toBe(s.toEndMin);
        for (const b of bookings) {
          const was = occOverlaps(before.startMin as number, before.endMin, b.startMin as number, b.endMin);
          const isNow = occOverlaps(after.startMin as number, after.endMin, b.startMin as number, b.endMin);
          if (!was) expect(isNow, ctx + ' shift ' + s.itemId + ' vs booking ' + b.id).toBe(false);
          // Any booking at or after the anchor's original start is a hard wall.
          if ((b.startMin as number) >= (before.startMin as number)) {
            expect(isNow, ctx + ' shift ' + s.itemId + ' vs later booking ' + b.id).toBe(false);
          }
        }
      }
      for (const sq of r.squeezes) {
        expect(outById.get(sq.itemId), ctx).toBe(inById.get(sq.itemId));
        expect(sq.startMin, ctx).toBe(inById.get(sq.itemId)?.startMin);
      }
    }
  });
});

describe('panel reflow: undo keeps untouched items identical and logs one restored event per entry', () => {
  it('holds over randomized days, for any delay', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genPanelItems(rng);
      const snapshot = JSON.parse(JSON.stringify(items)) as Item[];
      const delay = genAnyDelay(rng);
      const now = randInt(rng, 0, 1600);
      const ctx = 'seed ' + seed + ' delay ' + delay + ' now ' + now + ' items ' + JSON.stringify(snapshot);
      const r = reflowDay(day, items, delay, now, reflowOpts());
      expect(items, ctx).toEqual(snapshot); // purity
      const u = undoReflow(r.items, r.undo, reflowOpts());
      expect(u.items, ctx).toEqual(items);
      const touched = new Set(r.undo.entries.map((e) => e.itemId));
      u.items.forEach((it, idx) => {
        if (!touched.has(it.id)) expect(it, ctx).toBe(items[idx]);
      });
      expect(u.events, ctx).toHaveLength(r.undo.entries.length);
      for (const e of u.events) expect(e.type, ctx).toBe('restored');
    }
  });
});

describe('panel reflow: non positive or non finite delays change nothing', () => {
  it('holds over randomized days', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genPanelItems(rng);
      const delay = genNonPositiveOrNonFiniteDelay(rng);
      const now = randInt(rng, 0, 1600);
      const ctx = 'seed ' + seed + ' delay ' + delay + ' now ' + now + ' items ' + JSON.stringify(items);
      const r = reflowDay(day, items, delay, now, reflowOpts());
      r.items.forEach((it, idx) => expect(it, ctx).toBe(items[idx]));
      expect(r.shifts, ctx).toEqual([]);
      expect(r.drops, ctx).toEqual([]);
      expect(r.squeezes, ctx).toEqual([]);
      expect(r.events, ctx).toEqual([]);
      expect(r.undo.entries, ctx).toEqual([]);
    }
  });
});

describe('panel reflow: ordering and scope', () => {
  it('output keeps input order, result lists are sorted, shifted anchors keep relative order', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genPanelItems(rng);
      const delay = randInt(rng, 1, 240);
      const now = randInt(rng, 0, 1600);
      const ctx = 'seed ' + seed + ' delay ' + delay + ' now ' + now + ' items ' + JSON.stringify(items);
      const r = reflowDay(day, items, delay, now, reflowOpts());
      expect(r.items.map((i) => i.id), ctx).toEqual(items.map((i) => i.id));

      const timedOut = timedItems(r.items);
      for (let k = 1; k < timedOut.length; k++) {
        expect(timedOut[k].startMin as number, ctx).toBeGreaterThanOrEqual(timedOut[k - 1].startMin as number);
      }
      for (let k = 1; k < r.shifts.length; k++) {
        expect(r.shifts[k].fromStartMin, ctx).toBeGreaterThanOrEqual(r.shifts[k - 1].fromStartMin);
      }
      for (let k = 1; k < r.squeezes.length; k++) {
        expect(r.squeezes[k].startMin, ctx).toBeGreaterThanOrEqual(r.squeezes[k - 1].startMin);
      }

      const startById = new Map(items.map((i) => [i.id, i.startMin ?? 0]));
      const moved = r.events.filter((e) => e.type === 'moved');
      for (let k = 1; k < moved.length; k++) {
        expect(startById.get(moved[k].itemId) as number, ctx).toBeGreaterThanOrEqual(
          startById.get(moved[k - 1].itemId) as number,
        );
      }

      for (const a of r.shifts) {
        for (const b of r.shifts) {
          expect(Math.sign(a.toStartMin - b.toStartMin), ctx).toBe(Math.sign(a.fromStartMin - b.fromStartMin));
        }
      }
    }
  });

  it('only touches the target day, drops bench only on need, leaves ended anchors alone', () => {
    // Rewritten with the fit gate (2026-11-30): the panel's old
    // property, that every planned bench item on the day drops on
    // any delay, was the blanket rule the gate replaced. The
    // properties that hold now: a planned bench item stays planned
    // or drops (never moves, never changes times), and a timed
    // bench item that had already started by now never drops.
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genPanelItems(rng);
      const delay = randInt(rng, 1, 240);
      const now = randInt(rng, 0, 1600);
      const ctx = 'seed ' + seed + ' delay ' + delay + ' now ' + now + ' items ' + JSON.stringify(items);
      const r = reflowDay(day, items, delay, now, reflowOpts());
      const inById = new Map(items.map((i) => [i.id, i]));
      for (const d of r.drops) {
        const orig = inById.get(d.itemId);
        expect(orig?.kind, ctx).toBe('bench');
        expect(orig?.status, ctx).toBe('planned');
        expect(orig?.dayId, ctx).toBe(day.id);
        if (orig && orig.startMin !== null) expect(orig.startMin, ctx).toBeGreaterThan(now);
        expect(typeof d.reason, ctx).toBe('string');
      }
      items.forEach((orig, idx) => {
        const out = r.items[idx];
        if (orig.dayId !== day.id) {
          expect(out, ctx).toBe(orig);
          return;
        }
        if (orig.kind === 'bench' && orig.status === 'planned') {
          expect(['planned', 'dropped'], ctx).toContain(out.status);
          expect(out.startMin, ctx).toBe(orig.startMin);
          expect(out.endMin, ctx).toBe(orig.endMin);
          if (orig.startMin !== null && orig.startMin <= now) {
            expect(out.status, ctx).toBe('planned');
          }
        }
        if (orig.kind === 'anchor' && orig.startMin !== null && endOf(orig) <= now) {
          expect(out, ctx).toBe(orig);
        }
      });
    }
  });

  // Characterization, ported verbatim in substance from the panel file: a
  // shifted anchor can leapfrog a squeezed anchor, so global time order is
  // NOT preserved by reflow. This pins the current behavior.
  it('documents: an earlier anchor can shift past a squeezed later anchor', () => {
    const items = [
      item({ id: 'item-0', kind: 'anchor', title: 'anchor 0', startMin: 100, endMin: null }),
      item({
        id: 'item-1',
        kind: 'booking',
        title: 'booking 1',
        startMin: 120,
        endMin: 200,
        booking: { subtype: 'other', provider: 'Test Provider', reference: 'TEST1', address: '', cutoffs: [] },
      }),
      item({ id: 'item-2', kind: 'anchor', title: 'anchor 2', startMin: 90, endMin: 95 }),
    ];
    const r = reflowDay(day, items, 20, 0, reflowOpts());
    expect(r.squeezes.map((s) => s.itemId)).toEqual(['item-0']);
    expect(r.shifts.map((s) => s.itemId)).toEqual(['item-2']);
    const a = r.items[0];
    const b = r.items[2];
    expect(a.startMin).toBe(100);
    expect(b.startMin).toBe(110);
    // Before: B (90) < A (100). After: B (110) > A (100).
    expect((b.startMin as number) > (a.startMin as number)).toBe(true);
  });
});

// --- leaveby generators ------------------------------------------------------

// Epoch minutes between 2020 and 2035, as in the panel file.
function genDepMs(rng: Rng): number {
  return randInt(rng, 26_297_280, 34_187_040) * 60_000 + randInt(rng, 0, 59_999);
}

// Panel minuteValueArb: a plausible minute count, or an invalid one.
function genMinuteValue(rng: Rng): number {
  if (rng() < 0.7) return randInt(rng, 0, 300);
  return pick(rng, [-5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as const);
}

function genValidTravel(rng: Rng): number {
  return rng() < 0.5 ? randInt(rng, 0, 600) : rng() * 600;
}

const INVALID_TRAVELS: readonly (number | null)[] = [
  null,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  -1,
  -0.25,
  -600,
];

function genProfile(rng: Rng): Partial<BufferProfile> | undefined {
  if (rng() < 0.5) return undefined;
  const profile: Partial<BufferProfile> = {};
  for (const kind of BUFFER_KINDS) {
    if (rng() < 0.5) profile[kind] = genMinuteValue(rng);
  }
  return profile;
}

function genCtx(rng: Rng): LeaveByContext {
  const ctx: LeaveByContext = { nowMin: randInt(rng, -60, 2000), nowUtcMs: genDepMs(rng) };
  const profile = genProfile(rng);
  if (profile !== undefined) ctx.profile = profile;
  return ctx;
}

function genLeg(rng: Rng, travelMin: number | null): LegInput {
  const leg: LegInput = { travelMin };
  if (rng() < 0.5) leg.bufferMin = genMinuteValue(rng);
  if (rng() < 0.5) leg.bufferKind = pick(rng, BUFFER_KINDS);
  return leg;
}

function leaveSubject(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
  return item(over);
}

function genLocalSubject(rng: Rng): Item {
  const startMin = randInt(rng, 0, 1439);
  if (rng() < 0.5) return leaveSubject({ id: 'leave-subject', kind: 'anchor', title: 'Leave by subject', startMin });
  return leaveSubject({
    id: 'leave-subject',
    kind: 'booking',
    title: 'Leave by subject',
    startMin,
    booking: { subtype: 'transport', provider: 'Test Provider', reference: 'TEST', address: '1 Station Rd', cutoffs: [] },
  });
}

function genFlightSubject(rng: Rng): { it: Item; depMs: number } {
  const depMs = genDepMs(rng);
  const startMin = rng() < 0.5 ? null : randInt(rng, 0, 1439);
  return {
    depMs,
    it: leaveSubject({
      id: 'leave-subject',
      kind: 'booking',
      title: 'Leave by subject',
      startMin,
      booking: {
        subtype: 'flight',
        provider: 'Test Provider',
        reference: 'TEST',
        address: '',
        cutoffs: [],
        departureUtc: new Date(depMs).toISOString(),
        fromCode: 'TUS',
      },
    }),
  };
}

const UNPARSEABLE_DEPARTURES: readonly string[] = ['tomorrow morning', '2024/05/01 10:00', '10:30', '2024-13-45T99:99'];

function genUnparseableFlight(rng: Rng): Item {
  const startMin = rng() < 0.5 ? null : randInt(rng, 0, 1439);
  return leaveSubject({
    id: 'leave-subject',
    kind: 'booking',
    title: 'Leave by subject',
    startMin,
    booking: {
      subtype: 'flight',
      provider: 'Test Provider',
      reference: 'TEST',
      address: '',
      cutoffs: [],
      departureUtc: pick(rng, UNPARSEABLE_DEPARTURES),
    },
  });
}

function genNoStartSubject(): Item {
  return leaveSubject({ id: 'leave-subject', kind: 'anchor', title: 'Leave by subject', startMin: null });
}

function genAnySubject(rng: Rng): Item {
  const roll = rng();
  if (roll < 0.35) return genLocalSubject(rng);
  if (roll < 0.6) return genFlightSubject(rng).it;
  if (roll < 0.85) return genUnparseableFlight(rng);
  return genNoStartSubject();
}

function asKnown(r: ReturnType<typeof computeLeaveBy>): LeaveByKnown {
  if (r.status === 'unknown') throw new Error('expected a known leave by, got ' + r.reason);
  return r;
}

// --- leaveby -----------------------------------------------------------------

describe('panel leaveby: resolved profiles and buffers are always valid, non negative minutes', () => {
  it('holds over randomized subjects, legs, and contexts', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const subject = genAnySubject(rng);
      const travel = rng() < 0.5 ? genValidTravel(rng) : pick(rng, INVALID_TRAVELS);
      const leg = genLeg(rng, travel);
      const ctx = genCtx(rng);
      const cctx =
        'seed ' + seed + ' item ' + JSON.stringify(subject) + ' leg ' + JSON.stringify(leg) + ' ctx ' + JSON.stringify(ctx);
      const profile = resolveBufferProfile(ctx.profile);
      for (const kind of BUFFER_KINDS) expect(isValidMinutes(profile[kind]), cctx).toBe(true);
      const r = computeLeaveBy(subject, leg, ctx);
      expect(isValidMinutes(r.bufferMin), cctx).toBe(true);
      expect(BUFFER_KINDS, cctx).toContain(r.bufferKind);
    }
  });
});

describe('panel leaveby: never later than the start', () => {
  it('local items: leaveByMin <= startMin, equals startMin - leadMin, status agrees with now', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const subject = genLocalSubject(rng);
      const leg = genLeg(rng, genValidTravel(rng));
      const ctx = genCtx(rng);
      const cctx =
        'seed ' + seed + ' item ' + JSON.stringify(subject) + ' leg ' + JSON.stringify(leg) + ' ctx ' + JSON.stringify(ctx);
      const r = asKnown(computeLeaveBy(subject, leg, ctx));
      const start = subject.startMin as number;
      expect(r.frame, cctx).toBe('local');
      expect(r.leaveByUtc, cctx).toBeNull();
      expect(r.leaveByMin, cctx).not.toBeNull();
      expect(r.leadMin, cctx).toBeGreaterThanOrEqual(r.travelMin + r.bufferMin);
      expect(r.leaveByMin as number, cctx).toBeLessThanOrEqual(start);
      expect(r.leaveByMin, cctx).toBe(start - r.leadMin);
      expect(r.status === 'late', cctx).toBe(ctx.nowMin > (r.leaveByMin as number));
      expect(r.minutesUntilLeave, cctx).toBeGreaterThanOrEqual(0);
      expect(r.overrunMin, cctx).toBeGreaterThanOrEqual(0);
    }
  });

  it('flights: leaveByUtc is never later than the departure instant', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const { it: subject, depMs } = genFlightSubject(rng);
      const leg = genLeg(rng, genValidTravel(rng));
      const ctx = genCtx(rng);
      const cctx =
        'seed ' +
        seed +
        ' depMs ' +
        depMs +
        ' item ' +
        JSON.stringify(subject) +
        ' leg ' +
        JSON.stringify(leg) +
        ' ctx ' +
        JSON.stringify(ctx);
      const r = asKnown(computeLeaveBy(subject, leg, ctx));
      expect(r.frame, cctx).toBe('utc');
      expect(r.leaveByMin, cctx).toBeNull();
      expect(r.leaveByUtc, cctx).not.toBeNull();
      const leaveMs = parseUtcInstant(r.leaveByUtc as string);
      expect(leaveMs, cctx).not.toBeNull();
      expect(leaveMs as number, cctx).toBeLessThanOrEqual(depMs);
      expect(leaveMs, cctx).toBe(depMs - r.leadMin * 60_000);
      expect(r.status === 'late', cctx).toBe(ctx.nowUtcMs > (leaveMs as number));
    }
  });
});

describe('panel leaveby: never fabricated', () => {
  it('unknown travel time never yields a leave by time, for any subject', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const subject = genAnySubject(rng);
      const leg = genLeg(rng, pick(rng, INVALID_TRAVELS));
      const ctx = genCtx(rng);
      const cctx =
        'seed ' + seed + ' item ' + JSON.stringify(subject) + ' leg ' + JSON.stringify(leg) + ' ctx ' + JSON.stringify(ctx);
      const r = computeLeaveBy(subject, leg, ctx);
      expect(r.status, cctx).toBe('unknown');
      expect(r.leaveByMin, cctx).toBeNull();
      expect(r.leaveByUtc, cctx).toBeNull();
      expect('leadMin' in r, cctx).toBe(false);
      expect('minutesUntilLeave' in r, cctx).toBe(false);
      if (r.status === 'unknown') {
        expect(['travel-time-unknown', 'departure-unparseable', 'no-start-time'], cctx).toContain(r.reason);
        if (r.reason === 'travel-time-unknown') expect(r.travelMin, cctx).toBeNull();
        expect(typeof r.lateOnBufferAlone, cctx).toBe('boolean');
      }
    }
  });

  it('missing or unparseable anchors never yield a leave by time, even with valid travel', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const which = rng() < 0.5 ? 'no-start' : 'unparseable';
      const subject = which === 'no-start' ? genNoStartSubject() : genUnparseableFlight(rng);
      const reason = which === 'no-start' ? 'no-start-time' : 'departure-unparseable';
      const frame = which === 'no-start' ? 'local' : 'utc';
      const leg = genLeg(rng, genValidTravel(rng));
      const ctx = genCtx(rng);
      const cctx =
        'seed ' + seed + ' item ' + JSON.stringify(subject) + ' leg ' + JSON.stringify(leg) + ' ctx ' + JSON.stringify(ctx);
      const r = computeLeaveBy(subject, leg, ctx);
      expect(r.status, cctx).toBe('unknown');
      expect(r.leaveByMin, cctx).toBeNull();
      expect(r.leaveByUtc, cctx).toBeNull();
      expect(r.frame, cctx).toBe(frame);
      if (r.status === 'unknown') {
        expect(r.reason, cctx).toBe(reason);
        expect(r.lateOnBufferAlone, cctx).toBe(false);
      }
    }
  });
});

describe('panel leaveby: next departure', () => {
  it('leaveByForNext targets nextDeparture, which is planned, timed, and not in the past', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genPanelItems(rng);
      const leg = genLeg(rng, genValidTravel(rng));
      const ctx = genCtx(rng);
      const cctx =
        'seed ' + seed + ' items ' + JSON.stringify(items) + ' leg ' + JSON.stringify(leg) + ' ctx ' + JSON.stringify(ctx);
      const next = nextDeparture(items, ctx.nowMin);
      const r = leaveByForNext(items, () => leg, ctx);
      if (next === null) {
        expect(r, cctx).toBeNull();
        continue;
      }
      expect(next.status, cctx).toBe('planned');
      expect(next.kind, cctx).not.toBe('bench');
      expect(next.startMin as number, cctx).toBeGreaterThanOrEqual(ctx.nowMin);
      expect(r, cctx).not.toBeNull();
      expect(r?.itemId, cctx).toBe(next.id);
      if (r && r.status !== 'unknown' && r.leaveByMin !== null) {
        expect(r.leaveByMin, cctx).toBeLessThanOrEqual(next.startMin as number);
      }
    }
  });
});
