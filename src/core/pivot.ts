// The weather pivot card: a two option branch whose sides carry
// weather evidence (one outdoor plan for dry weather, one indoor
// plan for wet) becomes the day's signature fork. This module is the
// pure state machine and resolution algorithm behind the card; the
// applying and undoing of a resolution go through services/pivot.ts
// and the ordinary branch machinery (core/branches.ts resolveBranch
// and its exact undo records), so a pivot resolution demotes,
// flags, and restores exactly like any other branch resolution.
//
// The five phases (the panel spec's five states):
//   front     Unresolved, the preferred (dry) branch showing, the
//             wet branch peeking behind it.
//   alternate Unresolved, the wet branch flipped to the front.
//   resolving Transient: a resolution has been decided and is being
//             applied (the card's settle animation lives here).
//   resolved  One ordinary plan remains, with a plain note of how
//             it was chosen and a 15 minute undo.
//   expired   The start time arrived with no settled forecast and
//             no traveler choice: the card stops waiting and asks
//             the traveler to pick, both branches side by side.
//
// The binding rule, from the panel's strongest objection: the app
// never auto resolves on a low confidence forecast. A forecast
// counts as settled only when two distinct updates at least 15
// minutes apart agree on the same recommendation AND no update
// fetched between them read the window differently: an intervening
// disagreement (the opposite side, 'unsettled', or no read of the
// window at all) breaks the run, and the agreeing pair must both
// postdate the last disagreement. Anything less defers the decision
// in 15 minute steps up to the start time, and at the start time
// the card expires to a manual pick rather than guessing. A wrong
// confident guess is the one failure this feature cannot afford,
// so every uncertain path ends with the traveler deciding, never
// with the app pretending.

import { DEFAULT_BENCH_DURATION_MIN } from './bench';
import { branchStartMin } from './branches';
import type { HourlyForecastSnapshot } from './forecast';
import { daysBetween, minutesToLabel } from './time';
import type { Branch, Day, Item } from './types';
import { itemIsIndoor, itemIsOutdoor } from './weather-swap';

// ---------------------------------------------------------------------------
// Constants (the spec's concrete defaults)
// ---------------------------------------------------------------------------

/** Minutes before the fork's start when resolution is first tried. */
export const PIVOT_RESOLUTION_LEAD_MIN = 90;
/** Deferral step when the forecast has not settled at the trigger. */
export const PIVOT_DEFERRAL_STEP_MIN = 15;
/** Minutes after a resolution during which it can be undone. */
export const PIVOT_UNDO_WINDOW_MIN = 15;
/** Every covered hour at or under this probability reads dry. */
export const PIVOT_DRY_MAX_PROBABILITY = 0.3;
/** Any covered hour at or over this probability reads wet. */
export const PIVOT_WET_MIN_PROBABILITY = 0.6;
/** A snapshot older than this is no evidence at decision time. */
export const PIVOT_FORECAST_FRESH_MIN = 60;
/** Two updates at least this far apart must agree to settle. */
export const PIVOT_SETTLE_GAP_MIN = 15;
/** Consecutive failed fetches before the card warns the traveler. */
export const PIVOT_WEATHER_WARNING_FAILURES = 2;

// ---------------------------------------------------------------------------
// Which branches are pivots
// ---------------------------------------------------------------------------

export interface PivotSides {
  /** The outdoor option: the plan for dry weather, shown in front. */
  dryOptionId: string;
  /** The indoor option: the plan for wet weather, peeking behind. */
  wetOptionId: string;
}

function optionEvidence(
  branch: Branch,
  items: readonly Item[],
  optionId: string,
): { outdoor: boolean; indoor: boolean } {
  let outdoor = false;
  let indoor = false;
  for (const item of items) {
    if (item.branchId !== branch.id || item.branchOptionId !== optionId) continue;
    if (item.status === 'dropped') continue;
    if (itemIsOutdoor(item)) outdoor = true;
    if (itemIsIndoor(item)) indoor = true;
  }
  return { outdoor, indoor };
}

/**
 * The pivot sides of a branch, or null when the branch is not a
 * weather pivot. A pivot is exactly two options where one side
 * carries outdoor evidence and no indoor evidence, and the other
 * carries indoor evidence and no outdoor evidence (the weather
 * swap module's evidence rules, so the two features can never
 * disagree about which plan is the outdoor one). An option whose
 * items carry no evidence either way, or both kinds, makes the
 * branch a plain choice, not a pivot: the fork's meaning must be
 * readable from evidence, never guessed from titles.
 */
export function pivotSides(branch: Branch, items: readonly Item[]): PivotSides | null {
  if (branch.options.length !== 2) return null;
  const [a, b] = branch.options;
  const ea = optionEvidence(branch, items, a.id);
  const eb = optionEvidence(branch, items, b.id);
  if (ea.outdoor && !ea.indoor && eb.indoor && !eb.outdoor) {
    return { dryOptionId: a.id, wetOptionId: b.id };
  }
  if (eb.outdoor && !eb.indoor && ea.indoor && !ea.outdoor) {
    return { dryOptionId: b.id, wetOptionId: a.id };
  }
  return null;
}

export function isPivotBranch(branch: Branch, items: readonly Item[]): boolean {
  return pivotSides(branch, items) !== null;
}

/**
 * The day's one pivot branch, or null. V1 runs a single pivot per
 * day (resolutions could otherwise cascade into each other's
 * afternoons), so when more than one branch qualifies, the first in
 * the day's branch order is the pivot and the rest stay plain
 * choices; the Plan card says so on the others rather than silently
 * treating two forks alike.
 */
export function dayPivotBranch(
  branches: readonly Branch[],
  items: readonly Item[],
): Branch | null {
  for (const branch of branches) {
    if (isPivotBranch(branch, items)) return branch;
  }
  return null;
}

// ---------------------------------------------------------------------------
// The forecast assessment: recommendation plus confidence
// ---------------------------------------------------------------------------

export type PivotRecommendation = 'dry' | 'wet' | 'unsettled' | 'unknown';

export interface ForecastAssessment {
  recommendation: PivotRecommendation;
  /**
   * True only when two distinct updates at least PIVOT_SETTLE_GAP_MIN
   * apart agree on the same dry or wet recommendation with no
   * differently reading update fetched between them. This is the
   * confidence gate for auto resolution: settled is the only state
   * in which the app may decide on its own.
   */
  settled: boolean;
  /** Why no usable forecast exists, when recommendation is unknown. */
  unknownReason: 'none-available' | 'out-of-date' | null;
  /** The card's plain words for the forecast right now. */
  phrase: string;
}

function snapshotRecommendation(
  snapshot: HourlyForecastSnapshot,
  windowStartMin: number,
  windowEndMin: number,
): PivotRecommendation | null {
  const covered = snapshot.hours.filter(
    (h) => h.startMin < windowEndMin && h.startMin + 60 > windowStartMin,
  );
  if (covered.length === 0) return null;
  if (covered.some((h) => h.probability >= PIVOT_WET_MIN_PROBABILITY)) return 'wet';
  if (covered.every((h) => h.probability <= PIVOT_DRY_MAX_PROBABILITY)) return 'dry';
  return 'unsettled';
}

/**
 * Assess the forecast for the fork's window from the snapshots
 * fetched so far. Freshness is judged against nowISO: a snapshot
 * older than PIVOT_FORECAST_FRESH_MIN is out of date and counts for
 * nothing, however confident it once looked.
 */
export function assessPivotForecast(
  snapshots: readonly HourlyForecastSnapshot[],
  windowStartMin: number,
  windowEndMin: number,
  nowISO: string,
): ForecastAssessment {
  const nowMs = Date.parse(nowISO);
  const usable = snapshots
    .filter((s) => {
      const fetchedMs = Date.parse(s.fetchedAtISO);
      if (!Number.isFinite(fetchedMs) || !Number.isFinite(nowMs)) return false;
      const ageMin = (nowMs - fetchedMs) / 60_000;
      return ageMin <= PIVOT_FORECAST_FRESH_MIN && ageMin >= -5;
    })
    .sort((a, b) => Date.parse(a.fetchedAtISO) - Date.parse(b.fetchedAtISO));
  if (usable.length === 0) {
    return {
      recommendation: 'unknown',
      settled: false,
      unknownReason: snapshots.length > 0 ? 'out-of-date' : 'none-available',
      phrase: snapshots.length > 0 ? 'forecast out of date' : 'weather unavailable',
    };
  }
  const latest = usable[usable.length - 1];
  const latestRec = snapshotRecommendation(latest, windowStartMin, windowEndMin);
  if (latestRec === null) {
    return {
      recommendation: 'unknown',
      settled: false,
      unknownReason: 'none-available',
      phrase: 'weather unavailable',
    };
  }
  if (latestRec === 'unsettled') {
    return {
      recommendation: 'unsettled',
      settled: false,
      unknownReason: null,
      phrase: 'still uncertain',
    };
  }
  const latestMs = Date.parse(latest.fetchedAtISO);
  // Settling is a stability claim, not a cherry pick: the agreeing
  // earlier update must sit at least PIVOT_SETTLE_GAP_MIN before the
  // latest, and every update fetched between that update and the
  // latest must agree with it. An update that read the window
  // differently (the opposite side, 'unsettled', or no read of the
  // window at all) breaks the run, so the pair that settles must
  // both postdate the last disagreement. (usable is sorted oldest
  // first, so the agreeing candidate nearest the disagreement is
  // the strongest witness; scanning in order and letting each
  // disagreement reset the witness enforces exactly that.)
  let witnessMs: number | null = null;
  for (const s of usable) {
    if (s === latest) break;
    if (snapshotRecommendation(s, windowStartMin, windowEndMin) === latestRec) {
      if (witnessMs === null) witnessMs = Date.parse(s.fetchedAtISO);
    } else {
      witnessMs = null;
    }
  }
  const settled =
    witnessMs !== null && (latestMs - witnessMs) / 60_000 >= PIVOT_SETTLE_GAP_MIN;
  return {
    recommendation: latestRec,
    settled,
    unknownReason: null,
    phrase:
      latestRec === 'wet'
        ? settled
          ? 'rain, and the forecast has settled'
          : 'rain likely'
        : settled
          ? 'dry weather, and the forecast has settled'
          : 'dry weather likely',
  };
}

// ---------------------------------------------------------------------------
// The state machine
// ---------------------------------------------------------------------------

export type PivotPhase = 'front' | 'alternate' | 'resolving' | 'resolved' | 'expired';

export type PivotResolutionSource = 'forecast' | 'traveler';

export interface PivotState {
  branchId: string;
  phase: PivotPhase;
  /** The option in front while the fork is open (the dry side first). */
  frontOptionId: string;
  /** The option a resolving phase is applying. */
  pendingOptionId: string | null;
  resolvedOptionId: string | null;
  /** ISO instant of the resolution, for display. */
  resolvedAtISO: string | null;
  /**
   * The resolution moment in the branch day's own frame (minutes
   * from the day's start, daysBetween aware): wall clock minutes,
   * no zone conversion, the way the rest of the app reads a day.
   * Recorded for display and provenance; the undo gate does NOT
   * run its window from this stamp (see undoSeenAtDayMin).
   */
  resolvedAtDayMin: number | null;
  /**
   * The day frame minute the resolved card was first presented to
   * the traveler, stamped once by markPivotResolutionSeen at the
   * render that first shows it. The undo window runs from this
   * stamp, never from the resolution moment: a resolution applied
   * while the phone slept in a pocket starts its 15 minutes when
   * the traveler first sees the result, not while they had no
   * chance to act. Null until the card has been presented; while
   * null the window has not started and only the fork's start
   * time can close the gate.
   */
  undoSeenAtDayMin: number | null;
  resolutionSource: PivotResolutionSource | null;
  /** While deferred, the day frame minute of the next evaluation. */
  deferredUntilMin: number | null;
  /** Consecutive failed forecast fetches, for the warning line. */
  forecastFailures: number;
}

export function initialPivotState(branch: Branch, sides: PivotSides): PivotState {
  return {
    branchId: branch.id,
    phase: 'front',
    frontOptionId: sides.dryOptionId,
    pendingOptionId: null,
    resolvedOptionId: null,
    resolvedAtISO: null,
    resolvedAtDayMin: null,
    undoSeenAtDayMin: null,
    resolutionSource: null,
    deferredUntilMin: null,
    forecastFailures: 0,
  };
}

/**
 * The state a branch is in when no session state is held for it: a
 * branch the traveler already resolved (by any path) reads as
 * resolved with no undo offered (the resolution moment is not
 * recorded anywhere, so no honest undo window can be stated), and
 * an unresolved branch reads as a fresh fork, dry side in front.
 */
export function derivePivotState(
  branch: Branch,
  sides: PivotSides,
  session: PivotState | null,
): PivotState {
  if (session && session.branchId === branch.id) return session;
  if (branch.selectedOptionId !== null) {
    return {
      ...initialPivotState(branch, sides),
      phase: 'resolved',
      frontOptionId: branch.selectedOptionId,
      resolvedOptionId: branch.selectedOptionId,
    };
  }
  return initialPivotState(branch, sides);
}

/**
 * Flip the fork: the peeking branch comes to the front. Preference
 * only, never commitment: flipping changes nothing on the day, and
 * either side can still be resolved later. Only an open fork flips.
 */
export function flipPivot(state: PivotState, branch: Branch): PivotState {
  if (state.phase !== 'front' && state.phase !== 'alternate') return state;
  if (branch.options.length !== 2) return state;
  const other = branch.options.find((o) => o.id !== state.frontOptionId);
  if (!other) return state;
  return {
    ...state,
    frontOptionId: other.id,
    phase: state.phase === 'front' ? 'alternate' : 'front',
  };
}

/** Begin applying a decided resolution (the transient phase). */
export function beginPivotResolution(
  state: PivotState,
  optionId: string,
  source: PivotResolutionSource,
): PivotState {
  if (
    state.phase !== 'front' &&
    state.phase !== 'alternate' &&
    state.phase !== 'expired'
  ) {
    return state;
  }
  return { ...state, phase: 'resolving', pendingOptionId: optionId, resolutionSource: source };
}

/** Complete a resolution begun by beginPivotResolution. */
export function finishPivotResolution(
  state: PivotState,
  atISO: string,
  atDayMin: number,
): PivotState {
  if (state.phase !== 'resolving' || state.pendingOptionId === null) return state;
  return {
    ...state,
    phase: 'resolved',
    resolvedOptionId: state.pendingOptionId,
    pendingOptionId: null,
    frontOptionId: state.pendingOptionId,
    resolvedAtISO: atISO,
    resolvedAtDayMin: atDayMin,
    undoSeenAtDayMin: null,
    deferredUntilMin: null,
  };
}

/** Decide and complete a resolution in one step (what apply paths use). */
export function resolvePivotNow(
  state: PivotState,
  optionId: string,
  source: PivotResolutionSource,
  atISO: string,
  atDayMin: number,
): PivotState {
  return finishPivotResolution(beginPivotResolution(state, optionId, source), atISO, atDayMin);
}

/**
 * Stamp the first presentation of the resolved card. The render
 * that first shows the traveler a resolution calls this with that
 * moment (day frame minutes, the gate's frame); the stamp is
 * write once, so later renders never move the window, and a state
 * that is not resolved, or already stamped, comes back unchanged.
 */
export function markPivotResolutionSeen(state: PivotState, atDayMin: number): PivotState {
  if (state.phase !== 'resolved' || state.undoSeenAtDayMin !== null) return state;
  return { ...state, undoSeenAtDayMin: atDayMin };
}

/** The start time arrived undecided: the fork stops waiting. */
export function expirePivot(state: PivotState): PivotState {
  if (state.phase !== 'front' && state.phase !== 'alternate') return state;
  return { ...state, phase: 'expired', deferredUntilMin: null };
}

// ---------------------------------------------------------------------------
// The fork's window and the resolution evaluation
// ---------------------------------------------------------------------------

export interface PivotWindow {
  startMin: number;
  endMin: number;
}

/**
 * The window the forecast is judged over: the dry (outdoor) side's
 * own span, since rain matters for the outdoor plan. An item's end
 * is its stored endMin when it has one; an item stored with a start
 * and a duration but no end ends at start plus its duration (the
 * weather swap module's effectiveDurationMin derivation, with the
 * same default when no duration is stored either), so a long hike
 * recorded that way extends the window instead of contributing
 * zero minutes past its start. Falls back to the whole branch's
 * earliest start when the dry side carries no timed member; null
 * when nothing on the branch is timed (no start, no trigger,
 * nothing honest to evaluate against).
 */
export function pivotWindow(
  branch: Branch,
  items: readonly Item[],
  sides: PivotSides,
): PivotWindow | null {
  const dryTimed = items.filter(
    (i) =>
      i.branchId === branch.id &&
      i.branchOptionId === sides.dryOptionId &&
      i.status !== 'dropped' &&
      i.startMin !== null,
  );
  if (dryTimed.length > 0) {
    const startMin = Math.min(...dryTimed.map((i) => i.startMin as number));
    const ends = dryTimed
      .map((i) => {
        if (i.endMin !== null) return i.endMin;
        return (i.startMin as number) + (i.durationMin ?? DEFAULT_BENCH_DURATION_MIN);
      })
      .filter((e) => e > startMin);
    return { startMin, endMin: ends.length > 0 ? Math.max(...ends) : startMin + 60 };
  }
  const startMin = branchStartMin(branch, items as Item[]);
  if (startMin === null) return null;
  return { startMin, endMin: startMin + 60 };
}

export type PivotDecision =
  | { kind: 'none' }
  | { kind: 'resolve'; optionId: string; source: 'forecast' }
  | { kind: 'defer'; untilMin: number; reason: string }
  | { kind: 'expire' };

export interface PivotEvaluation {
  decision: PivotDecision;
  /** The state after bookkeeping (failure count, deferral mark). */
  state: PivotState;
  assessment: ForecastAssessment;
}

export interface EvaluatePivotInput {
  day: Day;
  branch: Branch;
  items: readonly Item[];
  sides: PivotSides;
  state: PivotState;
  snapshots: readonly HourlyForecastSnapshot[];
  /** How the latest fetch attempt ended; drives the warning count. */
  latestFetch: 'ok' | 'failed' | 'none';
  nowDateISO: string;
  nowMin: number;
  nowISO: string;
  /** Resolution lead override; default PIVOT_RESOLUTION_LEAD_MIN. */
  leadMin?: number;
}

/**
 * Run one evaluation of the fork: the resolution algorithm. Pure:
 * the caller applies a 'resolve' decision through the service and
 * an 'expire' decision through expirePivot, and keeps the returned
 * state. The algorithm, in order:
 *   1. Before the trigger (start minus lead): nothing to decide.
 *   2. A deferral already running still has time to run: nothing.
 *   3. The forecast has settled: resolve to the recommended side.
 *      This is the ONLY path that ever auto resolves.
 *   4. The start has arrived and the forecast never settled: expire
 *      to a manual pick.
 *   5. Otherwise defer one step and say why, in the forecast's own
 *      plain words.
 */
export function evaluatePivot(input: EvaluatePivotInput): PivotEvaluation {
  const { day, branch, items, sides, snapshots, nowDateISO, nowMin, nowISO } = input;
  let state = input.state;
  if (input.latestFetch === 'failed') {
    state = { ...state, forecastFailures: state.forecastFailures + 1 };
  } else if (input.latestFetch === 'ok') {
    state = { ...state, forecastFailures: 0 };
  }
  const window = pivotWindow(branch, items, sides);
  const assessment: ForecastAssessment =
    window === null
      ? {
          recommendation: 'unknown',
          settled: false,
          unknownReason: 'none-available',
          phrase: 'weather unavailable',
        }
      : assessPivotForecast(snapshots, window.startMin, window.endMin, nowISO);
  if (
    state.phase === 'resolved' ||
    state.phase === 'resolving' ||
    state.phase === 'expired' ||
    window === null
  ) {
    return { decision: { kind: 'none' }, state, assessment };
  }
  const lead = input.leadMin ?? PIVOT_RESOLUTION_LEAD_MIN;
  const triggerMin = window.startMin - lead;
  const relNow = daysBetween(day.date, nowDateISO) * 1440 + nowMin;
  if (relNow < triggerMin) {
    return { decision: { kind: 'none' }, state, assessment };
  }
  if (
    state.deferredUntilMin !== null &&
    relNow < state.deferredUntilMin &&
    relNow < window.startMin
  ) {
    return { decision: { kind: 'none' }, state, assessment };
  }
  if (assessment.settled) {
    return {
      decision: {
        kind: 'resolve',
        optionId:
          assessment.recommendation === 'wet' ? sides.wetOptionId : sides.dryOptionId,
        source: 'forecast',
      },
      state,
      assessment,
    };
  }
  if (relNow >= window.startMin) {
    return { decision: { kind: 'expire' }, state, assessment };
  }
  const untilMin = Math.min(window.startMin, relNow + PIVOT_DEFERRAL_STEP_MIN);
  return {
    decision: {
      kind: 'defer',
      untilMin,
      reason:
        assessment.recommendation === 'unknown'
          ? assessment.phrase + ', so the choice waits'
          : 'the forecast has not settled (' + assessment.phrase + '), so the choice waits',
    },
    state: { ...state, deferredUntilMin: untilMin },
    assessment,
  };
}

/**
 * The inline warning after repeated failed fetches, or null. The
 * spec's words: after two consecutive failures the card tells the
 * traveler the data is unavailable and offers the manual pick (the
 * card's own choose buttons are that offer).
 */
export function pivotWeatherWarning(state: PivotState): string | null {
  if (state.phase === 'resolved' || state.phase === 'resolving') return null;
  if (state.forecastFailures < PIVOT_WEATHER_WARNING_FAILURES) return null;
  return 'Weather data unavailable — you may want to pick manually.';
}

// ---------------------------------------------------------------------------
// The 15 minute undo gate
// ---------------------------------------------------------------------------

export interface PivotUndoGate {
  available: boolean;
  /** Why not, in plain words, when the window has closed. */
  reason: string | null;
  /** The day frame minute the window closes, when it can be stated. */
  deadlineMin: number | null;
}

/**
 * Whether a resolution can still be undone: for 15 minutes after
 * the resolved card was first presented to the traveler, or until
 * the fork's start time, whichever comes first. The window runs
 * from the first presentation stamp, not the resolution moment,
 * so time the phone spent asleep before the traveler ever saw
 * the result does not consume it. A resolution never yet
 * presented has a window that has not started: only the fork's
 * start can close its gate, and its deadline is that start. A
 * resolution whose moment was never recorded (resolved before
 * this feature, or in an earlier session) offers no undo: the
 * window cannot be stated honestly without it. The service still
 * revalidates the exact undo record before restoring anything.
 */
export function pivotUndoGate(input: {
  state: PivotState;
  day: Day;
  branch: Branch;
  items: readonly Item[];
  sides: PivotSides;
  nowDateISO: string;
  nowMin: number;
}): PivotUndoGate {
  const { state, day, branch, items, sides, nowDateISO, nowMin } = input;
  if (state.phase !== 'resolved' || state.resolvedAtDayMin === null) {
    return { available: false, reason: null, deadlineMin: null };
  }
  const window = pivotWindow(branch, items, sides);
  const startMin = window?.startMin ?? null;
  const relNow = daysBetween(day.date, nowDateISO) * 1440 + nowMin;
  if (state.undoSeenAtDayMin === null) {
    // Never presented yet: the 15 minutes have not started to
    // run. Only the fork's start closes the gate, and the start
    // is the only deadline that can be stated honestly. A fork
    // with no timed member has no start to close it, so the
    // fallback deadline is the undo window measured from the
    // resolution moment itself: without one, an untimed fork's
    // resolution could be undone days later, long after the
    // 15 minute window the spec promises.
    if (startMin !== null && relNow >= startMin) {
      return {
        available: false,
        reason: 'The plan has started, so this choice can no longer be undone.',
        deadlineMin: startMin,
      };
    }
    if (startMin === null) {
      const deadlineMin = state.resolvedAtDayMin + PIVOT_UNDO_WINDOW_MIN;
      if (relNow >= deadlineMin) {
        return {
          available: false,
          reason: 'The 15 minutes to undo this choice have passed.',
          deadlineMin,
        };
      }
      return { available: true, reason: null, deadlineMin };
    }
    return { available: true, reason: null, deadlineMin: startMin };
  }
  const deadlineMin = Math.min(
    state.undoSeenAtDayMin + PIVOT_UNDO_WINDOW_MIN,
    startMin ?? Number.POSITIVE_INFINITY,
  );
  if (relNow < deadlineMin) {
    return { available: true, reason: null, deadlineMin };
  }
  return {
    available: false,
    reason:
      startMin !== null && relNow >= startMin
        ? 'The plan has started, so this choice can no longer be undone.'
        : 'The 15 minutes to undo this choice have passed.',
    deadlineMin,
  };
}

/** The fork label's time words: "Plan forks at 2:00 PM". */
export function pivotForkLabel(window: PivotWindow): string {
  return 'Plan forks at ' + minutesToLabel(window.startMin);
}
