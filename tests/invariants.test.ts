// Property style invariant tests for the day math core.
//
// Randomized days are generated with a small seeded PRNG (mulberry32, no new
// dependencies), so every failure reproduces exactly from its seed. The seed
// and the generated items are embedded in assertion messages: a failure
// message IS the counterexample.
//
// Domains: buffers and travel minutes are generated in their documented
// domain (zero or positive). One adversarial probe at the end steps outside
// that domain on purpose.
import { describe, it, expect } from 'vitest';
import type { Day, Item, ItemKind, ItemStatus } from '../src/core/types';
import { deriveDayTimes, gapsBetween, leaveByMin, timedItems } from '../src/core/derive';
import { reflowDay, undoReflow } from '../src/core/reflow';
import { computeLeaveBy, type BufferKind, type LegInput } from '../src/core/leaveby';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-01-10', title: 'Generated', note: '' };
const BASE_UTC_MS = Date.UTC(2027, 0, 10, 0, 0, 0);
const SEEDS = 200;

// --- seeded PRNG -----------------------------------------------------------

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

// --- fixture builder (same idiom as tests/reflow.test.ts) -----------------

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

const DURATIONS: readonly (number | null)[] = [null, 0, 15, 30, 45, 60, 90, 120, 240];
const STATUSES: readonly ItemStatus[] = ['planned', 'planned', 'planned', 'done', 'dropped'];

// Fully general randomized day: any kind, timed or untimed, zero duration,
// ends past midnight (endMin up to about 1740), mixed statuses, occasional
// item belonging to another day.
function genGeneral(rng: Rng): Item[] {
  const count = randInt(rng, 0, 10);
  const items: Item[] = [];
  for (let i = 0; i < count; i++) {
    const roll = rng();
    const kind: ItemKind = roll < 0.4 ? 'anchor' : roll < 0.65 ? 'booking' : 'bench';
    let startMin: number | null = rng() < 0.8 ? randInt(rng, 0, 1500) : null;
    let endMin: number | null = null;
    let durationMin: number | null = null;
    if (kind === 'bench' && rng() < 0.5) {
      startMin = null;
      durationMin = pick(rng, [null, 30, 60, 90] as readonly (number | null)[]);
    } else if (startMin !== null) {
      const dur = pick(rng, DURATIONS);
      endMin = dur === null ? null : startMin + dur;
    }
    const over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'> = {
      id: 'it_' + i,
      kind,
      title: 'Item ' + i,
      startMin,
      endMin,
      durationMin,
      status: pick(rng, STATUSES),
      sortOrder: i,
      leaveByBufferMin: rng() < 0.5 ? null : randInt(rng, 0, 240),
      dayId: rng() < 0.08 ? 'day_2' : 'day_1',
    };
    if (kind === 'booking') {
      const subtype = pick(rng, ['flight', 'hotel', 'tour', 'transport', 'other'] as const);
      over.booking = {
        subtype,
        provider: 'Test Provider',
        reference: 'TEST' + i,
        address: '',
        cutoffs: [],
        ...(subtype === 'flight' && startMin !== null && rng() < 0.9
          ? { departureUtc: new Date(BASE_UTC_MS + startMin * 60_000).toISOString() }
          : {}),
      };
    }
    items.push(item(over));
  }
  return items;
}

// Randomized day where no timed item overlaps a booking in the input
// (occupancy semantics). This is the precondition reflow is responsible for
// preserving: it cannot be blamed for overlaps the input already had.
function genBookingClear(rng: Rng): Item[] {
  const items: Item[] = [];
  const bookingSpans: { s: number; e: number | null }[] = [];
  let seq = 0;
  const clearOfBookings = (s: number, e: number | null) =>
    bookingSpans.every((b) => !occOverlaps(s, e, b.s, b.e));

  const nBookings = randInt(rng, 0, 3);
  for (let i = 0; i < nBookings; i++) {
    for (let tries = 0; tries < 20; tries++) {
      const start = randInt(rng, 0, 1400);
      const dur = pick(rng, [0, 30, 60, 120, 240] as readonly number[]);
      const end = start + dur;
      if (!clearOfBookings(start, end)) continue;
      bookingSpans.push({ s: start, e: end });
      const id = 'bk_' + seq++;
      items.push(
        item({
          id,
          kind: 'booking',
          title: 'Booking ' + id,
          startMin: start,
          endMin: end,
          status: pick(rng, STATUSES),
          sortOrder: items.length,
          booking: { subtype: 'other', provider: 'Test Provider', reference: 'TEST' + id, address: '', cutoffs: [] },
        }),
      );
      break;
    }
  }
  const nOthers = randInt(rng, 0, 7);
  for (let i = 0; i < nOthers; i++) {
    const kind: ItemKind = rng() < 0.6 ? 'anchor' : 'bench';
    const id = 'ot_' + seq++;
    if (rng() < 0.3) {
      items.push(
        item({
          id,
          kind,
          title: 'Other ' + id,
          durationMin: kind === 'bench' ? pick(rng, [null, 30, 60] as readonly (number | null)[]) : null,
          status: pick(rng, STATUSES),
          sortOrder: items.length,
        }),
      );
      continue;
    }
    for (let tries = 0; tries < 20; tries++) {
      const start = randInt(rng, 0, 1500);
      const dur = pick(rng, DURATIONS);
      const end = dur === null ? null : start + dur;
      if (!clearOfBookings(start, end)) continue;
      items.push(
        item({
          id,
          kind,
          title: 'Other ' + id,
          startMin: start,
          endMin: end,
          status: pick(rng, STATUSES),
          sortOrder: items.length,
        }),
      );
      break;
    }
  }
  return items;
}

function reflowOpts() {
  let counter = 0;
  return { atISO: '2027-01-10T08:00:00.000Z', makeId: (p: string) => p + '_' + ++counter };
}

// --- invariants ------------------------------------------------------------

describe('invariant: bookings never move under reflow', () => {
  it('holds over randomized days', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genGeneral(rng);
      const delay = pick(rng, [0, 1, 15, 45, 90, 240] as readonly number[]);
      const now = randInt(rng, 0, 1500);
      const r = reflowDay(day, items, delay, now, reflowOpts());
      const ctx = 'seed ' + seed + ' delay ' + delay + ' now ' + now + ' items ' + JSON.stringify(items);
      const outById = new Map(r.items.map((i) => [i.id, i]));
      for (const b of items.filter((i) => i.kind === 'booking')) {
        const out = outById.get(b.id);
        expect(out, ctx).toBeDefined();
        expect(out?.startMin, ctx).toBe(b.startMin);
        expect(out?.endMin, ctx).toBe(b.endMin);
        expect(out?.status, ctx).toBe(b.status);
        expect(r.shifts.some((s) => s.itemId === b.id), ctx).toBe(false);
        expect(r.drops.some((d) => d.itemId === b.id), ctx).toBe(false);
      }
    }
  });
});

describe('invariant: reflow undo restores the exact input', () => {
  it('holds over randomized days, and reflow does not mutate its input', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genGeneral(rng);
      const before = JSON.parse(JSON.stringify(items)) as Item[];
      const delay = pick(rng, [0, 1, 15, 45, 90, 240] as readonly number[]);
      const now = randInt(rng, 0, 1500);
      const r = reflowDay(day, items, delay, now, reflowOpts());
      const ctx = 'seed ' + seed + ' delay ' + delay + ' now ' + now + ' items ' + JSON.stringify(before);
      expect(items, ctx).toEqual(before); // input untouched
      const u = undoReflow(r.items, r.undo, reflowOpts());
      expect(u.items.length, ctx).toBe(before.length);
      expect(u.items, ctx).toEqual(before);
    }
  });
});

describe('invariant: deriveDayTimes bounds all timed items', () => {
  it('start and end are the exact min and max over counted items', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genGeneral(rng);
      const ctx = 'seed ' + seed + ' items ' + JSON.stringify(items);
      // Counted items per the module's own contract: non bench, timed, not dropped.
      const counted = items.filter((i) => i.kind !== 'bench' && i.startMin !== null && i.status !== 'dropped');
      expect(timedItems(items).map((i) => i.id), ctx).toEqual(
        counted
          .slice()
          .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0) || a.sortOrder - b.sortOrder)
          .map((i) => i.id),
      );
      const t = deriveDayTimes(items);
      if (counted.length === 0) {
        expect(t.startMin, ctx).toBeNull();
        expect(t.endMin, ctx).toBeNull();
        continue;
      }
      expect(t.startMin, ctx).toBe(Math.min(...counted.map((i) => i.startMin as number)));
      expect(t.endMin, ctx).toBe(Math.max(...counted.map((i) => i.endMin ?? (i.startMin as number))));
      for (const c of counted) {
        expect(c.startMin as number, ctx).toBeGreaterThanOrEqual(t.startMin as number);
        expect((c.endMin ?? (c.startMin as number)) as number, ctx).toBeLessThanOrEqual(t.endMin as number);
      }
    }
  });
});

describe('invariant: computed gaps never overlap timed items', () => {
  it('holds over randomized days, with and without fromMin', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genGeneral(rng);
      const counted = items.filter((i) => i.kind !== 'bench' && i.startMin !== null && i.status !== 'dropped');
      const fromMin = randInt(rng, 0, 1400);
      for (const gaps of [gapsBetween(items), gapsBetween(items, fromMin)]) {
        const ctx =
          'seed ' + seed + ' fromMin ' + fromMin + ' items ' + JSON.stringify(items) + ' gaps ' + JSON.stringify(gaps);
        let prevEnd = Number.NEGATIVE_INFINITY;
        for (const gap of gaps) {
          expect(gap.minutes, ctx).toBe(gap.endMin - gap.startMin);
          expect(gap.minutes, ctx).toBeGreaterThan(0);
          expect(gap.startMin, ctx).toBeGreaterThanOrEqual(prevEnd); // sorted, disjoint
          prevEnd = gap.endMin;
          for (const c of counted) {
            const cStart = c.startMin as number;
            const cEnd = c.endMin ?? cStart;
            const overlaps = gap.startMin < cEnd && cStart < gap.endMin;
            expect(overlaps, ctx + ' gap vs item ' + c.id).toBe(false);
          }
        }
      }
      for (const gap of gapsBetween(items, fromMin)) {
        expect(gap.startMin).toBeGreaterThanOrEqual(fromMin);
      }
    }
  });
});

describe('invariant: leave by never exceeds the start, and unknown travel is never fabricated', () => {
  it('derive.leaveByMin stays at or before startMin', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genGeneral(rng);
      const buffer = pick(rng, [0, 10, 30, 120] as readonly number[]);
      const ctx = 'seed ' + seed + ' buffer ' + buffer + ' items ' + JSON.stringify(items);
      for (const it of items) {
        const lb = leaveByMin(it, buffer);
        if (it.startMin === null) {
          expect(lb, ctx).toBeNull();
        } else {
          expect(lb, ctx).not.toBeNull();
          expect(lb as number, ctx).toBeLessThanOrEqual(it.startMin);
          expect(lb, ctx).toBe(it.startMin - (it.leaveByBufferMin ?? buffer));
        }
      }
    }
  });

  it('computeLeaveBy: unknown travel yields status unknown and null leave by, known travel stays at or before the start', () => {
    const TRAVELS: readonly (number | null)[] = [null, Number.NaN, -5, 0, 5, 20, 47.5, 90, 300];
    const KINDS: readonly BufferKind[] = ['default', 'airportDomestic', 'airportInternational', 'station'];
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genGeneral(rng);
      const now = randInt(rng, 0, 1500);
      const ctx = 'seed ' + seed + ' now ' + now + ' items ' + JSON.stringify(items);
      for (const it of items) {
        const travel = pick(rng, TRAVELS);
        const leg: LegInput =
          rng() < 0.4
            ? { travelMin: travel, bufferMin: randInt(rng, 0, 180) }
            : rng() < 0.5
              ? { travelMin: travel, bufferKind: pick(rng, KINDS) }
              : { travelMin: travel };
        const r = computeLeaveBy(it, leg, { nowMin: now, nowUtcMs: BASE_UTC_MS + now * 60_000 });
        const validTravel = typeof travel === 'number' && Number.isFinite(travel) && travel >= 0;
        const departureUtc = it.booking?.subtype === 'flight' ? it.booking.departureUtc : undefined;
        if (!validTravel) {
          // Unknown travel time must come back unknown, never a made up time.
          expect(r.status, ctx + ' item ' + it.id + ' travel ' + String(travel)).toBe('unknown');
          expect(r.leaveByMin, ctx).toBeNull();
          expect(r.leaveByUtc, ctx).toBeNull();
        } else if (departureUtc) {
          expect(r.leaveByMin, ctx).toBeNull();
          expect(r.leaveByUtc, ctx).not.toBeNull();
          expect(Date.parse(r.leaveByUtc as string), ctx).toBeLessThanOrEqual(Date.parse(departureUtc));
        } else if (it.startMin === null) {
          expect(r.status, ctx).toBe('unknown');
          expect(r.leaveByMin, ctx).toBeNull();
        } else {
          // Status contract (slice 2 record, GPT 23): past the leave
          // by is 'late', exactly at it is 'leave-now' (zero whole
          // minutes remain), before it is 'on-time'.
          expect(r.status, ctx).toBe(
            now > (r.leaveByMin as number) ? 'late' : now === (r.leaveByMin as number) ? 'leave-now' : 'on-time',
          );
          expect(r.leaveByMin, ctx).not.toBeNull();
          expect(r.leaveByMin as number, ctx).toBeLessThanOrEqual(it.startMin);
        }
      }
    }
  });

  // FIXED Nov 28: bufferMin now validated in resolveBuffer.
  // computeLeaveBy validates travelMin with isValidMinutes but accepts
  // leg.bufferMin unchecked (resolveBuffer in leaveby.ts). A negative
  // bufferMin makes leadMin negative, so the returned leaveByMin lands
  // AFTER the item's start: startMin 600, travelMin 20, bufferMin -30
  // gives leadMin ceil(20 + -30) = -10 and leaveByMin 610.
  it('probe: a negative leg bufferMin must not push leave by past the start', () => {
    const probe = item({ id: 'probe', kind: 'anchor', title: 'Probe', startMin: 600, endMin: 660 });
    const r = computeLeaveBy(probe, { travelMin: 20, bufferMin: -30 }, { nowMin: 0, nowUtcMs: BASE_UTC_MS });
    expect(r.status).not.toBe('unknown');
    expect(r.leaveByMin).not.toBeNull();
    expect(r.leaveByMin as number).toBeLessThanOrEqual(600);
  });
});

describe('invariant: reflow output has no item overlapping a booking', () => {
  it('holds over randomized booking clear days', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = mulberry32(seed);
      const items = genBookingClear(rng);
      const delay = pick(rng, [1, 15, 45, 90, 240] as readonly number[]);
      const now = randInt(rng, 0, 1500);
      const ctx = 'seed ' + seed + ' delay ' + delay + ' now ' + now + ' items ' + JSON.stringify(items);
      const activeBookings = (list: Item[]) =>
        list.filter((i) => i.kind === 'booking' && i.startMin !== null && i.status !== 'dropped');
      // Generator sanity: the input itself is booking clear.
      for (const b of activeBookings(items)) {
        for (const x of items) {
          if (x.id === b.id || x.startMin === null || x.status === 'dropped') continue;
          expect(occOverlaps(x.startMin, x.endMin, b.startMin as number, b.endMin), ctx + ' input').toBe(false);
        }
      }
      const r = reflowDay(day, items, delay, now, reflowOpts());
      for (const b of activeBookings(r.items)) {
        for (const x of r.items) {
          if (x.id === b.id || x.startMin === null || x.status === 'dropped') continue;
          expect(
            occOverlaps(x.startMin, x.endMin, b.startMin as number, b.endMin),
            ctx + ' output item ' + x.id + ' vs booking ' + b.id,
          ).toBe(false);
        }
      }
    }
  });
});
