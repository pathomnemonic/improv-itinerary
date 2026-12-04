// Alerts. Pure planning of the notifications the app should send,
// reusing the surfaces that already exist: the candidate shape mirrors
// the JIT card (core/jit.ts), and delivery is the one existing
// notification path (services/capabilities.ts NotifyService, driven by
// services/alert-dispatch.ts). Nothing here sends anything, reads a
// clock, or mutates its input: "now" arrives as minutes after local
// midnight on the day, exactly as the behind schedule assessment takes
// it.
//
// Three trigger families, in this order, capped at MAX_ALERTS:
//   behind: the traveler is behind schedule (core/behind-schedule.ts)
//     and the delay matters: something later can still be reflowed, or
//     a later booking is at risk. A behind reading with nothing at
//     risk and nothing left to reflow is not news worth a buzz.
//   leaveby: the next timed booking or anchor on the day has a leave
//     by minute (derive.leaveByMin, the same derivation the Today
//     surfaces use).
//     A leave by still in the future becomes a SCHEDULED candidate
//     (atISO set, so the notify service can fire it at that minute);
//     a leave by that has already passed while the booking has not
//     started becomes an IMMEDIATE candidate (leave now).
//   cutoff: a planned booking's cutoff falls inside the JIT cutoff
//     window (CUTOFF_WINDOW_MIN) and has not passed, read with the
//     same parsing rule jit.ts uses: a datetime on the day's own date
//     gives its minute; a date only cutoff on the day counts as 1440,
//     the end of its day.
//
// Dedupe discipline: every candidate carries a dedupeKey stable per
// episode, never per minute. The behind key names the overrun item, so
// a delay that grows minute by minute still keys the same; the leave
// by and cutoff keys name the booking (and the cutoff) they are about.
// Keys are alert prefixed, so this surface dedupes independently of
// the JIT cards even where the trigger is the same cutoff. Candidates
// whose dedupeKey is in sentKeys are filtered out before the cap, so a
// sent alert never consumes a slot.

import type { Branch, Day, Item } from './types';
import { assessBehindSchedule } from './behind-schedule';
import { leaveByMin, visibleUnderBranch } from './derive';
import { CUTOFF_WINDOW_MIN } from './jit';
import type { Pacing } from './leaveby';
import { addDays, minutesToLabel, minutesToLabelRelative } from './time';
import { localToUtcInZone, utcToLocalInZone } from './tz';

export type AlertKind = 'behind' | 'leaveby' | 'cutoff';

export interface AlertCandidate {
  /** Deterministic id, derived from the dedupeKey. Because the
   *  dedupeKey already carries the 'alert:' prefix, the id is the
   *  dedupeKey itself (the jit.ts pattern: 'jit:' + key there, the
   *  alert prefixed key here). */
  id: string;
  kind: AlertKind;
  title: string;
  /** One or two plain sentences. */
  body: string;
  /** The exact reason this alert exists, in plain words. */
  why: string;
  /** Stable per episode. A sent key is never sent again. */
  dedupeKey: string;
  /** When the alert fires, for a scheduled alert. When the caller
   *  supplies the day's zone (AlertInput.zone) this is the UTC instant
   *  of the leave by minute in that zone, so the notify service fires
   *  it at the right moment whatever zone the device sits in. Without
   *  a zone it stays an offsetless local datetime in the day's wall
   *  time (the booking cutoff convention: the notify service parses
   *  it with new Date()). Absent on immediate alerts. */
  atISO?: string;
}

export interface AlertInput {
  day: Day;
  /** The day's items (any status); other days' items are ignored. */
  items: readonly Item[];
  /** The day's branches. Passed through to the behind assessment,
   *  and applied to the leave by and cutoff candidates as well, so
   *  branch hidden items are treated exactly as Today treats them
   *  on every family here. */
  branches?: readonly Branch[];
  /** Minutes after local midnight on the day. */
  nowMin: number;
  /** Traveler pacing; scales the leave by buffer. */
  pacing?: Pacing;
  /** Leave by buffer for a booking that carries none of its own.
   *  Defaults to DEFAULT_ALERT_LEAVE_BUFFER_MIN. */
  defaultLeaveBufferMin?: number;
  /** The day's place zone (IANA), when the caller can resolve it
   *  (ui/journey dayZoneFor). Anchors the scheduled leave by
   *  notification to that zone instead of the device zone. */
  zone?: string | null;
  /** dedupeKeys already sent (or otherwise suppressed). */
  sentKeys?: ReadonlySet<string> | readonly string[];
}

export const MAX_ALERTS = 3;
export const DEFAULT_ALERT_LEAVE_BUFFER_MIN = 30;

function candidate(kind: AlertKind, dedupeKey: string, rest: Omit<AlertCandidate, 'id' | 'kind' | 'dedupeKey'>): AlertCandidate {
  return { id: dedupeKey, kind, dedupeKey, ...rest };
}

// ---------------------------------------------------------------------------
// Branch visibility for the leave by and cutoff families. The behind
// family gets it through assessBehindSchedule; these two apply it
// themselves, the same way now-mode.ts does: the selections map is
// built from the day's branches' selectedOptionId, and candidates are
// drawn only from the visible items.
//
// One deliberate difference from derive.visibleUnderBranch: that rule
// never hides a booking, because on the editing surfaces a booking on
// the unchosen side of a pivot must stay on the day for review and
// reassignment. An alert is not an editing surface. Buzzing a leave
// by or a cutoff for the option the traveler did not pick is a false
// alarm about a plan that is not the plan, so here a branch member on
// an unchosen option is out of the candidate set whatever its kind.
// ---------------------------------------------------------------------------
function branchSelectionsFor(input: AlertInput): Map<string, string | null> {
  const selections = new Map<string, string | null>();
  for (const branch of input.branches ?? []) {
    if (branch.dayId === input.day.id) selections.set(branch.id, branch.selectedOptionId);
  }
  return selections;
}

function isUnchosenBranchMember(item: Item, selections: Map<string, string | null>): boolean {
  if (!item.branchId || !item.branchOptionId) return false;
  const selected = selections.get(item.branchId);
  if (selected === null || selected === undefined) return false;
  return selected !== item.branchOptionId;
}

function attentionVisibleItems(input: AlertInput): Item[] {
  const selections = branchSelectionsFor(input);
  return visibleUnderBranch([...input.items], selections).filter(
    (i) => !isUnchosenBranchMember(i, selections),
  );
}

// ---------------------------------------------------------------------------
// Behind.
// ---------------------------------------------------------------------------
function behindCandidate(input: AlertInput): AlertCandidate | null {
  const assessment = assessBehindSchedule({
    day: input.day,
    items: input.items,
    branches: input.branches,
    nowMin: input.nowMin,
    ...(typeof input.defaultLeaveBufferMin === 'number'
      ? { defaultLeaveBufferMin: input.defaultLeaveBufferMin }
      : {}),
  });
  if (!assessment.behind || assessment.expectedItem === null) return null;
  if (!assessment.reflowable && assessment.bookingsAtRisk.length === 0) return null;
  const expected = assessment.expectedItem;
  const body = [assessment.summary ?? '', ...assessment.bookingsAtRisk.map((b) => b.line)]
    .filter((line) => line !== '')
    .join(' ');
  return candidate('behind', 'alert:behind:' + input.day.id + ':' + expected.itemId, {
    title: 'Running behind',
    body,
    why:
      'You are ' +
      assessment.behindMin +
      ' minutes behind: ' +
      expected.title +
      ' was due to end at ' +
      minutesToLabel(expected.plannedEndMin) +
      ' and is not marked done.',
  });
}

// ---------------------------------------------------------------------------
// Leave by. Only the next timed booking or anchor on the day earns a
// candidate: one leave by alert at a time, for the timed commitment
// that comes first. Anchors are candidates on the same terms as
// bookings: the traveler has to leave for a timed tour or visit too,
// and skipping an earlier anchor in favor of a later booking would
// name the wrong departure.
// ---------------------------------------------------------------------------
// A minute of the day as HH:MM, wrapped into the day: minutes at or
// past 1440 (a booking that starts past midnight can leave by then)
// and negative minutes both land on a real clock reading, and the
// date shift is carried separately by leaveByAtISO. The unwrapped
// form printed hours of 24 and up, an atISO no parser accepts.
function hhMm(min: number): string {
  const wrapped = ((Math.round(min) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const mm = String(wrapped % 60).padStart(2, '0');
  return hh + ':' + mm;
}

// The instant a leave by minute on the day fires at. With the day's
// zone, the UTC instant of that wall minute in the zone (minutes
// outside the day resolve across midnight inside the conversion).
// Without one, an offsetless datetime on the date the minute actually
// falls on, which may be the day before or after the day itself.
function leaveByAtISO(dayDate: string, leaveBy: number, zone?: string | null): string {
  if (zone) {
    const instant = localToUtcInZone(zone, dayDate, leaveBy);
    if (instant) return instant;
  }
  const shift = Math.floor(leaveBy / 1440);
  return addDays(dayDate, shift) + 'T' + hhMm(leaveBy) + ':00';
}

function leaveByCandidate(input: AlertInput): AlertCandidate | null {
  const nowMin = input.nowMin;
  const next = attentionVisibleItems(input)
    .filter(
      (i) =>
        i.dayId === input.day.id &&
        (i.kind === 'booking' || i.kind === 'anchor') &&
        i.status === 'planned' &&
        i.startMin !== null &&
        Number.isFinite(i.startMin) &&
        (i.startMin as number) > nowMin,
    )
    .slice()
    .sort((a, b) => (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder)[0];
  if (!next) return null;
  const buffer =
    typeof input.defaultLeaveBufferMin === 'number' && Number.isFinite(input.defaultLeaveBufferMin)
      ? input.defaultLeaveBufferMin
      : DEFAULT_ALERT_LEAVE_BUFFER_MIN;
  const leaveBy = leaveByMin(next, buffer, input.pacing);
  if (leaveBy === null) return null;
  const startMin = next.startMin as number;
  if (leaveBy > nowMin) {
    return candidate('leaveby', 'alert:leaveby:' + input.day.date + ':' + next.id, {
      title: 'Leave by ' + minutesToLabelRelative(leaveBy),
      body: 'Leave by ' + minutesToLabelRelative(leaveBy) + ' for ' + next.title + '.',
      why:
        next.title +
        ' starts at ' +
        minutesToLabel(startMin) +
        '; leaving by ' +
        minutesToLabelRelative(leaveBy) +
        ' keeps the buffer before it.',
      atISO: leaveByAtISO(input.day.date, leaveBy, input.zone),
    });
  }
  // leaveBy <= nowMin < startMin (the filter above guarantees the
  // item has not started): the traveler should already have left.
  return candidate('leaveby', 'alert:leaveby-late:' + input.day.date + ':' + next.id, {
    title: 'Leave now',
    body:
      'Leave now for ' +
      next.title +
      ': you were due to leave by ' +
      minutesToLabelRelative(leaveBy) +
      ' for its ' +
      minutesToLabel(startMin) +
      ' start.',
    why:
      'The leave by minute for ' +
      next.title +
      ' (' +
      minutesToLabelRelative(leaveBy) +
      ') has passed and it has not started yet.',
  });
}

// ---------------------------------------------------------------------------
// Cutoffs. The three form contract behind-schedule.ts reads (its
// cutoffMinuteOnDay, reimplemented small here as there): a date only
// cutoff counts as the end of its day; a local datetime is wall time
// on its printed date; an absolute instant (a Z or numeric offset
// suffix) names a moment, not wall text, so it is converted into the
// day's frame (the day's zone when the caller supplies one, the
// device frame otherwise) and counts only when it lands on this day
// there. Each form is matched whole: nothing may trail a complete
// form. Clock and calendar ranges are validated: an impossible time
// (25:99) is not a minute of any day.
// ---------------------------------------------------------------------------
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

function localDateOf(d: Date, zone?: string | null): string {
  if (zone) {
    const local = utcToLocalInZone(zone, d);
    if (local) return local.dateIso;
  }
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + mm + '-' + dd;
}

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

interface CutoffHit {
  item: Item;
  label: string;
  atISO: string;
  minute: number;
  minutesUntil: number;
}

function cutoffCandidates(input: AlertInput): AlertCandidate[] {
  const hits: CutoffHit[] = [];
  const bookings = attentionVisibleItems(input)
    .filter(
      (i) =>
        i.dayId === input.day.id && i.kind === 'booking' && i.status === 'planned' && i.booking !== null,
    )
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);
  for (const item of bookings) {
    for (const cutoff of item.booking?.cutoffs ?? []) {
      const minute = cutoffMinuteOnDay(cutoff.atISO, input.day.date, input.zone);
      if (minute === null) continue;
      const minutesUntil = minute - input.nowMin;
      if (minutesUntil < 0 || minutesUntil > CUTOFF_WINDOW_MIN) continue;
      hits.push({ item, label: cutoff.label, atISO: cutoff.atISO.trim(), minute, minutesUntil });
    }
  }
  hits.sort(
    (a, b) =>
      a.minutesUntil - b.minutesUntil ||
      a.item.sortOrder - b.item.sortOrder ||
      (a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
  );
  return hits.map((hit) => {
    const dedupeKey = 'alert:time:' + hit.item.id + ':' + hit.label + ':' + hit.atISO;
    const at = hit.minute === 1440 ? 'at the end of today' : 'at ' + minutesToLabel(hit.minute);
    return candidate('cutoff', dedupeKey, {
      title: hit.label,
      body: 'For "' + hit.item.title + '". The cutoff is ' + at + '.',
      why:
        'This cutoff for ' +
        hit.item.title +
        (hit.minutesUntil === 0 ? ' is now.' : ' is in ' + hit.minutesUntil + ' minutes.'),
    });
  });
}

/**
 * The alert candidates for this moment, ordered behind, leaveby,
 * cutoff, capped at MAX_ALERTS, with already sent keys filtered out
 * before the cap. Pure: the same input always gives the same
 * candidates, in the same order, and the input is never mutated.
 */
export function planAlerts(input: AlertInput): AlertCandidate[] {
  const sent = new Set<string>(input.sentKeys ?? []);
  const pool: AlertCandidate[] = [
    ...[behindCandidate(input)].filter((c): c is AlertCandidate => c !== null),
    ...[leaveByCandidate(input)].filter((c): c is AlertCandidate => c !== null),
    ...cutoffCandidates(input),
  ];
  return pool.filter((c) => !sent.has(c.dedupeKey)).slice(0, MAX_ALERTS);
}
