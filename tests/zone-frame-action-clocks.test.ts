import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  resolveBranch,
  swapBranchResolution,
  type BranchResolution,
} from '../src/core/branches';
import { firstBranchPrompt } from '../src/core/branch-decisions';
import type { HourlyForecastSnapshot } from '../src/core/forecast';
import {
  evaluatePivot,
  initialPivotState,
  pivotSides,
  pivotUndoGate,
  resolvePivotNow,
} from '../src/core/pivot';
import { buildRecapMoney } from '../src/core/recap';
import { utcToLocalInZone } from '../src/core/tz';
import type { Branch, Day, Item } from '../src/core/types';
import { dayZoneFor } from '../src/ui/journey';

// Regression tests for fix/zone-frame-action-clocks (code pass 2,
// slice 40, GPT 8): the branch, pivot, and recap clocks in
// src/ui/app.ts read the current date and minute in the device frame
// (todayIso() / nowMinutes()), while the windows they are judged
// against are stated in the target day's own local times. A traveler
// whose device still sits in another zone got start gates, a pivot
// evaluation, an undo gate, and a spent so far figure read against
// the wrong clock. The fix computes the date and minute in the
// target day's zone via dayZoneFor and utcToLocalInZone wherever a
// day's own times drive the decision, keeping the device frame only
// as the no zone fallback, matching renderToday's own policy.
//
// The four call sites live inside dayCard and renderToday, which
// this suite cannot mount in full (no DOM pattern for a full Today
// render), so the wiring is pinned at the source segment (the
// app-shell-defects precedent), and the observable contract is
// exercised through the real core functions the call sites feed:
// each gate below is shown to decide differently on the two frames'
// readings of one fixed instant, and the fixed call sites pass the
// day zone reading. All data fictional.
//
// The fixed instant: 2027-06-11T17:30:00Z. In Lisbon (the day's
// place) that is 18:30 on 2027-06-11; on a device still in New York
// it is 13:30 the same date. The device frame below is that New York
// reading, computed through the same conversion the device frame
// performs implicitly.

const INSTANT = new Date('2027-06-11T17:30:00.000Z');
const INSTANT_ISO = '2027-06-11T17:30:00.000Z';
const AT = '2027-01-01T00:00:00.000Z';

const LISBON_DAY: Day = {
  id: 'day_2',
  tripId: 'trip_1',
  date: '2027-06-11',
  title: 'Lisbon',
  note: '',
};

const zone = dayZoneFor(LISBON_DAY, [], ['Lisbon']);
const zoneLocal = zone ? utcToLocalInZone(zone, INSTANT) : null;
const deviceLocal = utcToLocalInZone('America/New_York', INSTANT);

describe('the two frames over one fixed instant', () => {
  it('resolves the day zone from the day place', () => {
    expect(zone).toBe('Europe/Lisbon');
  });

  it('reads the instant as 18:30 on the day in the day zone', () => {
    expect(zoneLocal).not.toBeNull();
    expect(zoneLocal?.dateIso).toBe('2027-06-11');
    expect(zoneLocal?.minutes).toBe(18 * 60 + 30);
  });

  it('reads the same instant as 13:30 in the device frame', () => {
    expect(deviceLocal).not.toBeNull();
    expect(deviceLocal?.dateIso).toBe('2027-06-11');
    expect(deviceLocal?.minutes).toBe(13 * 60 + 30);
  });

  it('leaves a placeless day zoneless, so the device frame fallback stands', () => {
    const bare: Day = { ...LISBON_DAY, id: 'day_x', title: 'Nowhereville' };
    expect(dayZoneFor(bare, [])).toBeNull();
  });
});

// ------------------------------------------------------------------
// The recap prompt and the tomorrow swap: start gates over the
// restored member set of a resolved branch on tomorrow's day.
// ------------------------------------------------------------------

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind'>): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_2',
    title: over.id,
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
    visibility: 'private',
    createdAtISO: AT,
    ...over,
  };
}

const BR = 'br_eve';

function branch(over: Partial<Branch> = {}): Branch {
  return {
    id: BR,
    tripId: 'trip_1',
    dayId: 'day_2',
    label: 'Evening plan',
    scope: 'evening',
    options: [
      { id: 'opt_fado', label: 'Fado night' },
      { id: 'opt_early', label: 'Early night' },
    ],
    selectedOptionId: null,
    createdBy: 'u1',
    ...over,
  };
}

const branchItems: Item[] = [
  item({ id: 'fado_dinner', kind: 'anchor', startMin: 1200, endMin: 1320, sortOrder: 2, branchId: BR, branchOptionId: 'opt_fado' }),
  item({ id: 'sunset', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 4, branchId: BR, branchOptionId: 'opt_early' }),
  item({ id: 'pastry', kind: 'bench', durationMin: 30, sortOrder: 6, branchId: BR, branchOptionId: 'opt_early' }),
];

function applyResolution(
  b: Branch,
  items: Item[],
  resolution: BranchResolution,
): { branch: Branch; items: Item[] } {
  const patches = new Map(resolution.itemPatches.map((p) => [p.itemId, p.changes]));
  return {
    branch: { ...b, selectedOptionId: resolution.branchPatch.changes.selectedOptionId },
    items: items.map((i) => (patches.has(i.id) ? { ...i, ...patches.get(i.id) } : i)),
  };
}

const resolved = resolveBranch(branch(), 'opt_fado', branchItems, [], { atISO: AT });
const after = applyResolution(branch(), branchItems, resolved);
// The restored member set starts at 1080 (the sunset, 6:00 PM Lisbon
// time): the zone reading of the instant (1110) is past it, the
// device reading (810) is well before it.

describe('the recap prompt start gate reads the target day zone', () => {
  it('refuses on the zone reading: the restored plan has already started', () => {
    const prompt = firstBranchPrompt(LISBON_DAY, [after.branch], after.items, {
      dateISO: zoneLocal!.dateIso,
      min: zoneLocal!.minutes,
    }, resolved.undo)!;
    expect(prompt).not.toBeNull();
    expect(prompt.branchStartMin).toBe(1080);
    expect(prompt.reversible).toBe(false);
    expect(prompt.refusalReason).toContain('already started');
  });

  it('would still offer the swap on the device reading of the same instant', () => {
    const prompt = firstBranchPrompt(LISBON_DAY, [after.branch], after.items, {
      dateISO: deviceLocal!.dateIso,
      min: deviceLocal!.minutes,
    }, resolved.undo)!;
    expect(prompt).not.toBeNull();
    expect(prompt.reversible).toBe(true);
  });
});

describe('the tomorrow swap start gate reads the target day zone', () => {
  it('refuses on the zone reading, agreeing with the prompt', () => {
    const swap = swapBranchResolution(LISBON_DAY, after.branch, 'opt_early', after.items, [], resolved.undo, {
      nowDateISO: zoneLocal!.dateIso,
      nowMin: zoneLocal!.minutes,
      atISO: INSTANT_ISO,
    });
    expect(swap.ok).toBe(false);
  });

  it('would allow the swap on the device reading of the same instant', () => {
    const swap = swapBranchResolution(LISBON_DAY, after.branch, 'opt_early', after.items, [], resolved.undo, {
      nowDateISO: deviceLocal!.dateIso,
      nowMin: deviceLocal!.minutes,
      atISO: INSTANT_ISO,
    });
    expect(swap.ok).toBe(true);
  });
});

// ------------------------------------------------------------------
// The day card's pivot: evaluation and undo gate over the fork's
// window, stated in the day's local times (the fork starts 14:00).
// ------------------------------------------------------------------

const FORK_DAY: Day = {
  id: 'day_1',
  tripId: 'trip_1',
  date: '2027-06-11',
  title: 'Lisbon',
  note: '',
};

function forkItem(over: Partial<Item> & Pick<Item, 'id' | 'title'>): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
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
    visibility: 'private',
    createdAtISO: AT,
    ...over,
  };
}

const FORK_ITEMS: Item[] = [
  forkItem({
    id: 'walk',
    title: 'Old town walk',
    startMin: 840,
    endMin: 960,
    branchId: 'fork',
    branchOptionId: 'opt-walk',
    conditions: { weather: 'dry' },
  }),
  forkItem({
    id: 'museum',
    title: 'Maritime museum',
    kind: 'bench',
    startMin: 840,
    endMin: 960,
    branchId: 'fork',
    branchOptionId: 'opt-museum',
    conditions: { weather: 'rain' },
  }),
];

const FORK_BRANCH: Branch = {
  id: 'fork',
  tripId: 'trip_1',
  dayId: 'day_1',
  label: 'Good weather or rain',
  scope: 'day',
  options: [
    { id: 'opt-walk', label: 'Walk the old town' },
    { id: 'opt-museum', label: 'Maritime museum' },
  ],
  selectedOptionId: null,
  createdBy: 'u1',
};

const FORK_SIDES = pivotSides(FORK_BRANCH, FORK_ITEMS)!;

const UNSETTLED: HourlyForecastSnapshot = {
  date: FORK_DAY.date,
  place: 'Lisbon',
  fetchedAtISO: '2027-06-11T17:00:00.000Z',
  hours: [
    { startMin: 840, probability: 0.45 },
    { startMin: 900, probability: 0.5 },
  ],
};

describe('the day card pivot evaluation reads the day zone', () => {
  it('expires the undecided fork on the zone reading: its start has passed', () => {
    const out = evaluatePivot({
      day: FORK_DAY,
      branch: FORK_BRANCH,
      items: FORK_ITEMS,
      sides: FORK_SIDES,
      state: initialPivotState(FORK_BRANCH, FORK_SIDES),
      snapshots: [UNSETTLED],
      latestFetch: 'ok',
      nowDateISO: zoneLocal!.dateIso,
      nowMin: zoneLocal!.minutes,
      nowISO: INSTANT_ISO,
    });
    expect(out.decision.kind).toBe('expire');
  });

  it('does not expire it on the device reading of the same instant', () => {
    const out = evaluatePivot({
      day: FORK_DAY,
      branch: FORK_BRANCH,
      items: FORK_ITEMS,
      sides: FORK_SIDES,
      state: initialPivotState(FORK_BRANCH, FORK_SIDES),
      snapshots: [UNSETTLED],
      latestFetch: 'ok',
      nowDateISO: deviceLocal!.dateIso,
      nowMin: deviceLocal!.minutes,
      nowISO: INSTANT_ISO,
    });
    expect(out.decision.kind).not.toBe('expire');
  });
});

describe('the day card pivot undo gate reads the day zone', () => {
  const resolvedState = resolvePivotNow(
    initialPivotState(FORK_BRANCH, FORK_SIDES),
    'opt-museum',
    'forecast',
    '2027-06-11T12:00:00.000Z',
    800,
  );
  const chosen: Branch = { ...FORK_BRANCH, selectedOptionId: 'opt-museum' };

  it('closes once the fork has started on the zone reading', () => {
    const gate = pivotUndoGate({
      state: resolvedState,
      day: FORK_DAY,
      branch: chosen,
      items: FORK_ITEMS,
      sides: FORK_SIDES,
      nowDateISO: zoneLocal!.dateIso,
      nowMin: zoneLocal!.minutes,
    });
    expect(gate.available).toBe(false);
    expect(gate.reason).toContain('plan has started');
  });

  it('stays open on the device reading of the same instant', () => {
    const gate = pivotUndoGate({
      state: resolvedState,
      day: FORK_DAY,
      branch: chosen,
      items: FORK_ITEMS,
      sides: FORK_SIDES,
      nowDateISO: deviceLocal!.dateIso,
      nowMin: deviceLocal!.minutes,
    });
    expect(gate.available).toBe(true);
    expect(gate.deadlineMin).toBe(840);
  });
});

// ------------------------------------------------------------------
// The recap money: spent so far counts an item once its time has
// come in the day's own times.
// ------------------------------------------------------------------

describe('the recap money clock reads the day zone', () => {
  const tour = item({
    id: 'tour',
    kind: 'anchor',
    dayId: 'day_2',
    startMin: 1000,
    endMin: 1080,
    costAmount: 50,
    costCurrency: 'EUR',
  });

  it('counts the 16:40 tour as spent at 18:30 Lisbon time', () => {
    const money = buildRecapMoney({
      day: LISBON_DAY,
      items: [tour],
      nowMin: zoneLocal!.minutes,
      tomorrowDay: null,
      tomorrowItems: [],
    });
    expect(money.spentToday.totals).toEqual([{ currency: 'EUR', amount: 50, itemCount: 1 }]);
  });

  it('does not count it yet on the device reading of the same instant', () => {
    const money = buildRecapMoney({
      day: LISBON_DAY,
      items: [tour],
      nowMin: deviceLocal!.minutes,
      tomorrowDay: null,
      tomorrowItems: [],
    });
    expect(money.spentToday.totals).toEqual([]);
  });
});

// ------------------------------------------------------------------
// Source pins: the four call sites in src/ui/app.ts.
// ------------------------------------------------------------------

describe('zone frame wiring in src/ui/app.ts (pinned at the source)', () => {
  const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');

  it('dayCard derives its clock in the day zone, device frame as fallback only', () => {
    const start = appSource.indexOf('private async dayCard(');
    const end = appSource.indexOf('private async ensureReadiness', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const segment = appSource.slice(start, end);
    expect(segment).toContain('const cardDayZone = dayZoneFor(day, items, trip.destinations);');
    expect(segment).toContain('const nowDate = cardPlaceLocal ? cardPlaceLocal.dateIso : todayIso();');
    expect(segment).toContain('const nowMin = cardPlaceLocal ? cardPlaceLocal.minutes : nowMinutes();');
    expect(segment).not.toContain('const nowDate = todayIso();');
  });

  it('swapTomorrowBranch derives its clock in the target day zone', () => {
    const start = appSource.indexOf('const swapTomorrowBranch = ');
    const end = appSource.indexOf('// Recap money reconciliation', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const segment = appSource.slice(start, end);
    expect(segment).toContain('const swapDayZone = dayZoneFor(targetDay, freshItems, trip.destinations);');
    expect(segment).toContain('nowDateISO: swapNowDateISO,');
    expect(segment).toContain('nowMin: swapNowMin,');
    expect(segment).not.toContain('nowDateISO: todayIso(),');
  });

  it('buildRecapMoney takes the zone correct now renderToday derived', () => {
    const start = appSource.indexOf('const recapMoney = buildRecapMoney({');
    const end = appSource.indexOf('});', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const segment = appSource.slice(start, end);
    expect(segment).toContain('nowMin: now,');
    expect(segment).not.toContain('nowMin: nowMinutes(),');
  });

  it('firstBranchPrompt derives its clock in the target day zone', () => {
    const start = appSource.indexOf("// Tomorrow's first decision");
    const end = appSource.indexOf('const storedUndo =', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const segment = appSource.slice(start, end);
    expect(segment).toContain('dayZoneFor(nextDay, nextItems, trip.destinations)');
    expect(segment).toContain('dateISO: promptDateISO,');
    expect(segment).toContain('min: promptMin,');
    expect(segment).not.toContain('dateISO: todayIso(),');
  });
});
