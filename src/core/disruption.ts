// Disruption reflow. Turns a disruption (a delay, a cancellation, a missed
// booking) into a plan: the reflow result plus the same story in plain
// traveler words, generated from the actual items so every name and time
// in a line comes from the data.
//
// Built on reflowDay, so the invariants carry over: bookings never move,
// squeezes are reported instead of silent overlaps, protected spans are
// never filled, and undo restores the exact prior state.
//
// Travel time is never invented. The missed booking analysis asks
// leaveby.ts what can be said with travel time unknown; when the answer
// is unknown, the line says so.
//
// Purity: inputs are never mutated, and nothing reads the clock except
// through options.atISO (reflowDay's own default applies when it is not
// passed).
import type { Day, Item, ItemEvent } from './types';
import { newId } from './types';
import { reflowDay, type ReflowOptions, type ReflowResult, type ReflowSqueeze } from './reflow';
import { computeLeaveBy, type Pacing } from './leaveby';
import { minutesToLabel } from './time';
import { benchFitsGap } from './derive';
import { rankBench } from './bench';

export type DisruptionKind = 'delay' | 'cancel' | 'missed';

export interface Disruption {
  kind: DisruptionKind;
  itemId: string;
  /** Minutes late. Used by 'delay'; for 'missed' it is the knock on delay
   *  the traveler expects after the missed booking (defaults to 0). */
  delayMin?: number;
  note?: string;
}

export interface DisruptionOptions {
  /** The moment the plan is made, in minutes after local midnight.
   *  Defaults to the disrupted item's start time. */
  nowMinutes?: number;
  atISO?: string;
  makeId?: (prefix: string) => string;
  /** Traveler pacing; scales the buffer in the missed booking leave by
   *  analysis, following the LeaveByContext pattern (an input, never a
   *  storage read in core). Default balanced, which reproduces the
   *  pre pacing disruption output exactly. */
  pacing?: Pacing;
  /** Branch selections for the day, forwarded to the reflow so branch
   *  alternatives are protected there as they are in the views.
   *  Callers that plan from a branch visible item list already get
   *  the protection from the filtering; callers planning from a full
   *  list pass this so the engine can tell the chosen side from the
   *  alternatives. */
  branchSelections?: Map<string, string | null>;
}

/**
 * A bench idea offered to fill the time a cancellation freed. The
 * placement (startMin / endMin) sits at the start of the freed span
 * for the candidate's own duration; spanEndMin is the freed span's
 * end, so a consumer can recheck the fit (durationMin must fit
 * spanEndMin - startMin) without re-deriving the span.
 */
export interface RefillOffer {
  itemId: string;
  dayId: string;
  title: string;
  /** Placement start: the freed span's start. */
  startMin: number;
  /** Placement end: startMin + durationMin. */
  endMin: number;
  /** The candidate's effective duration. */
  durationMin: number;
  /** The freed span's end. */
  spanEndMin: number;
}

export interface DisruptionPlan {
  /** The item the disruption targets: the plan's own identity, so a
   *  consumer never has to guess which booking a plan is about from
   *  what its shifts, drops, or events happen to mention. */
  targetItemId: string;
  /** The disruption kind the plan was computed for. */
  kind: DisruptionKind;
  result: ReflowResult;
  /** Items that end up dropped: the cancelled item, or bench items the
   *  reflow dropped to make room. */
  droppedItemIds: string[];
  squeezes: ReflowSqueeze[];
  /** The whole story in traveler words, in the order it unfolds. */
  plainEnglish: string[];
  /** Ideas that fit the time a cancellation freed, best first,
   *  at most three. Present only on a 'cancel' plan whose cancelled
   *  item held a timed span at least one bench idea fits; absent
   *  (undefined) otherwise, so every other plan is unchanged. */
  refillOffers?: RefillOffer[];
}

function atLabel(item: Item): string {
  return item.startMin === null ? '' : minutesToLabel(item.startMin) + ' ';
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

/** Bookings never move; the ones that carry cutoffs are named with them so the delay's reach is visible. */
function flaggedBookingLines(result: ReflowResult): string[] {
  return result.flaggedBookings
    .filter((b) => b.cutoffs.length > 0)
    .map(
      (b) =>
        b.title +
        ' does not move' +
        (b.startMin === null ? '' : ' (' + minutesToLabel(b.startMin) + ')') +
        '. Its cutoffs: ' +
        b.cutoffs.map((c) => c.label + ' ' + c.atISO.replace('T', ' ').replace(/:00(\.\d+)?Z?$/, '')).join(', ') +
        '.',
    );
}

function consequenceLines(result: ReflowResult): string[] {
  return [
    ...shiftLines(result),
    ...flaggedBookingLines(result),
    // Squeeze messages are already plain language with names and times.
    ...result.squeezes.map((s) => s.message),
    ...dropLines(result),
  ];
}

function reflowOptions(options: DisruptionOptions): ReflowOptions {
  return { atISO: options.atISO, makeId: options.makeId, branchSelections: options.branchSelections };
}

export function planDisruption(
  day: Day,
  items: Item[],
  disruption: Disruption,
  options: DisruptionOptions = {},
): DisruptionPlan {
  const target = items.find((i) => i.id === disruption.itemId && i.dayId === day.id);
  if (!target) {
    throw new Error('Disruption item is not on this day: ' + disruption.itemId);
  }
  const now = options.nowMinutes ?? target.startMin ?? 0;
  const opts = reflowOptions(options);
  const noteLine = disruption.note ? ['Note: ' + disruption.note] : [];

  if (disruption.kind === 'delay') {
    const delay = disruption.delayMin ?? 0;
    const result = reflowDay(day, items, delay, now, opts);
    const plainEnglish: string[] = [];
    if (delay > 0) {
      plainEnglish.push(
        'Your ' + atLabel(target) + target.title + ' is running ' + Math.round(delay) + ' minutes late.',
      );
    } else {
      plainEnglish.push('No delay to apply to ' + target.title + '.');
    }
    plainEnglish.push(...noteLine, ...consequenceLines(result));
    return {
      targetItemId: target.id,
      kind: disruption.kind,
      result,
      droppedItemIds: result.drops.map((d) => d.itemId),
      squeezes: result.squeezes,
      plainEnglish,
    };
  }

  if (disruption.kind === 'cancel') {
    // A cancellation moves nothing later; it only removes the item. Start
    // from the identity reflow and record the drop on it, so the result
    // keeps the ReflowResult shape and undoReflow restores the item.
    const result = reflowDay(day, items, 0, now, opts);
    const atISO = options.atISO ?? new Date().toISOString();
    const makeId = options.makeId ?? newId;
    result.items = result.items.map((i) => (i.id === target.id ? { ...i, status: 'dropped' as const } : i));
    result.drops = [{ itemId: target.id, title: target.title, previousStatus: target.status }];
    result.undo.kind = 'cancel';
    result.undo.entries = [
      {
        itemId: target.id,
        startMin: target.startMin,
        endMin: target.endMin,
        status: target.status,
        after: { startMin: target.startMin, endMin: target.endMin, status: 'dropped' },
      },
    ];
    const event: ItemEvent = {
      id: makeId('evt'),
      tripId: target.tripId,
      itemId: target.id,
      type: 'dropped',
      atISO,
      detail: 'Cancelled' + (disruption.note ? ': ' + disruption.note : ' by the traveler'),
    };
    result.events = [event];
    const plainEnglish: string[] = ['Your ' + atLabel(target) + target.title + ' is cancelled.'];
    let refillOffers: RefillOffer[] | undefined;
    if (target.startMin !== null && target.endMin !== null && target.endMin > target.startMin) {
      plainEnglish.push(
        'That leaves ' + minutesToLabel(target.startMin) + ' to ' + minutesToLabel(target.endMin) + ' open.',
      );
      // Freed time refill: the cancelled item's own span is the one
      // fillable span here (it is freed because the traveler cancelled
      // the item that held it). Ideas that fit it are offered,
      // ranked with a neutral context; benchFitsGap already decided
      // fit, ranking only orders. Protected do nothing spans are not
      // involved: this span was held by the cancelled item itself.
      const span = {
        startMin: target.startMin,
        endMin: target.endMin,
        minutes: target.endMin - target.startMin,
      };
      const candidates = items.filter(
        (i) =>
          i.dayId === day.id &&
          i.kind === 'bench' &&
          i.status === 'planned' &&
          i.id !== target.id &&
          benchFitsGap(i, span),
      );
      const ranked = rankBench(candidates, span.minutes, {
        weather: 'unknown',
        energy: 'medium',
        indoorsOnly: false,
      });
      const offers: RefillOffer[] = ranked.slice(0, 3).map((match) => {
        const durationMin = match.effectiveDurationMin;
        return {
          itemId: match.item.id,
          dayId: day.id,
          title: match.item.title,
          startMin: span.startMin,
          endMin: span.startMin + durationMin,
          durationMin,
          spanEndMin: span.endMin,
        };
      });
      if (offers.length > 0) {
        refillOffers = offers;
        for (const offer of offers) {
          plainEnglish.push(
            offer.title +
              ' from the bench fits the open time, ' +
              minutesToLabel(offer.startMin) +
              ' to ' +
              minutesToLabel(offer.endMin) +
              '.',
          );
        }
      }
    }
    plainEnglish.push(...noteLine);
    return {
      targetItemId: target.id,
      kind: disruption.kind,
      result,
      droppedItemIds: [target.id],
      squeezes: result.squeezes,
      plainEnglish,
      ...(refillOffers ? { refillOffers } : {}),
    };
  }

  // missed: the booking stays exactly where it is (reflowDay never moves
  // bookings) and is marked with a 'missed' event; the item's own status
  // and times are untouched. Later anchors shift by the knock on delay
  // through the same reflow as a delay disruption.
  const delay = disruption.delayMin ?? 0;
  const result = reflowDay(day, items, delay, now, opts);
  result.undo.kind = 'missed';
  const atISO = options.atISO ?? new Date().toISOString();
  const makeId = options.makeId ?? newId;
  const mark: ItemEvent = {
    id: makeId('evt'),
    tripId: target.tripId,
    itemId: target.id,
    type: 'missed',
    atISO,
    detail: 'Missed: "' + target.title + '" was not taken. The booking stays on the plan for the record.',
  };
  result.events = [mark, ...result.events];

  const plainEnglish: string[] = ['You missed your ' + atLabel(target) + target.title + '.'];
  if (target.startMin !== null) {
    plainEnglish.push(target.title + ' stays on the plan at ' + minutesToLabel(target.startMin) + ' for the record.');
  }
  plainEnglish.push(...noteLine, ...consequenceLines(result));

  // What becomes impossible: later planned anchors whose leave by is
  // already past even before any travel time is counted. leaveby.ts with
  // travel time unknown answers exactly that much and no more, through
  // lateOnBufferAlone; the line names the unknown travel time rather than
  // guessing it. Both lateOnBufferAlone and the leave by in the line
  // (start minus leaveBy.bufferMin) use the pacing scaled buffer, so
  // they agree with every other pacing threaded surface.
  const nowUtcMs = options.atISO ? Date.parse(options.atISO) || Date.now() : Date.now();
  const targetStart = target.startMin ?? Number.NEGATIVE_INFINITY;
  const laterAnchors = result.items
    .filter(
      (i) =>
        i.dayId === day.id &&
        i.kind === 'anchor' &&
        i.status === 'planned' &&
        i.startMin !== null &&
        i.startMin > targetStart,
    )
    .sort((a, b) => (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder);
  for (const anchor of laterAnchors) {
    const leaveBy = computeLeaveBy(
      anchor,
      { travelMin: null },
      { nowMin: now, nowUtcMs, pacing: options.pacing },
    );
    if (leaveBy.status === 'unknown' && leaveBy.reason === 'travel-time-unknown' && leaveBy.lateOnBufferAlone) {
      plainEnglish.push(
        anchor.title +
          ' at ' +
          minutesToLabel(anchor.startMin as number) +
          ' looks impossible now: you would have had to leave by ' +
          minutesToLabel((anchor.startMin as number) - leaveBy.bufferMin) +
          ' even with no travel time counted, and the travel time from here is unknown.',
      );
    }
  }

  return {
    targetItemId: target.id,
    kind: disruption.kind,
    result,
    droppedItemIds: result.drops.map((d) => d.itemId),
    squeezes: result.squeezes,
    plainEnglish,
  };
}
