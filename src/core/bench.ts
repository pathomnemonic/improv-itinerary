// Context aware bench. Ranks bench items against a gap and a view time
// context (energy, weather, indoorsOnly). The context comes from toggles in
// the view and is never written to an item, so benching stays one tap and
// zero required fields.
//
// Mapping onto BenchConditions (types.ts has no indoor field):
//   conditions.weather 'rain' -> rain ready, treated as indoor
//   conditions.weather 'dry'  -> needs dry weather, treated as outdoor only
//   conditions.weather 'any'  -> weather does not matter, indoor status unstated
//
// Missing information is never a reason to hide an item. A context axis only
// asks an item for a condition when that axis could rule something out
// (rain, indoorsOnly, low energy). If the item does not state the condition,
// the verdict is 'unknown' and the item ranks below known fits.
//
// Only planned bench items are ranked. Other items passed in are ignored.
// Apply visibleUnderBranch (derive.ts) before calling when branch selection
// should apply.

import { closedOnDate } from './closed-days';
import { interestBoost } from './interests';
import { getPrefs } from './prefs';
import { benchFitsGap, freeSubSpans, type Gap, type ProtectedSpan } from './derive';
import { addDays } from './time';
import type { Day, Item, ItemEvent } from './types';

export type ContextEnergy = 'low' | 'medium' | 'high';
export type ContextWeather = 'rain' | 'heat' | 'cold' | 'clear' | 'unknown';

export interface BenchContext {
  energy: ContextEnergy;
  weather: ContextWeather;
  indoorsOnly: boolean;
  /** The day being planned (YYYY-MM-DD). When set, an idea whose own words say it is closed that weekday does not fit. */
  dateISO?: string;
}

export type BenchVerdict = 'fits' | 'does-not-fit' | 'unknown';

export type BenchReasonKey =
  | 'bench.fits'
  | 'bench.gap.too-long'
  | 'bench.gap.duration-unstated'
  | 'bench.indoors.not-indoor'
  | 'bench.indoors.unstated'
  | 'bench.weather.rain-ready'
  | 'bench.weather.needs-dry'
  | 'bench.weather.exposed'
  | 'bench.weather.unstated'
  | 'bench.energy.restful'
  | 'bench.energy.too-demanding'
  | 'bench.energy.stretch'
  | 'bench.energy.unstated'
  | 'bench.travel.too-long'
  | 'bench.open.closed'
  | 'bench.travel.unstated';

export const BENCH_REASON_TEXT: Record<BenchReasonKey, string> = {
  'bench.fits': 'Fits the available time.',
  'bench.open.closed': 'Closed that day.',
  'bench.gap.too-long': 'Longer than the available time.',
  'bench.gap.duration-unstated': 'No duration set; less than an hour available.',
  'bench.indoors.not-indoor': 'Outdoor only; you asked for indoors.',
  'bench.indoors.unstated': 'Not marked as indoor.',
  'bench.weather.rain-ready': 'Good for rain.',
  'bench.weather.needs-dry': 'Needs dry weather.',
  'bench.weather.exposed': 'Outdoors in heat or cold.',
  'bench.weather.unstated': 'Weather needs not set.',
  'bench.energy.restful': 'Low effort.',
  'bench.energy.too-demanding': 'Needs high energy.',
  'bench.energy.stretch': 'A stretch at medium energy.',
  'bench.energy.unstated': 'Effort level not set.',
  'bench.travel.too-long': 'Travel there and back leaves too little time.',
  'bench.travel.unstated': 'Travel time from where you are is unknown.',
};

export interface BenchMatch {
  item: Item;
  /** Effective duration in minutes. Items with no duration count as 60. */
  effectiveDurationMin: number;
  verdict: BenchVerdict;
  reason: BenchReasonKey;
  /** Sum of axis scores. Higher ranks first; each axis is -3..0. */
  score: number;
  /** True only for the synthetic home base candidate (see homeBaseItemFor). */
  isHomeBase: boolean;
  /**
   * Round trip travel minutes deducted from the gap (travel there and
   * back), when a location context supplied them and the seam knew them.
   * Null when no location context was supplied, or when travel is
   * unknown: unknown stays unknown, never an estimate.
   */
  travelDeductionMin: number | null;
  /**
   * Minutes left in the gap after the item's duration and the round
   * trip travel deduction, when travel is known. Null otherwise.
   */
  leftoverMin: number | null;
}

/** Fallback duration for an item with no duration, matching benchFitsGap. */
export const DEFAULT_BENCH_DURATION_MIN = 60;

interface AxisResult {
  verdict: BenchVerdict;
  reason: BenchReasonKey;
  /** Penalty: 0 for a clean fit, -1 / -2 for a poor but allowed fit. */
  score: number;
}

const NEUTRAL: AxisResult = { verdict: 'fits', reason: 'bench.fits', score: 0 };

/** Higher ranks first: a known fit, then unknown, then a known non-fit. */
const VERDICT_RANK: Record<BenchVerdict, number> = {
  fits: 0,
  unknown: 1,
  'does-not-fit': 2,
};

/**
 * Location aware travel for bench candidates (UI-SPEC.md, "Stay longer
 * and smart reflow", location intelligence): the traveler's position is
 * known, and each candidate is scored on the time left before the next
 * fixed item minus travel there and back. The functions answer minutes
 * already resolved through the travel time seam; a null answer is the
 * seam saying unknown, and unknown stays unknown in the ranking (the
 * candidate stays visible with an 'unknown' verdict), never estimated.
 */
export interface BenchLocationTravel {
  /** One way minutes from the traveler's current position to the candidate. */
  travelToMin: (item: Item) => number | null;
  /**
   * One way minutes back from the candidate to where the plan resumes.
   * Absent means the return leg is the same as the outward leg.
   */
  travelBackMin?: (item: Item) => number | null;
}

/**
 * The day's lodging offered as a bench candidate of its own ("home
 * base", UI-SPEC.md location intelligence): an hour at the lodging can
 * win a gap on the merits. The candidate is synthetic and bench kind,
 * so it can never displace a booking: bookings are never candidates
 * in this ranking, and ranking never mutates any item.
 */
export interface BenchHomeBaseInput {
  /** The day's stay: a planned hotel booking item (see stayForDay). */
  stay: Item;
  /**
   * One way minutes from the traveler's current position (or the gap's
   * anchor) to the lodging, resolved through the travel time seam.
   * Null means the seam returned unknown: the candidate is still
   * offered, with an 'unknown' travel verdict. Absent means fall back
   * to the location context's travel functions, if any.
   */
  travelMin?: number | null;
  /** How long the home base stop counts as. Defaults to 60: an hour at the lodging. */
  durationMin?: number;
}

export interface BenchFitOptions {
  /** Start of the gap window the minutes were measured from. */
  gapStartMin?: number;
  /** Protected do nothing spans inside the gap window. They count as
   *  occupied: an item only fits if it fits whole inside one free part. */
  protectedSpans?: readonly ProtectedSpan[];
  /** Present only when a location is known. Absent: ranking is exactly
   *  the pre location behavior, with no travel axis at all. */
  location?: BenchLocationTravel;
  /** The day's lodging as its own candidate. */
  homeBase?: BenchHomeBaseInput;
}

/**
 * The stay that is home base for a day, or null when the day has none:
 * a planned hotel booking sitting on the day, or one whose check in
 * and check out dates (or night count) cover the day's date. A dropped
 * or done stay is not home base.
 */
export function stayForDay(day: Day, items: readonly Item[]): Item | null {
  const stays = items.filter(
    (i) =>
      i.kind === 'booking' &&
      i.booking?.subtype === 'hotel' &&
      i.status === 'planned',
  );
  const onDay = stays.find((i) => i.dayId === day.id);
  if (onDay) return onDay;
  for (const stay of stays) {
    const checkIn = stay.booking?.checkInDate;
    if (!checkIn) continue;
    const checkOut =
      stay.booking?.checkOutDate ??
      (stay.booking?.nights ? addDays(checkIn, stay.booking.nights) : null);
    if (checkOut && checkIn <= day.date && day.date < checkOut) return stay;
  }
  return null;
}

/** Default home base stop length: an hour at the lodging. */
export const HOME_BASE_DURATION_MIN = 60;

/**
 * The synthetic bench candidate for a stay, or null when the item is
 * not a planned hotel booking. The candidate keeps the stay's title
 * and booking details (its address is its place), carries no clock
 * times, and is marked by its id suffix and BenchMatch.isHomeBase.
 */
export function homeBaseItemFor(stay: Item, durationMin?: number): Item | null {
  if (stay.kind !== 'booking' || stay.booking?.subtype !== 'hotel') return null;
  if (stay.status !== 'planned') return null;
  const duration =
    durationMin !== undefined && Number.isFinite(durationMin) && durationMin > 0
      ? durationMin
      : HOME_BASE_DURATION_MIN;
  return {
    ...stay,
    id: stay.id + '#home-base',
    kind: 'bench',
    startMin: null,
    endMin: null,
    durationMin: duration,
    branchId: null,
    branchOptionId: null,
    // The synthetic candidate must never inherit the stay's sortOrder:
    // sortOrder is the final ranking tiebreak, so an inherited low
    // value would let home base outrank real bench ideas (and hide
    // one where callers slice the ranked list) when every other axis
    // ties, as it does when travel is unknown. Ranking last among
    // equals is the honest place for a fallback candidate.
    sortOrder: Number.MAX_SAFE_INTEGER,
  };
}

// The minutes a bench item may actually use: normally the whole gap, but
// when the gap window and the day's protected spans are known, only the
// largest free sub window counts. A protected span is never filled, not
// even partly, so total free minutes across a protected span do not add up.
function fittableGapMin(gapMin: number, options?: BenchFitOptions): number {
  if (!options?.protectedSpans || options.protectedSpans.length === 0) return gapMin;
  if (options.gapStartMin === undefined || !Number.isFinite(options.gapStartMin)) return gapMin;
  const free = freeSubSpans(options.gapStartMin, options.gapStartMin + gapMin, options.protectedSpans);
  return free.reduce((max, g) => Math.max(max, g.minutes), 0);
}

function gapAxis(item: Item, gapMin: number): AxisResult {
  if (benchFitsGap(item, { startMin: 0, endMin: gapMin, minutes: gapMin })) return NEUTRAL;
  if (item.durationMin === null) {
    return {
      verdict: 'unknown',
      reason: 'bench.gap.duration-unstated',
      score: 0,
    };
  }
  return { verdict: 'does-not-fit', reason: 'bench.gap.too-long', score: 0 };
}

function indoorsAxis(item: Item, ctx: BenchContext): AxisResult {
  if (!ctx.indoorsOnly) return NEUTRAL;
  const w = item.conditions?.weather;
  if (w === 'rain') return NEUTRAL; // Rain ready means indoor.
  if (w === 'dry') {
    return { verdict: 'does-not-fit', reason: 'bench.indoors.not-indoor', score: 0 };
  }
  return { verdict: 'unknown', reason: 'bench.indoors.unstated', score: 0 };
}

function weatherAxis(item: Item, ctx: BenchContext): AxisResult {
  const w = item.conditions?.weather;
  if (w === 'any') return NEUTRAL;
  if (ctx.weather === 'rain') {
    if (w === 'rain') {
      return { verdict: 'fits', reason: 'bench.weather.rain-ready', score: 0 };
    }
    if (w === 'dry') {
      return { verdict: 'does-not-fit', reason: 'bench.weather.needs-dry', score: 0 };
    }
    return { verdict: 'unknown', reason: 'bench.weather.unstated', score: 0 };
  }
  if (ctx.weather === 'heat' || ctx.weather === 'cold') {
    if (w === 'dry') {
      // Nothing is ruled out; outdoor only items take a small penalty.
      return { verdict: 'fits', reason: 'bench.weather.exposed', score: -1 };
    }
    return NEUTRAL;
  }
  return NEUTRAL;
}

function energyAxis(item: Item, ctx: BenchContext): AxisResult {
  const e = item.conditions?.energy;
  if (e === 'any') return NEUTRAL;
  if (ctx.energy === 'low') {
    if (e === 'low') {
      return { verdict: 'fits', reason: 'bench.energy.restful', score: 0 };
    }
    if (e === 'high') {
      return { verdict: 'does-not-fit', reason: 'bench.energy.too-demanding', score: 0 };
    }
    return { verdict: 'unknown', reason: 'bench.energy.unstated', score: 0 };
  }
  if (ctx.energy === 'medium' && e === 'high') {
    return { verdict: 'fits', reason: 'bench.energy.stretch', score: -1 };
  }
  return NEUTRAL;
}

/**
 * Combine the per-axis verdicts. One 'does-not-fit' vetoes the whole item.
 * The reason always comes from an axis whose verdict equals the overall
 * verdict, so the explanation can never claim a fit the numbers deny (or
 * deny a fit the numbers grant). The score is the sum of the axis scores,
 * as documented on BenchMatch.
 */
function combine(axisResults: AxisResult[]): AxisResult {
  const verdict: BenchVerdict = axisResults.some((a) => a.verdict === 'does-not-fit')
    ? 'does-not-fit'
    : axisResults.some((a) => a.verdict === 'unknown')
      ? 'unknown'
      : 'fits';
  const candidates = axisResults
    .filter((a) => a.verdict === verdict && a.reason !== 'bench.fits')
    .sort((a, b) => a.score - b.score);
  return {
    verdict,
    reason: candidates[0]?.reason ?? 'bench.fits',
    score: axisResults.reduce((sum, a) => sum + a.score, 0),
  };
}

/**
 * Gap in minutes, normalized for ranking. A negative gap is data,
 * not a programmer error: callers derive gaps from item spans
 * (endMin - startMin in disruption refill and weather swap), and a
 * stored item whose end precedes its start yields a negative span.
 * Throwing there crashed the ranking on the UI thread (pass 3
 * slice 01, finding 11), so a negative gap clamps to zero: nothing
 * fits it, and the ranking still answers. A non finite gap has no
 * honest clamp and still throws.
 */
function normalizeGap(gapMin: number): number {
  if (!Number.isFinite(gapMin)) {
    throw new RangeError('Gap in minutes must be a finite number.');
  }
  return Math.max(0, gapMin);
}

function isRankableBench(item: Item): boolean {
  return item.kind === 'bench' && item.status === 'planned';
}

interface TravelEval {
  axis: AxisResult;
  /** Round trip minutes deducted, or null when travel is unknown or no
   *  travel context applies to this candidate. */
  deductionMin: number | null;
  leftoverMin: number | null;
}

const NO_TRAVEL: TravelEval = { axis: NEUTRAL, deductionMin: null, leftoverMin: null };

function validTravel(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * The travel axis. Applies only when a travel source exists for this
 * candidate: a location context, or an explicit home base travel value
 * (including an explicit null, the seam saying unknown). Known travel
 * is deducted there and back from the fittable gap; the candidate fits
 * only if its duration fits what is left. Unknown travel is an
 * 'unknown' verdict, never a guessed deduction.
 */
function travelEval(
  item: Item,
  fittableGap: number,
  effectiveDurationMin: number,
  options: BenchFitOptions | undefined,
  travelOverride: { present: boolean; minutes: number | null },
): TravelEval {
  const location = options?.location;
  if (!location && !travelOverride.present) return NO_TRAVEL;
  const to = travelOverride.present
    ? travelOverride.minutes
    : location!.travelToMin(item);
  if (!validTravel(to)) {
    return {
      axis: { verdict: 'unknown', reason: 'bench.travel.unstated', score: 0 },
      deductionMin: null,
      leftoverMin: null,
    };
  }
  const backRaw = travelOverride.present
    ? to
    : location!.travelBackMin
      ? location!.travelBackMin(item)
      : to;
  if (!validTravel(backRaw)) {
    return {
      axis: { verdict: 'unknown', reason: 'bench.travel.unstated', score: 0 },
      deductionMin: null,
      leftoverMin: null,
    };
  }
  const deductionMin = to + backRaw;
  const leftoverMin = fittableGap - deductionMin - effectiveDurationMin;
  if (leftoverMin < 0) {
    return {
      axis: { verdict: 'does-not-fit', reason: 'bench.travel.too-long', score: 0 },
      deductionMin,
      leftoverMin,
    };
  }
  return { axis: NEUTRAL, deductionMin, leftoverMin };
}

function openAxis(item: Item, ctx: BenchContext): AxisResult {
  if (ctx.dateISO && closedOnDate(item, ctx.dateISO)?.closed) {
    return { verdict: 'does-not-fit', reason: 'bench.open.closed', score: 0 };
  }
  return NEUTRAL;
}

function matchInternal(
  item: Item,
  gapMin: number,
  ctx: BenchContext,
  options: BenchFitOptions | undefined,
  travelOverride: { present: boolean; minutes: number | null },
  isHomeBase: boolean,
): BenchMatch {
  const gap = normalizeGap(gapMin);
  const effectiveDurationMin = item.durationMin ?? DEFAULT_BENCH_DURATION_MIN;
  const fittable = fittableGapMin(gap, options);
  const travel = travelEval(item, fittable, effectiveDurationMin, options, travelOverride);
  const { verdict, reason, score } = combine([
    gapAxis(item, fittable),
    indoorsAxis(item, ctx),
    weatherAxis(item, ctx),
    energyAxis(item, ctx),
    openAxis(item, ctx),
    travel.axis,
  ]);
  return {
    item,
    effectiveDurationMin,
    verdict,
    reason,
    score,
    isHomeBase,
    travelDeductionMin: travel.deductionMin,
    leftoverMin: travel.leftoverMin,
  };
}

export function matchBenchItem(
  item: Item,
  gapMin: number,
  ctx: BenchContext,
  options?: BenchFitOptions,
): BenchMatch {
  return matchInternal(item, gapMin, ctx, options, { present: false, minutes: null }, false);
}

/**
 * The gap a day's bench candidates should be ranked against: the
 * largest gap of the day, not merely the first. Ranking against the
 * first gap alone scores candidates as not fitting when a later,
 * larger gap would hold them. Returns undefined when the day has no
 * gap at all: callers must then skip location ranking (and the home
 * base candidate) entirely, rather than ranking against a zero gap,
 * which would mark every candidate as not fitting a gap that does
 * not exist. Ties go to the earliest gap, for determinism.
 */
export function benchRankingGap(gaps: readonly Gap[]): Gap | undefined {
  let best: Gap | undefined;
  for (const gap of gaps) {
    if (
      !best ||
      gap.minutes > best.minutes ||
      (gap.minutes === best.minutes && gap.startMin < best.startMin)
    ) {
      best = gap;
    }
  }
  return best;
}

export function rankBench(
  items: Item[],
  gapMin: number,
  ctx: BenchContext,
  options?: BenchFitOptions,
): BenchMatch[] {
  const gap = normalizeGap(gapMin);
  const ranked = items.filter(isRankableBench).map((item) => matchBenchItem(item, gap, ctx, options));
  // Home base: the day's lodging joins as a candidate of its own. It is
  // appended here, never derived from the input list, because the stay
  // itself is a booking and bookings are never bench candidates.
  if (options?.homeBase) {
    const candidate = homeBaseItemFor(options.homeBase.stay, options.homeBase.durationMin);
    if (candidate) {
      const override =
        options.homeBase.travelMin !== undefined
          ? { present: true, minutes: options.homeBase.travelMin }
          : { present: false, minutes: null };
      ranked.push(matchInternal(candidate, gap, ctx, options, override, true));
    }
  }
  return ranked.sort((a, b) => {
    // Known fits first, then unknown, then known non-fits.
    if (VERDICT_RANK[a.verdict] !== VERDICT_RANK[b.verdict]) {
      return VERDICT_RANK[a.verdict] - VERDICT_RANK[b.verdict];
    }
    if (a.score !== b.score) return b.score - a.score;
    // The traveler's own interests break a tie before travel does; all weights at 1 change nothing.
    const iw = getPrefs().interestWeights;
    const ia = interestBoost(a.item, iw);
    const ib = interestBoost(b.item, iw);
    if (ia !== ib) return ib - ia;
    // Location aware ranking: when travel is known for both, the
    // candidate that costs less travel there and back ranks first.
    if (
      a.travelDeductionMin !== null &&
      b.travelDeductionMin !== null &&
      a.travelDeductionMin !== b.travelDeductionMin
    ) {
      return a.travelDeductionMin - b.travelDeductionMin;
    }
    // At low energy, a shorter effective duration is kinder.
    if (ctx.energy === 'low' && a.effectiveDurationMin !== b.effectiveDurationMin) {
      return a.effectiveDurationMin - b.effectiveDurationMin;
    }
    if (a.item.sortOrder !== b.item.sortOrder) {
      return a.item.sortOrder - b.item.sortOrder;
    }
    return a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0;
  });
}

// Daily promotion cap.
// An item counts as promoted on a day when it sits on that day, is no longer
// a bench item, is not dropped, and its latest promoted/demoted event is
// 'promoted'.
export const DEFAULT_DAILY_PROMOTION_CAP = 2;

export interface PromotionCapReport {
  dayId: string;
  cap: number;
  promotedCount: number;
  promotedItemIds: string[];
  exceeded: boolean;
  overBy: number;
}

export function dailyPromotionCap(
  dayId: string,
  items: Item[],
  events: ItemEvent[],
  cap: number = DEFAULT_DAILY_PROMOTION_CAP,
): PromotionCapReport {
  if (!Number.isInteger(cap) || cap < 0) {
    throw new RangeError('Promotion cap must be a non-negative integer.');
  }
  const latest = new Map<string, ItemEvent>();
  const ordered = events
    .map((e, index) => ({ e, index }))
    .filter(({ e }) => e.type === 'promoted' || e.type === 'demoted')
    .sort((a, b) => (a.e.atISO < b.e.atISO ? -1 : a.e.atISO > b.e.atISO ? 1 : a.index - b.index));
  for (const { e } of ordered) latest.set(e.itemId, e);
  const promotedItemIds = items
    .filter((i) => i.dayId === dayId && i.kind !== 'bench' && i.status !== 'dropped')
    .filter((i) => latest.get(i.id)?.type === 'promoted')
    .map((i) => i.id);
  const promotedCount = promotedItemIds.length;
  return {
    dayId,
    cap,
    promotedCount,
    promotedItemIds,
    exceeded: promotedCount > cap,
    overBy: Math.max(0, promotedCount - cap),
  };
}
