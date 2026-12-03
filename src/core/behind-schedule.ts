// Behind schedule honesty. Pure assessment, no mutation: given the
// day's items and branches, the plan's expected position at a now
// instant, it states how far behind the traveler is in plain minutes,
// which later bookings are still fine, which are at risk and why, and
// which bench ideas no longer fit the remaining gaps. Bookings never
// move here: nothing in the result is a changed item, only words and
// verdicts. Applying any of it is the existing disruption / reflow
// flow's job (core/disruption.ts, core/reflow.ts), never this module's.
//
// How "behind" is derived, honestly and only from the plan:
//   The expected position is the plan's own position at now (the same
//   plan inferred position the journey draws): the traveler should be
//   inside a timed item, in the gap after one, or done for the day.
//   The traveler reads as behind only in one case: the most recent
//   timed anchor or booking with a stated end has ended, no later
//   timed item has started yet, and that item is still marked planned
//   (not done). Then behindMin is now minus its planned end: it was
//   due to end that many minutes ago and, per the plan, has not.
//   An item the traveler marked done never counts, however late it
//   sits in the day: done is the traveler's own signal. A point item
//   (no endMin) never counts: nobody stated when it ends, so no
//   overrun can be read off it. A point item does cover the single
//   minute it starts, though: the covering test floors every timed
//   item's end at start + 1, so at the minute a point item begins
//   the traveler reads as at it, not behind whatever ran before it.
//   That one minute of grace is a decision, stated here rather than
//   left as an accident of the floor: at the minute the next thing
//   on the plan begins, the plan position is at that thing, and a
//   delay flashed for exactly that minute would cry wolf at the
//   moment the day moves on. Once the next timed item's window
//   begins, the plan position has moved on and a stale unmarked item
//   behind it no longer defines the delay.
//
// What the delay does to the rest of the day is a projection, stated
// as one: later anchors shift by behindMin (the reflow rule), bookings
// stay fixed, and each later booking is judged against the projected
// end of whatever runs before it:
//   cutoff: one of the booking's own cutoffs (on this day's date)
//     passes at or before that projected end, so the traveler would
//     still be busy when the cutoff passes.
//   fixed-start: that projected end is past the booking's fixed
//     start, or past the minute the traveler would have to leave for
//     it (its start minus its leave by buffer, the item's own
//     leaveByBufferMin or the caller's default).
//   otherwise the booking is fine, with the clear minutes before it
//     stated. Travel time is never invented: no verdict here claims
//     a journey time, only the plan's own times, buffers, and cutoffs.
//
// Bench ideas: an idea counts as no longer fitting only when it fit
// some gap left today on the original plan (from now) and fits no
// gap left on the projected plan, protected do nothing spans cut out
// of both. An idea that never fit today is not news and is not listed.
//
// Date honesty: a now instant names a date as well as a time of
// day. When an instant is supplied and its local date is not this
// day's date, it says nothing about this day (the day has not
// started, or is already past), so the assessment is not behind
// however the wall clock minutes alone would read. nowMin carries
// no date and cannot be checked this way; hosts that only have
// minutes must mount this assessment on the actual today (the
// Today view does exactly that).
//
// Zone honesty: when a place zone is supplied with the now instant
// and the runtime cannot resolve it, both readings above (the wall
// minute and the local date) fall back to the device's own frame.
// That fallback is named on the result (zoneFallback) rather than
// left silent: a verdict computed in the device frame must not pass
// as a verdict computed in the place's frame. The fallback values
// themselves are unchanged; with no zone supplied, or minutes only,
// the device frame reading stands with nothing to report.
//
// Buffer honesty: a booking with no leave by buffer of its own is
// judged with the caller's default buffer, and any line that states
// the resulting leave by minute says so ("allowing a 30 minute
// buffer"). A line resting on the item's own leaveByBufferMin
// states the minute unqualified: that one is a fact about the
// booking. A buffer from either source counts only when it is a
// finite, nonnegative minute count (isValidMinutes, the leaveby
// rule): a negative buffer would move the judged leave by minute
// after the booking's start and manufacture slack, so an invalid
// value is never honored; the booking is judged with the default
// instead, and the line names the default as usual.
//
// Slack honesty: a fine booking's slackMin is the usable clear
// time, measured to the minute the traveler would have to leave
// for it (start minus its leave by buffer), not to its fixed
// start. The line states both numbers, the clear minutes before
// the start and how many of them run out at the leave by minute.
//
// Purity: inputs are never mutated, and nothing reads the clock
// except through the given now instant (nowMin wins over now for
// the minute of day; a supplied instant still supplies the date
// for the honesty check above — the mixed precedence is stated on
// the input type, on the two clock fields themselves).
import type { Branch, Day, Item } from './types';
import {
  benchFitsGap,
  gapsForDay,
  isTimed,
  timedItems,
  visibleUnderBranch,
} from './derive';
import { durationWords, minutesToLabel } from './time';
import { isValidMinutes } from './leaveby';
import { utcToLocalInZone } from './tz';

export const DEFAULT_BEHIND_LEAVE_BUFFER_MIN = 30;

/**
 * A place zone that was supplied but could not be resolved, and the
 * frame the reading used instead. The same shape is reported by
 * core/checks, whose fallback frame is UTC.
 */
export interface ZoneFallbackDiagnostic {
  /** The zone that was supplied and could not be resolved. */
  zone: string;
  /** The frame the reading fell back to: the device zone here. */
  frame: 'utc' | 'device';
}

export interface BehindScheduleInput {
  day: Day;
  /** The day's items (any status); other days' items are ignored. */
  items: readonly Item[];
  /** The day's branches; selections hide unchosen options exactly as
   *  Today does (derive.visibleUnderBranch). Optional. */
  branches?: readonly Branch[];
  /** The now instant. A string is parsed with Date.parse semantics;
   *  its local wall time gives the minute of the day. When nowMin is
   *  also supplied, this instant still supplies the calendar date
   *  for the date honesty veto, even though nowMin wins for the
   *  minute: the precedence is mixed on purpose (see nowMin). */
  now?: Date | string;
  /** Minutes after local midnight. Wins over now when finite — for
   *  the minute of day only. The mixed precedence, stated plainly:
   *  minutes come from nowMin, but a supplied now instant still
   *  vetoes on its date, so a pair naming different days reads its
   *  minute from one clock and its date from the other. Callers
   *  should pass one clock or the other; the pair exists for hosts
   *  (and tests) that hold both and accept that split. */
  nowMin?: number;
  /** The day's place zone (IANA), when the caller can resolve it
   *  (ui/journey dayZoneFor): the instant's date honesty check and
   *  its wall minute are then read in the place zone, not the device
   *  zone. Without it, the device frame reading stands. A supplied
   *  zone the runtime cannot resolve also reads in the device frame,
   *  and the result names that fallback (zoneFallback). */
  zone?: string | null;
  /** Leave by buffer for a booking that carries none of its own.
   *  Defaults to DEFAULT_BEHIND_LEAVE_BUFFER_MIN. */
  defaultLeaveBufferMin?: number;
}

export type BookingRiskReason = 'cutoff' | 'fixed-start';

export interface BookingBehindVerdict {
  itemId: string;
  title: string;
  startMin: number;
  /** Usable clear minutes on a fine verdict: between the projected
   *  end of what runs before this booking and the minute the
   *  traveler would have to leave for it (its start minus its leave
   *  by buffer). The line also states the larger clear minutes
   *  before the fixed start itself. Present on fine verdicts. */
  slackMin?: number;
  /** Present on at risk verdicts only. */
  reason?: BookingRiskReason;
  /** The verdict in traveler words, naming the times it rests on. */
  line: string;
}

export interface BenchNoLongerFit {
  itemId: string;
  title: string;
  /** The duration the fit check used: the item's own, or 60 when it
   *  states none (the benchFitsGap rule). */
  effectiveDurationMin: number;
  /** Where effectiveDurationMin came from: the idea's own stated
   *  duration, or the one hour default the fit check assumed. The
   *  line follows the source: an assumed duration is worded as an
   *  assumption ("assuming one hour"), never stated as the idea's
   *  own fact. */
  durationSource: 'own' | 'default';
  line: string;
}

export interface BehindScheduleAssessment {
  behind: boolean;
  /** Whole minutes behind; 0 when not behind. */
  behindMin: number;
  nowMin: number;
  /** The item that should have ended: the expected position the
   *  delay is read from. Null when not behind. */
  expectedItem: {
    itemId: string;
    title: string;
    plannedStartMin: number;
    plannedEndMin: number;
  } | null;
  bookingsFine: BookingBehindVerdict[];
  bookingsAtRisk: BookingBehindVerdict[];
  benchNoLongerFit: BenchNoLongerFit[];
  /** True only when a later planned timed item remains today for a
   *  reflow to act on. When the overrun item was the day's last, the
   *  traveler can still read as behind (it ended late and was never
   *  marked done), but there is nothing left to reflow: surfaces
   *  must not offer one (phase 1 capture: at 22:45, with the Next
   *  card reading nothing scheduled next, the card still offered
   *  "Reflow the rest of today" for a dinner that ended at 22:30). */
  reflowable: boolean;
  /** The whole assessment in traveler words, delay first. Empty
   *  when not behind. */
  plainLines: string[];
  /** The first plain line, for a one line surface. Null when not
   *  behind. */
  summary: string | null;
  /** Set when a place zone was supplied with the now instant but
   *  could not be resolved, so the minute and the date behind this
   *  assessment were read in the device's frame, not the place's.
   *  Null when no zone was supplied, when the zone resolved, or
   *  when no instant was supplied for the zone to act on. */
  zoneFallback: ZoneFallbackDiagnostic | null;
}

/** The local calendar date of an instant, as YYYY-MM-DD, in the
 *  same local terms resolveNowMin reads its wall time in: the day's
 *  place zone when one is supplied, the device zone otherwise. A
 *  supplied zone that cannot be resolved reads the device date;
 *  the assessment names that fallback (zoneFallbackFor). */
function localDateOf(d: Date, zone?: string | null): string {
  if (zone) {
    const local = utcToLocalInZone(zone, d);
    if (local) return local.dateIso;
  }
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + mm + '-' + dd;
}

/** minutesToLabel wraps minute 1440 to "12:00 AM", the start of a
 *  day; an end of day cutoff is midnight at the end of this day. */
function cutoffLabel(atMin: number): string {
  return atMin === 1440 ? 'midnight (end of day)' : minutesToLabel(atMin);
}

function resolveNowMin(input: BehindScheduleInput): number {
  if (typeof input.nowMin === 'number' && Number.isFinite(input.nowMin)) {
    return Math.floor(input.nowMin);
  }
  if (input.now !== undefined) {
    const d = input.now instanceof Date ? input.now : new Date(input.now);
    if (Number.isFinite(d.getTime())) {
      if (input.zone) {
        const local = utcToLocalInZone(input.zone, d);
        if (local) return local.minutes;
        // The zone could not be resolved: the device minute stands,
        // and the result names the fallback (zoneFallbackFor).
      }
      return d.getHours() * 60 + d.getMinutes();
    }
  }
  return Number.NaN;
}

// The three cutoff forms, each matched whole: nothing may trail a
// complete form, so a string that merely starts like a cutoff is
// unreadable rather than read as its prefix. Clock and calendar
// ranges are validated in cutoffMinuteOnDay: an impossible time
// (25:99) is not a minute of any day.
const CUTOFF_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CUTOFF_LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;
const CUTOFF_INSTANT_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2}|[+-]\d{2})$/;

function validDateParts(year: number, month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 1;
}

function validClockParts(hour: number, minute: number, second: number): boolean {
  return hour <= 23 && minute <= 59 && second <= 59;
}

/** The zone fallback diagnostic for an input, or null. Both readers
 *  (resolveNowMin, localDateOf) consult utcToLocalInZone for the
 *  supplied instant, and it returns null exactly when the zone
 *  cannot be resolved for that instant, so one probe settles
 *  whether the device frame fallback happened. With no instant
 *  (minutes only) the zone is never consulted: nothing fell back,
 *  and there is nothing to report. An unusable instant reads no
 *  frame at all, so it reports nothing either. */
function zoneFallbackFor(input: BehindScheduleInput): ZoneFallbackDiagnostic | null {
  if (!input.zone || input.now === undefined) return null;
  const d = input.now instanceof Date ? input.now : new Date(input.now);
  if (!Number.isFinite(d.getTime())) return null;
  return utcToLocalInZone(input.zone, d) === null
    ? { zone: input.zone, frame: 'device' }
    : null;
}

/** A booking cutoff as a minute of this day, or null when the cutoff
 *  is not readable as a time on the day's own date. Three explicit
 *  forms: a date only cutoff counts as the end of its day (the
 *  jit.ts rule); a local datetime is wall time on its printed date;
 *  an absolute instant (a Z or numeric offset suffix) names a moment,
 *  not wall text, so it is converted into the day's frame (the
 *  place zone when supplied, the device frame otherwise, the same
 *  frames localDateOf reads) and counts only when it lands on this
 *  day there. */
function cutoffMinuteOnDay(raw: string, dayDate: string, zone?: string | null): number | null {
  const text = (raw ?? '').trim();
  const dateOnly = CUTOFF_DATE_RE.exec(text);
  if (dateOnly) {
    if (!validDateParts(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]))) return null;
    return text === dayDate ? 1440 : null;
  }
  const instant = CUTOFF_INSTANT_RE.exec(text);
  if (instant) {
    if (
      !validDateParts(Number(instant[1]), Number(instant[2]), Number(instant[3])) ||
      !validClockParts(Number(instant[4]), Number(instant[5]), Number(instant[6] ?? 0))
    ) {
      return null;
    }
    const d = new Date(text.replace(' ', 'T'));
    if (!Number.isFinite(d.getTime())) return null;
    if (localDateOf(d, zone) !== dayDate) return null;
    if (zone) {
      const local = utcToLocalInZone(zone, d);
      if (local) return local.minutes;
    }
    return d.getHours() * 60 + d.getMinutes();
  }
  const local = CUTOFF_LOCAL_RE.exec(text);
  if (local) {
    if (
      !validDateParts(Number(local[1]), Number(local[2]), Number(local[3])) ||
      !validClockParts(Number(local[4]), Number(local[5]), Number(local[6] ?? 0))
    ) {
      return null;
    }
    const printedDate = local[1] + '-' + local[2] + '-' + local[3];
    return printedDate === dayDate ? Number(local[4]) * 60 + Number(local[5]) : null;
  }
  return null;
}

function notBehind(
  nowMin: number,
  zoneFallback: ZoneFallbackDiagnostic | null = null,
): BehindScheduleAssessment {
  return {
    behind: false,
    behindMin: 0,
    nowMin,
    expectedItem: null,
    bookingsFine: [],
    bookingsAtRisk: [],
    benchNoLongerFit: [],
    reflowable: false,
    plainLines: [],
    summary: null,
    zoneFallback,
  };
}

export function assessBehindSchedule(input: BehindScheduleInput): BehindScheduleAssessment {
  const zoneFallback = zoneFallbackFor(input);
  const nowMin = resolveNowMin(input);
  if (!Number.isFinite(nowMin)) return notBehind(0, zoneFallback);
  const day = input.day;
  // Date honesty: a supplied now instant whose local date is not
  // this day's date rejects the assessment outright (see header).
  if (input.now !== undefined) {
    const d = input.now instanceof Date ? input.now : new Date(input.now);
    if (Number.isFinite(d.getTime()) && localDateOf(d, input.zone) !== day.date)
      return notBehind(nowMin, zoneFallback);
  }
  const selections = new Map<string, string | null>();
  for (const branch of input.branches ?? []) {
    if (branch.dayId === day.id) selections.set(branch.id, branch.selectedOptionId);
  }
  const dayItems = input.items.filter((i) => i.dayId === day.id);
  const visible = visibleUnderBranch(dayItems, selections);

  // The plan's expected position: timed anchors and bookings in time
  // order (timedItems already excludes bench and dropped items).
  const timed = timedItems(visible);
  // The end floor (start + 1) is deliberate: it gives every timed
  // item, point items included, the minute it starts as covering.
  // The header states that one minute of grace as a decision.
  const covering = timed.find((i) => {
    const start = i.startMin as number;
    const end = Math.max(i.endMin ?? start, start + 1);
    return start <= nowMin && nowMin < end;
  });
  if (covering) return notBehind(nowMin, zoneFallback);

  // The most recent timed item that has ended by now.
  let expectedIndex = -1;
  for (let idx = 0; idx < timed.length; idx++) {
    const item = timed[idx];
    const end = item.endMin ?? (item.startMin as number);
    if (end <= nowMin) expectedIndex = idx;
  }
  if (expectedIndex === -1) return notBehind(nowMin, zoneFallback);
  const expected = timed[expectedIndex];
  // Only a still planned item with a stated end can be overrun.
  if (expected.status !== 'planned' || expected.endMin === null)
    return notBehind(nowMin, zoneFallback);
  const behindMin = Math.round(nowMin - expected.endMin);
  if (behindMin <= 0) return notBehind(nowMin, zoneFallback);

  // The lead line names a possible overrun the plan shows, not a
  // delay asserted as fact: the only evidence is an item the plan
  // says ended and nobody marked done, and the line says exactly
  // that, after the framing.
  const plainLines: string[] = [
    'The plan shows a possible overrun of ' +
      behindMin +
      ' minutes: ' +
      expected.title +
      ' was due to end at ' +
      minutesToLabel(expected.endMin) +
      ' and is not marked done.',
  ];

  // Projected rest of the day. The traveler is busy with the overrun
  // item until now; later anchors shift by the delay, bookings hold.
  const defaultBuffer = isValidMinutes(input.defaultLeaveBufferMin)
    ? input.defaultLeaveBufferMin
    : DEFAULT_BEHIND_LEAVE_BUFFER_MIN;
  const bookingsFine: BookingBehindVerdict[] = [];
  const bookingsAtRisk: BookingBehindVerdict[] = [];
  let precedingTitle = expected.title;
  let precedingEnd = nowMin;
  const later = timed.slice(expectedIndex + 1).filter((i) => i.status === 'planned');
  for (const item of later) {
    const start = item.startMin as number;
    const duration = Math.max((item.endMin ?? start) - start, 0);
    if (item.kind !== 'booking') {
      precedingTitle = item.title;
      precedingEnd = start + behindMin + duration;
      continue;
    }
    // A later booking, judged where it stands: it never moves.
    let verdict: BookingBehindVerdict | null = null;
    for (const cutoff of item.booking?.cutoffs ?? []) {
      const atMin = cutoffMinuteOnDay(cutoff.atISO, day.date, input.zone);
      if (atMin === null || atMin > precedingEnd) continue;
      verdict = {
        itemId: item.id,
        title: item.title,
        startMin: start,
        reason: 'cutoff',
        line:
          item.title +
          ' at ' +
          minutesToLabel(start) +
          ' is at risk: its ' +
          cutoff.label +
          ' cutoff is ' +
          cutoffLabel(atMin) +
          ', while ' +
          precedingTitle +
          ' is now projected to run until ' +
          minutesToLabel(precedingEnd) +
          '.',
      };
      break;
    }
    // The leave by minute this booking is judged against, and
    // whether the buffer behind it is the item's own or the default
    // (the default is named wherever the minute is stated). An own
    // buffer that is not a valid minute count is no buffer of its
    // own: the default judges, and the line says so.
    const ownBuffer = isValidMinutes(item.leaveByBufferMin) ? item.leaveByBufferMin : null;
    const buffer = ownBuffer ?? defaultBuffer;
    const leaveBy = start - buffer;
    const bufferNote = ownBuffer == null ? ' (allowing a ' + buffer + ' minute buffer)' : '';
    if (verdict === null) {
      if (precedingEnd > start || precedingEnd > leaveBy) {
        verdict = {
          itemId: item.id,
          title: item.title,
          startMin: start,
          reason: 'fixed-start',
          line:
            precedingEnd > start
              ? item.title +
                ' at ' +
                minutesToLabel(start) +
                ' is at risk: ' +
                precedingTitle +
                ' is now projected to run until ' +
                minutesToLabel(precedingEnd) +
                ', past its fixed start.'
              : item.title +
                ' at ' +
                minutesToLabel(start) +
                ' is at risk: you would have to leave for it by ' +
                minutesToLabel(leaveBy) +
                bufferNote +
                ', but ' +
                precedingTitle +
                ' is now projected to run until ' +
                minutesToLabel(precedingEnd) +
                '.',
        };
      }
    }
    if (verdict === null) {
      // Fine. slackMin is the usable clear time, to the leave by
      // minute; the line states both that and the clear minutes
      // before the fixed start itself.
      verdict = {
        itemId: item.id,
        title: item.title,
        startMin: start,
        slackMin: leaveBy - precedingEnd,
        line:
          item.title +
          ' at ' +
          minutesToLabel(start) +
          ' still looks fine: ' +
          (start - precedingEnd) +
          ' minutes clear before it starts, ' +
          (leaveBy - precedingEnd) +
          ' of them before you would have to leave for it by ' +
          minutesToLabel(leaveBy) +
          bufferNote +
          '.',
      };
      bookingsFine.push(verdict);
    } else {
      bookingsAtRisk.push(verdict);
    }
    plainLines.push(verdict.line);
    precedingTitle = item.title;
    // The projected end never moves backwards across a fixed booking:
    // whatever ran before it, projected, still occupies the traveler
    // until its own projected end, even when the booking ends sooner.
    precedingEnd = Math.max(precedingEnd, item.endMin ?? start);
  }

  // Bench ideas that fit the day as planned from now, but fit no gap
  // on the projected day.
  const originalGaps = gapsForDay(day, visible, nowMin);
  const projectedItems = visible.map((i) => {
    if (i.id === expected.id) return { ...i, endMin: nowMin };
    if (
      i.kind === 'anchor' &&
      i.status === 'planned' &&
      isTimed(i) &&
      (i.endMin ?? (i.startMin as number)) > nowMin
    ) {
      return {
        ...i,
        startMin: (i.startMin as number) + behindMin,
        endMin: i.endMin === null ? null : i.endMin + behindMin,
      };
    }
    return i;
  });
  const projectedGaps = gapsForDay(day, projectedItems, nowMin);
  const benchNoLongerFit: BenchNoLongerFit[] = [];
  const bench = visible
    .filter((i) => i.kind === 'bench' && i.status === 'planned')
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const idea of bench) {
    const fitBefore = originalGaps.some((g) => benchFitsGap(idea, g));
    if (!fitBefore) continue;
    const fitAfter = projectedGaps.some((g) => benchFitsGap(idea, g));
    if (fitAfter) continue;
    const effectiveDurationMin = idea.durationMin ?? 60;
    // An idea that states no duration is judged at one hour (the
    // benchFitsGap default), and the line says the hour was
    // assumed: stating it as the idea's own length would present
    // a guess as a fact about the traveler's plan.
    const durationSource: BenchNoLongerFit['durationSource'] = idea.durationMin == null ? 'default' : 'own';
    const line =
      idea.title +
      (durationSource === 'default'
        ? ' (assuming one hour)'
        : ' (' + durationWords(effectiveDurationMin) + ')') +
      ' no longer fits in the available time today.';
    benchNoLongerFit.push({ itemId: idea.id, title: idea.title, effectiveDurationMin, durationSource, line });
    plainLines.push(line);
  }

  return {
    behind: true,
    behindMin,
    nowMin,
    expectedItem: {
      itemId: expected.id,
      title: expected.title,
      plannedStartMin: expected.startMin as number,
      plannedEndMin: expected.endMin,
    },
    bookingsFine,
    bookingsAtRisk,
    benchNoLongerFit,
    // A reflow acts on the rest of the day: the later planned timed
    // items. None left, nothing to reflow, whatever the delay was.
    reflowable: later.length > 0,
    plainLines,
    summary: plainLines[0],
    zoneFallback,
  };
}
