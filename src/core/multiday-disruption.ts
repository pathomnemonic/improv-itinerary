// Multi day disruption reflow. Builds on planDisruption (single day)
// without changing its behavior: a disruption whose day now runs past
// midnight re examines the following days, each of which starts late
// by only the ADDED past midnight spill.
//
// Spill rule: for a day, latestEnd is the max (endMin ?? startMin)
// over its planned timed items, or null when none. cross = max(0,
// latestEnd - 1440) (0 when null). followOnDelay = crossAfter -
// crossBefore. An overnight arrival already in the plan (a flight
// with endMin > 1440) contributes its crossBefore, so only the added
// minutes propagate.
//
// Bookings never move (reflowDay's invariant); follow on bookings
// inside the spill window are warned about, never shifted.
//
// Propagation never halts at a quiet day. A day with no timed planned
// items (a rest day) carries the follow on delay forward unchanged to
// the next stored day. When one or more days are skipped that way, the
// follow on lines name the day the spill actually came from by date:
// "the day before" would name the rest day, which had no plan to run
// past midnight. A day with timed items but no anchors cannot
// absorb the delay into movable items, and its own plan stays exactly
// the identity reflow (with its spill window warnings); the onward
// spill is then measured as the added past midnight spill the
// incoming delay would produce against that day's own latest end, as
// if its bookings ran that many minutes late.
// Purity: inputs are never mutated, nothing reads the clock except
// through options (passed through to planDisruption / reflowDay).
import type { Branch, Day, Item } from './types';
import {
  planDisruption,
  type Disruption,
  type DisruptionOptions,
  type DisruptionPlan,
} from './disruption';
import { reflowDay, type ReflowOptions, type ReflowResult } from './reflow';
import { dateLabel, minutesToLabel } from './time';

export interface MultiDayDisruptionInput {
  days: readonly Day[];
  items: readonly Item[];
  disruption: Disruption;
  options?: DisruptionOptions;
  /**
   * Branch records for the trip, so each following day's reflow uses
   * that day's own recorded selections instead of only the target
   * day's. When omitted the options.branchSelections map (which may
   * cover only the displayed day) is passed through to every day,
   * preserving the previous behavior for callers that do not supply
   * branches.
   */
  branches?: readonly Branch[];
}

export interface MultiDayDayPlan {
  day: Day;
  plan: DisruptionPlan;
  followOn: boolean;
  /** Minutes late this day starts because of the previous day's
   *  added spill. 0 for the target day. */
  spillInMin: number;
}

export interface MultiDayDisruptionPlan {
  targetDayId: string;
  targetItemId: string;
  kind: DisruptionPlan['kind'];
  dayPlans: MultiDayDayPlan[];
  plainEnglish: string[];
}

export function isMultiDay(plan: MultiDayDisruptionPlan): boolean {
  return plan.dayPlans.length > 1;
}

function latestEnd(items: readonly Item[]): number | null {
  let latest: number | null = null;
  for (const i of items) {
    if (i.status !== 'planned' || i.startMin === null) continue;
    const end = i.endMin ?? i.startMin;
    if (latest === null || end > latest) latest = end;
  }
  return latest;
}

function crossPastMidnight(latest: number | null): number {
  return latest === null ? 0 : Math.max(0, latest - 1440);
}

function addedSpill(before: readonly Item[], after: readonly Item[]): number {
  return crossPastMidnight(latestEnd(after)) - crossPastMidnight(latestEnd(before));
}

/** The onward spill out of a day nothing can shift on (no anchors):
 *  the added past midnight spill the incoming delay would produce
 *  against the day's own latest end. 0 when the day has no timed end
 *  or the delayed end still stays inside the day. */
function spillThroughUnshiftableDay(items: readonly Item[], delayIn: number): number {
  const latest = latestEnd(items);
  if (latest === null) return 0;
  return crossPastMidnight(latest + delayIn) - crossPastMidnight(latest);
}

function shiftLines(result: ReflowResult): string[] {
  return result.shifts.map(
    (s) =>
      s.title +
      ' moves from ' +
      minutesToLabel(s.fromStartMin) +
      ' to ' +
      minutesToLabel(s.toStartMin) +
      '.',
  );
}

function dropLines(result: ReflowResult): string[] {
  return result.drops.map((d) => d.title + " drops off today's plan.");
}

function consequenceLines(result: ReflowResult): string[] {
  return [
    ...shiftLines(result),
    ...result.squeezes.map((s) => s.message),
    ...dropLines(result),
  ];
}

function reflowOptions(options: DisruptionOptions): ReflowOptions {
  return { atISO: options.atISO, makeId: options.makeId, branchSelections: options.branchSelections };
}

function reflowOptionsForDay(
  options: DisruptionOptions,
  dayId: string,
  branches: readonly Branch[] | undefined,
): ReflowOptions {
  // When branch records are supplied, build a per day selections map
  // from the branches that belong to this day, so each following day
  // uses its own recorded selections. When no branches are supplied,
  // fall back to the caller's branchSelections (the previous
  // behavior: usually the target day's selections only).
  if (branches) {
    const dayBranches = branches.filter((b) => b.dayId === dayId);
    const selections = new Map(
      dayBranches.map((b) => [b.id, b.selectedOptionId] as const),
    );
    return { atISO: options.atISO, makeId: options.makeId, branchSelections: selections };
  }
  return { atISO: options.atISO, makeId: options.makeId, branchSelections: options.branchSelections };
}

export function planMultiDayDisruption(input: MultiDayDisruptionInput): MultiDayDisruptionPlan {
  const { disruption } = input;
  const options: DisruptionOptions = input.options ?? {};
  const days = [...input.days].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const items = input.items;
  const branches = input.branches;

  const targetIndex = days.findIndex((d) =>
    items.some((i) => i.id === disruption.itemId && i.dayId === d.id),
  );
  if (targetIndex < 0) {
    throw new Error('Disruption item is not on this day: ' + disruption.itemId);
  }
  const targetDay = days[targetIndex];
  const targetDayItems = items.filter((i) => i.dayId === targetDay.id);
  const targetPlan = planDisruption(targetDay, targetDayItems, disruption, options);

  const dayPlans: MultiDayDayPlan[] = [
    { day: targetDay, plan: targetPlan, followOn: false, spillInMin: 0 },
  ];
  const plainEnglish: string[] = [...targetPlan.plainEnglish];

  let followOnDelay = addedSpill(targetDayItems, targetPlan.result.items);
  // The stored day whose plan produced the current followOnDelay.
  // Rest days carry it forward without becoming its source.
  let spillFromIndex = targetIndex;

  for (let idx = targetIndex + 1; idx < days.length && followOnDelay > 0; idx++) {
    const nextDay = days[idx];
    const nextDayItems = items.filter((i) => i.dayId === nextDay.id);
    const timedPlanned = nextDayItems.filter(
      (i) => i.status === 'planned' && i.startMin !== null,
    );
    // A day with nothing timed planned (a rest day) does not end the
    // chain: the delay carries forward unchanged to the next day.
    if (timedPlanned.length === 0) continue;

    const anchorsExist = timedPlanned.some((i) => i.kind === 'anchor');
    const reflowDelay = anchorsExist ? followOnDelay : 0;
    const result = reflowDay(
      nextDay,
      nextDayItems,
      reflowDelay,
      0,
      reflowOptionsForDay(options, nextDay.id, branches),
    );

    // The spill source in traveler words: "the day before" only when
    // the source really is the day before; a dated name when rest or
    // skipped days sit between the source and this day.
    const adjacent = idx === spillFromIndex + 1;
    const spillSource = adjacent ? null : dateLabel(days[spillFromIndex].date);
    const warnings = timedPlanned
      .filter((i) => i.kind === 'booking' && (i.startMin as number) < followOnDelay)
      .sort((a, b) => (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder)
      .map(
        (i) =>
          i.title +
          ' is at ' +
          minutesToLabel(i.startMin as number) +
          (adjacent
            ? ", while the previous day's plan now runs past midnight."
            : ', while ' + spillSource + "'s plan now runs past midnight."),
      );

    const followOnLines: string[] = [
      adjacent
        ? 'Because the day before now runs past midnight, this day starts ' +
          followOnDelay +
          ' minutes late.'
        : 'Because ' +
          spillSource +
          "'s plan now runs past midnight, this day starts " +
          followOnDelay +
          ' minutes late.',
      ...consequenceLines(result),
      ...warnings,
    ];

    const firstTimed = [...timedPlanned].sort(
      (a, b) => (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder,
    )[0];
    const plan: DisruptionPlan = {
      targetItemId: firstTimed ? firstTimed.id : '',
      kind: 'delay',
      result,
      droppedItemIds: result.drops.map((d) => d.itemId),
      squeezes: result.squeezes,
      plainEnglish: followOnLines,
    };
    const isFirstFollowOn = dayPlans.length === 1;
    dayPlans.push({ day: nextDay, plan, followOn: true, spillInMin: followOnDelay });
    plainEnglish.push(
      (isFirstFollowOn ? 'The next day, ' : '') + dateLabel(nextDay.date) + ':',
      ...followOnLines,
    );

    followOnDelay = anchorsExist
      ? addedSpill(nextDayItems, result.items)
      : spillThroughUnshiftableDay(nextDayItems, followOnDelay);
    spillFromIndex = idx;
  }

  return {
    targetDayId: targetDay.id,
    targetItemId: targetPlan.targetItemId,
    kind: targetPlan.kind,
    dayPlans,
    plainEnglish,
  };
}
