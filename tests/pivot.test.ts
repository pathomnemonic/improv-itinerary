// The weather pivot: sides, the day's one pivot, the forecast
// assessment (thresholds, settling, staleness), the evaluation
// loop (trigger, deferral, expiry), the state machine, and the
// undo gate. The binding rules under test: a forecast never auto
// resolves while it is unsettled, and a settled read takes two
// agreeing updates at least fifteen minutes apart.

import {
  assessPivotForecast,
  dayPivotBranch,
  derivePivotState,
  evaluatePivot,
  expirePivot,
  flipPivot,
  initialPivotState,
  isPivotBranch,
  pivotSides,
  pivotUndoGate,
  pivotWeatherWarning,
  pivotWindow,
  markPivotResolutionSeen,
  beginPivotResolution,
  finishPivotResolution,
  resolvePivotNow,
  type PivotState,
} from '../src/core/pivot';
import type { HourlyForecastSnapshot } from '../src/core/forecast';
import type { Branch, Day, Item } from '../src/core/types';
import { it as test } from 'vitest';
import assert from 'node:assert/strict';

const DAY: Day = {
  id: 'day1',
  tripId: 'trip1',
  date: '2027-05-15',
  title: 'Reykjavik',
  note: '',
};

function item(partial: Partial<Item> & Pick<Item, 'id' | 'title'>): Item {
  return {
    tripId: 'trip1',
    dayId: 'day1',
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
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...partial,
  };
}

const WALK = item({
  id: 'walk',
  title: 'Old town walk',
  startMin: 840,
  endMin: 960,
  branchId: 'fork',
  branchOptionId: 'opt-walk',
  conditions: { weather: 'dry' },
});
const MUSEUM = item({
  id: 'museum',
  title: 'Maritime museum',
  kind: 'bench',
  startMin: 840,
  endMin: 960,
  branchId: 'fork',
  branchOptionId: 'opt-museum',
  conditions: { weather: 'rain' },
});
const ITEMS = [WALK, MUSEUM];

const BRANCH: Branch = {
  id: 'fork',
  tripId: 'trip1',
  dayId: 'day1',
  label: 'Good weather or rain',
  options: [
    { id: 'opt-walk', label: 'Walk the old town' },
    { id: 'opt-museum', label: 'Maritime museum' },
  ],
  scope: 'day',
  selectedOptionId: null,
  createdBy: 'u1',
};

const SIDES = pivotSides(BRANCH, ITEMS)!;

function snapshot(
  fetchedAtISO: string,
  probs: [number, number | null][],
): HourlyForecastSnapshot {
  return {
    date: DAY.date,
    place: 'Reykjavik',
    fetchedAtISO,
    hours: probs
      .filter(([, probability]) => probability !== null)
      .map(([startMin, probability]) => ({ startMin, probability: probability as number })),
  };
}

const DRY_AT = (iso: string) => snapshot(iso, [[840, 0.1], [900, 0.2]]);
const WET_AT = (iso: string) => snapshot(iso, [[840, 0.2], [900, 0.7]]);
const UNSETTLED_AT = (iso: string) => snapshot(iso, [[840, 0.45], [900, 0.5]]);

test('pivot sides: dry evidence against rain evidence, either order', () => {
  assert.equal(SIDES.dryOptionId, 'opt-walk');
  assert.equal(SIDES.wetOptionId, 'opt-museum');
  const swapped: Branch = {
    ...BRANCH,
    options: [BRANCH.options[1]!, BRANCH.options[0]!],
  };
  const sides2 = pivotSides(swapped, ITEMS)!;
  assert.equal(sides2.dryOptionId, 'opt-walk');
  assert.equal(sides2.wetOptionId, 'opt-museum');
  assert.equal(isPivotBranch(BRANCH, ITEMS), true);
});

test('pivot sides: not a pivot without opposite weather evidence', () => {
  const three: Branch = {
    ...BRANCH,
    options: [...BRANCH.options, { id: 'opt-cafe', label: 'Cafe' }],
  };
  assert.equal(pivotSides(three, ITEMS), null);
  const noEvidence = [WALK, { ...MUSEUM, conditions: null }];
  assert.equal(pivotSides(BRANCH, noEvidence), null);
  const sameSide = [
    WALK,
    { ...MUSEUM, conditions: { weather: 'dry' } as Item['conditions'] },
  ];
  assert.equal(pivotSides(BRANCH, sameSide), null);
});

test('one pivot per day: the first qualifying branch wins', () => {
  const walk2 = item({
    id: 'hike',
    title: 'Hill hike',
    startMin: 1080,
    endMin: 1200,
    branchId: 'fork2',
    branchOptionId: 'opt-hike',
    conditions: { weather: 'dry' },
  });
  const gallery = item({
    id: 'gallery',
    title: 'Gallery visit',
    kind: 'bench',
    startMin: 1080,
    endMin: 1200,
    branchId: 'fork2',
    branchOptionId: 'opt-gallery',
    conditions: { weather: 'rain' },
  });
  const other: Branch = {
    ...BRANCH,
    id: 'fork2',
    options: [
      { id: 'opt-hike', label: 'Hill hike' },
      { id: 'opt-gallery', label: 'Gallery visit' },
    ],
  };
  const all = [...ITEMS, walk2, gallery];
  assert.equal(dayPivotBranch([other, BRANCH], all)?.id, 'fork2');
  assert.equal(dayPivotBranch([BRANCH, other], all)?.id, 'fork');
  assert.equal(dayPivotBranch([BRANCH], ITEMS)?.id, 'fork');
  assert.equal(dayPivotBranch([], ITEMS), null);
});

test('pivot window: the dry side span the forecast is judged over', () => {
  const w = pivotWindow(BRANCH, ITEMS, SIDES)!;
  assert.equal(w.startMin, 840);
  assert.equal(w.endMin, 960);
});

test('assessment: dry, wet, and unsettled bands', () => {
  const dry = assessPivotForecast([DRY_AT('2027-05-15T10:00:00Z')], 840, 960, '2027-05-15T10:30:00Z');
  assert.equal(dry.recommendation, 'dry');
  const wet = assessPivotForecast([WET_AT('2027-05-15T10:00:00Z')], 840, 960, '2027-05-15T10:30:00Z');
  assert.equal(wet.recommendation, 'wet');
  const unsettled = assessPivotForecast(
    [UNSETTLED_AT('2027-05-15T10:00:00Z')],
    840,
    960,
    '2027-05-15T10:30:00Z',
  );
  assert.equal(unsettled.recommendation, 'unsettled');
  // One hour above the dry line is enough to unsettle.
  const mixed = assessPivotForecast(
    [snapshot('2027-05-15T10:00:00Z', [[840, 0.1], [900, 0.31]])],
    840,
    960,
    '2027-05-15T10:30:00Z',
  );
  assert.equal(mixed.recommendation, 'unsettled');
});

test('assessment: settling needs two agreeing updates fifteen minutes apart', () => {
  const one = assessPivotForecast([WET_AT('2027-05-15T10:00:00Z')], 840, 960, '2027-05-15T10:30:00Z');
  assert.equal(one.settled, false);
  const close = assessPivotForecast(
    [WET_AT('2027-05-15T10:00:00Z'), WET_AT('2027-05-15T10:10:00Z')],
    840,
    960,
    '2027-05-15T10:30:00Z',
  );
  assert.equal(close.settled, false);
  const apart = assessPivotForecast(
    [WET_AT('2027-05-15T10:00:00Z'), WET_AT('2027-05-15T10:20:00Z')],
    840,
    960,
    '2027-05-15T10:30:00Z',
  );
  assert.equal(apart.settled, true);
  assert.equal(apart.recommendation, 'wet');
  const disagree = assessPivotForecast(
    [WET_AT('2027-05-15T10:00:00Z'), DRY_AT('2027-05-15T10:20:00Z')],
    840,
    960,
    '2027-05-15T10:30:00Z',
  );
  assert.equal(disagree.settled, false);
});

test('assessment: a stale or missing forecast is unknown, never a guess', () => {
  const stale = assessPivotForecast([DRY_AT('2027-05-15T08:00:00Z')], 840, 960, '2027-05-15T10:30:00Z');
  assert.equal(stale.recommendation, 'unknown');
  assert.equal(stale.unknownReason, 'out-of-date');
  const none = assessPivotForecast([], 840, 960, '2027-05-15T10:30:00Z');
  assert.equal(none.recommendation, 'unknown');
  assert.equal(none.unknownReason, 'none-available');
});

function evaluateAt(
  state: PivotState,
  snapshots: HourlyForecastSnapshot[],
  nowMin: number,
  latestFetch: 'ok' | 'failed' | 'none' = 'ok',
) {
  const hh = String(Math.floor(nowMin / 60)).padStart(2, '0');
  const mm = String(nowMin % 60).padStart(2, '0');
  return evaluatePivot({
    day: DAY,
    branch: BRANCH,
    items: ITEMS,
    sides: SIDES,
    state,
    snapshots,
    latestFetch,
    nowDateISO: DAY.date,
    nowMin,
    nowISO: '2027-05-15T' + hh + ':' + mm + ':00Z',
  });
}

test('evaluation: waits before the trigger even when settled', () => {
  const out = evaluateAt(
    initialPivotState(BRANCH, SIDES),
    [WET_AT('2027-05-15T11:00:00Z'), WET_AT('2027-05-15T11:20:00Z')],
    700,
  );
  assert.equal(out.decision.kind, 'none');
});

test('evaluation: a settled forecast resolves at the trigger', () => {
  const out = evaluateAt(
    initialPivotState(BRANCH, SIDES),
    [WET_AT('2027-05-15T12:00:00Z'), WET_AT('2027-05-15T12:20:00Z')],
    755,
  );
  assert.deepEqual(out.decision, { kind: 'resolve', optionId: 'opt-museum', source: 'forecast' });
  const dry = evaluateAt(
    initialPivotState(BRANCH, SIDES),
    [DRY_AT('2027-05-15T12:00:00Z'), DRY_AT('2027-05-15T12:20:00Z')],
    755,
  );
  assert.deepEqual(dry.decision, { kind: 'resolve', optionId: 'opt-walk', source: 'forecast' });
});

test('evaluation: unsettled at the trigger defers in fifteen minute steps', () => {
  const out = evaluateAt(initialPivotState(BRANCH, SIDES), [UNSETTLED_AT('2027-05-15T12:20:00Z')], 755);
  assert.equal(out.decision.kind, 'defer');
  if (out.decision.kind === 'defer') assert.equal(out.decision.untilMin, 770);
  // Inside the deferral the evaluation waits quietly.
  const during = evaluateAt(out.state, [UNSETTLED_AT('2027-05-15T12:20:00Z')], 760);
  assert.equal(during.decision.kind, 'none');
  // A single (unsettled) read defers too: never resolve on one look.
  const single = evaluateAt(initialPivotState(BRANCH, SIDES), [WET_AT('2027-05-15T12:20:00Z')], 755);
  assert.equal(single.decision.kind, 'defer');
});

test('evaluation: unsettled at the start expires instead of choosing', () => {
  const out = evaluateAt(initialPivotState(BRANCH, SIDES), [UNSETTLED_AT('2027-05-15T13:30:00Z')], 840);
  assert.equal(out.decision.kind, 'expire');
  // The deferral cap is the start: deferring from 835 lands at 840.
  const late = evaluateAt(initialPivotState(BRANCH, SIDES), [UNSETTLED_AT('2027-05-15T13:30:00Z')], 835);
  assert.equal(late.decision.kind, 'defer');
  if (late.decision.kind === 'defer') assert.equal(late.decision.untilMin, 840);
});

test('evaluation: settled at the start still resolves', () => {
  const out = evaluateAt(
    initialPivotState(BRANCH, SIDES),
    [DRY_AT('2027-05-15T13:20:00Z'), DRY_AT('2027-05-15T13:45:00Z')],
    845,
  );
  assert.deepEqual(out.decision, { kind: 'resolve', optionId: 'opt-walk', source: 'forecast' });
});

test('evaluation: failed fetches count toward the weather warning', () => {
  let state = initialPivotState(BRANCH, SIDES);
  state = evaluateAt(state, [], 600, 'failed').state;
  assert.equal(pivotWeatherWarning(state), null);
  state = evaluateAt(state, [], 610, 'failed').state;
  assert.equal(
    pivotWeatherWarning(state),
    'Weather data unavailable — you may want to pick manually.',
  );
  state = evaluateAt(state, [], 620, 'ok').state;
  assert.equal(state.forecastFailures, 0);
});

test('state machine: flip swaps the front without choosing', () => {
  let state = initialPivotState(BRANCH, SIDES);
  assert.equal(state.phase, 'front');
  assert.equal(state.frontOptionId, 'opt-walk');
  state = flipPivot(state, BRANCH);
  assert.equal(state.phase, 'alternate');
  assert.equal(state.frontOptionId, 'opt-museum');
  state = flipPivot(state, BRANCH);
  assert.equal(state.phase, 'front');
  const resolved = resolvePivotNow(state, 'opt-walk', 'traveler', '2027-05-15T12:00:00Z', 720);
  assert.equal(flipPivot(resolved, BRANCH), resolved);
});

test('state machine: begin and finish resolution, and expiry', () => {
  const open = initialPivotState(BRANCH, SIDES);
  const resolving = beginPivotResolution(open, 'opt-museum', 'forecast');
  assert.equal(resolving.phase, 'resolving');
  assert.equal(resolving.pendingOptionId, 'opt-museum');
  const done = finishPivotResolution(resolving, '2027-05-15T12:05:00Z', 725);
  assert.equal(done.phase, 'resolved');
  assert.equal(done.resolvedOptionId, 'opt-museum');
  assert.equal(done.resolutionSource, 'forecast');
  assert.equal(expirePivot(open).phase, 'expired');
  // A manual pick after expiry still lands.
  const picked = resolvePivotNow(expirePivot(open), 'opt-walk', 'traveler', '2027-05-15T14:05:00Z', 845);
  assert.equal(picked.phase, 'resolved');
  assert.equal(picked.resolvedOptionId, 'opt-walk');
});

test('derive: a branch already chosen reads resolved with no undo offered', () => {
  const chosen: Branch = { ...BRANCH, selectedOptionId: 'opt-museum' };
  const state = derivePivotState(chosen, SIDES, null);
  assert.equal(state.phase, 'resolved');
  assert.equal(state.resolvedOptionId, 'opt-museum');
  const gate = pivotUndoGate({
    state,
    day: DAY,
    branch: chosen,
    items: ITEMS,
    sides: SIDES,
    nowDateISO: DAY.date,
    nowMin: 845,
  });
  assert.equal(gate.available, false);
});

test('undo gate: fifteen minutes from first presentation, capped at the fork start', () => {
  // Presented at the resolution moment: the window runs 800 to 815.
  const resolved = markPivotResolutionSeen(
    resolvePivotNow(
      initialPivotState(BRANCH, SIDES),
      'opt-museum',
      'forecast',
      '2027-05-15T12:00:00Z',
      800,
    ),
    800,
  );
  const at = (nowMin: number) =>
    pivotUndoGate({
      state: resolved,
      day: DAY,
      branch: { ...BRANCH, selectedOptionId: 'opt-museum' },
      items: ITEMS,
      sides: SIDES,
      nowDateISO: DAY.date,
      nowMin,
    });
  assert.equal(at(810).available, true);
  assert.equal(at(814).available, true);
  assert.equal(at(815).available, false);
  assert.match(at(815).reason ?? '', /15 minutes/);
  // Resolved five minutes before the fork: the start caps the gate.
  const lateResolved = { ...resolved, resolvedAtDayMin: 835, undoSeenAtDayMin: 835 };
  const gate = pivotUndoGate({
    state: lateResolved,
    day: DAY,
    branch: { ...BRANCH, selectedOptionId: 'opt-museum' },
    items: ITEMS,
    sides: SIDES,
    nowDateISO: DAY.date,
    nowMin: 845,
  });
  assert.equal(gate.available, false);
  assert.match(gate.reason ?? '', /started/);
});

test('undo gate: an untimed fork never presented still closes 15 minutes after resolution', () => {
  // Pass 3 slice 03 finding 11: with no timed member the fork has
  // no start to close the gate, so an unseen resolution was
  // undoable indefinitely. The fallback deadline is the undo
  // window from the resolution moment.
  const untimed = [
    item({
      id: 'stroll',
      title: 'Old town stroll',
      branchId: 'fork',
      branchOptionId: 'opt-walk',
      conditions: { weather: 'dry' },
    }),
    item({
      id: 'gallery',
      title: 'Harbor gallery',
      kind: 'bench',
      branchId: 'fork',
      branchOptionId: 'opt-museum',
      conditions: { weather: 'rain' },
    }),
  ];
  const resolved = resolvePivotNow(
    initialPivotState(BRANCH, SIDES),
    'opt-museum',
    'forecast',
    '2027-05-15T12:00:00Z',
    800,
  );
  const gate = (nowDateISO: string, nowMin: number) =>
    pivotUndoGate({
      state: resolved,
      day: DAY,
      branch: { ...BRANCH, selectedOptionId: 'opt-museum' },
      items: untimed,
      sides: SIDES,
      nowDateISO,
      nowMin,
    });
  assert.equal(gate(DAY.date, 810).available, true);
  assert.equal(gate(DAY.date, 810).deadlineMin, 815);
  assert.equal(gate(DAY.date, 815).available, false);
  assert.match(gate(DAY.date, 815).reason ?? '', /15 minutes/);
  // Days later the gate is still closed, not open-ended.
  assert.equal(gate('2027-05-17', 800).available, false);
});

// ---------------------------------------------------------------------------
// Slice 3 fix pins (code pass round 1, slice 3 record, verified
// claims 1, 3, and 6)
// ---------------------------------------------------------------------------

test('pivot window: a dry item with a start and duration but no end extends the window', () => {
  // A three hour hike stored as start plus duration, beside a
  // shorter timed stroll: the window must cover the whole hike,
  // not close at the stroll's end (record claim 1).
  const stroll = item({
    id: 'stroll',
    title: 'Harbor stroll',
    startMin: 840,
    endMin: 900,
    branchId: 'fork',
    branchOptionId: 'opt-walk',
    conditions: { weather: 'dry' },
  });
  const hike = item({
    id: 'hike',
    title: 'Ridge hike',
    startMin: 840,
    endMin: null,
    durationMin: 180,
    branchId: 'fork',
    branchOptionId: 'opt-walk',
    conditions: { weather: 'dry' },
  });
  const w = pivotWindow(BRANCH, [stroll, hike, MUSEUM], SIDES)!;
  assert.equal(w.startMin, 840);
  assert.equal(w.endMin, 1020);
});

test('pivot window: no stored end and no stored duration falls back to the default duration', () => {
  const stroll = item({
    id: 'stroll',
    title: 'Harbor stroll',
    startMin: 840,
    endMin: 900,
    branchId: 'fork',
    branchOptionId: 'opt-walk',
    conditions: { weather: 'dry' },
  });
  const viewpoint = item({
    id: 'viewpoint',
    title: 'Viewpoint',
    startMin: 900,
    endMin: null,
    durationMin: null,
    branchId: 'fork',
    branchOptionId: 'opt-walk',
    conditions: { weather: 'dry' },
  });
  const w = pivotWindow(BRANCH, [stroll, viewpoint, MUSEUM], SIDES)!;
  assert.equal(w.startMin, 840);
  assert.equal(w.endMin, 960);
});

test('pivot window: a stored end wins over a stored duration', () => {
  const walk = item({
    id: 'walk2',
    title: 'Old town walk',
    startMin: 840,
    endMin: 900,
    durationMin: 300,
    branchId: 'fork',
    branchOptionId: 'opt-walk',
    conditions: { weather: 'dry' },
  });
  const w = pivotWindow(BRANCH, [walk, MUSEUM], SIDES)!;
  assert.equal(w.startMin, 840);
  assert.equal(w.endMin, 900);
});

test('assessment: an intervening disagreement breaks settling (record claim 3)', () => {
  // The panel's worked example: dry at 10:00, wet at 10:15, dry at
  // 10:30 reads dry but NOT settled; the 10:00 agreement cannot be
  // cherry picked across the 10:15 disagreement.
  const flip = assessPivotForecast(
    [
      DRY_AT('2027-05-15T10:00:00Z'),
      WET_AT('2027-05-15T10:15:00Z'),
      DRY_AT('2027-05-15T10:30:00Z'),
    ],
    840,
    960,
    '2027-05-15T10:35:00Z',
  );
  assert.equal(flip.recommendation, 'dry');
  assert.equal(flip.settled, false);
  // An intervening 'unsettled' read breaks the run the same way.
  const wobble = assessPivotForecast(
    [
      DRY_AT('2027-05-15T10:00:00Z'),
      UNSETTLED_AT('2027-05-15T10:15:00Z'),
      DRY_AT('2027-05-15T10:30:00Z'),
    ],
    840,
    960,
    '2027-05-15T10:35:00Z',
  );
  assert.equal(wobble.settled, false);
  // A clean agreeing run AFTER the last disagreement settles: the
  // pair 10:30 and 10:50 is unbroken and 20 minutes apart.
  const recovered = assessPivotForecast(
    [
      DRY_AT('2027-05-15T10:00:00Z'),
      WET_AT('2027-05-15T10:15:00Z'),
      DRY_AT('2027-05-15T10:30:00Z'),
      DRY_AT('2027-05-15T10:50:00Z'),
    ],
    840,
    960,
    '2027-05-15T10:55:00Z',
  );
  assert.equal(recovered.recommendation, 'dry');
  assert.equal(recovered.settled, true);
});

test('evaluation: a forecast that flipped inside the window defers instead of resolving', () => {
  const out = evaluateAt(
    initialPivotState(BRANCH, SIDES),
    [
      DRY_AT('2027-05-15T12:00:00Z'),
      WET_AT('2027-05-15T12:15:00Z'),
      DRY_AT('2027-05-15T12:30:00Z'),
    ],
    755,
  );
  assert.equal(out.assessment.recommendation, 'dry');
  assert.equal(out.assessment.settled, false);
  assert.equal(out.decision.kind, 'defer');
});

test('undo gate: an unseen resolution keeps its window until the fork start (record claim 6)', () => {
  // Resolved at 800 but never presented (the phone slept): at 830,
  // past the old wall clock deadline of 815, the window has not
  // started and the gate is still open, with the fork's start as
  // its deadline. Once the start passes, the gate closes.
  const resolved = resolvePivotNow(
    initialPivotState(BRANCH, SIDES),
    'opt-museum',
    'forecast',
    '2027-05-15T12:00:00Z',
    800,
  );
  assert.equal(resolved.undoSeenAtDayMin, null);
  const at = (nowMin: number, state: PivotState = resolved) =>
    pivotUndoGate({
      state,
      day: DAY,
      branch: { ...BRANCH, selectedOptionId: 'opt-museum' },
      items: ITEMS,
      sides: SIDES,
      nowDateISO: DAY.date,
      nowMin,
    });
  const sleeping = at(830);
  assert.equal(sleeping.available, true);
  assert.equal(sleeping.deadlineMin, 840);
  const started = at(845);
  assert.equal(started.available, false);
  assert.match(started.reason ?? '', /started/);
  // First presented at 830: the fifteen minutes run from the
  // presentation, capped by the 840 start.
  const seen = markPivotResolutionSeen(resolved, 830);
  assert.equal(at(839, seen).available, true);
  assert.equal(at(840, seen).available, false);
});

test('undo gate: the fifteen minutes run from the presentation stamp', () => {
  const resolved = resolvePivotNow(
    initialPivotState(BRANCH, SIDES),
    'opt-museum',
    'forecast',
    '2027-05-15T12:00:00Z',
    800,
  );
  const seen = markPivotResolutionSeen(resolved, 810);
  const at = (nowMin: number) =>
    pivotUndoGate({
      state: seen,
      day: DAY,
      branch: { ...BRANCH, selectedOptionId: 'opt-museum' },
      items: ITEMS,
      sides: SIDES,
      nowDateISO: DAY.date,
      nowMin,
    });
  assert.equal(at(824).available, true);
  assert.equal(at(824).deadlineMin, 825);
  assert.equal(at(825).available, false);
  assert.match(at(825).reason ?? '', /15 minutes/);
});

test('mark seen: write once, and only on a resolved state', () => {
  const open = initialPivotState(BRANCH, SIDES);
  assert.equal(markPivotResolutionSeen(open, 800), open);
  const resolved = resolvePivotNow(open, 'opt-walk', 'traveler', '2027-05-15T12:00:00Z', 800);
  const seen = markPivotResolutionSeen(resolved, 805);
  assert.equal(seen.undoSeenAtDayMin, 805);
  // A later render never moves the stamp.
  assert.equal(markPivotResolutionSeen(seen, 900), seen);
});
