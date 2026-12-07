// Check selectors for Improv Itinerary. Every function is pure over Check records
// (see core/types.ts) and takes an explicit `now` (an ISO instant) so
// timezone handling can plug in later.
//
// Rules shared by every selector:
//   - Completed checks (done === true) never appear.
//   - Results are sorted by deadline, then creation order (createdAtISO,
//     then input position as a stable tiebreak). Unparseable deadlines sort
//     last.
//   - `now` must be an ISO instant with `Z` or an explicit offset. An
//     offsetless string would be read in the host timezone, so it is
//     rejected with a RangeError.
//
// Deadline semantics: Check.deadline is an ISO date (yyyy-mm-dd), so a
// deadline covers a whole calendar day. A check is overdue once its deadline
// day has ended. If a datetime is stored instead, only its date part is used.
// The stored value is read strictly: surrounding whitespace is ignored, and
// anything that is not exactly a date or a well formed datetime (a real
// calendar date followed by a real time of day) is unparseable. An
// unparseable deadline never matches a day; where it surfaces instead is
// each selector's own documented choice (splitChecks names an explicit
// group for it, readinessForDay reports it as missing information).

import type { Check, CheckDeadlineAnchor, Day, Item, Trip } from './types';
import { timedItems } from './derive';
import { localToUtcInZone, utcToLocalInZone } from './tz';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/i;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
// A stored datetime: the date, a T or space separator, and a time of
// day (seconds and an offset optional). Only the date part is read,
// but the time part must be well formed for the value to parse at all.
const DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/i;

// ---------------------------------------------------------------------------
// Timezone seam. These two functions are the only places that decide which
// calendar day an instant belongs to and where a calendar day starts and
// ends. A selector that receives the trip's place zone (an IANA name,
// resolved by the caller through ui/journey dayZoneFor) decides in that
// zone: a deadline day is the place's own calendar day, so a cancel or
// keep decision flips at the place's midnight, not UTC midnight. With
// no zone supplied the historical UTC reading stands, so callers that
// cannot name a place keep their exact previous behavior.
//
// A supplied zone that the runtime cannot resolve is a different case
// from no zone, and it is reported, not hidden: both functions fall
// back to the UTC reading (the same values no zone would give), and
// the structured results (splitChecks, readinessForDay) carry a
// ZoneFallbackDiagnostic naming the zone that failed, so a surface
// can tell "read in UTC because no place was named" from "read in
// UTC because the place's zone failed". The list selectors return
// bare lists and cannot carry it; their callers read the same
// diagnostic from the split, which the Today surface computes with
// the same now and zone.
// ---------------------------------------------------------------------------

/**
 * A place zone that was supplied but could not be resolved, and the
 * frame the reading used instead. The same shape is reported by
 * core/behind-schedule, whose fallback frame is the device zone.
 */
export interface ZoneFallbackDiagnostic {
  /** The zone that was supplied and could not be resolved. */
  zone: string;
  /** The frame the reading fell back to: 'utc' in this module. */
  frame: 'utc' | 'device';
}

function dateKeyAt(
  instantMs: number,
  zone?: string | null,
): { key: string; zoneFallback: ZoneFallbackDiagnostic | null } {
  if (zone) {
    const local = utcToLocalInZone(zone, instantMs);
    if (local) return { key: local.dateIso, zoneFallback: null };
    return {
      key: new Date(instantMs).toISOString().slice(0, 10),
      zoneFallback: { zone, frame: 'utc' },
    };
  }
  return { key: new Date(instantMs).toISOString().slice(0, 10), zoneFallback: null };
}
/**
 * A day's start in a zone, as epoch ms: null when the conversion
 * fails. An unresolvable zone makes the Intl conversion inside tz
 * throw; a throw here is a failed conversion, so dayWindow stands
 * the UTC window instead of the throw reaching the traveler.
 */
function zonedMidnightMs(zone: string, dateKey: string): number | null {
  try {
    const iso = localToUtcInZone(zone, dateKey, 0);
    return iso === null ? null : Date.parse(iso);
  } catch {
    return null;
  }
}
function dayWindow(
  dateKey: string,
  zone?: string | null,
): { startMs: number; endMs: number; zoneFallback: ZoneFallbackDiagnostic | null } | null {
  if (zone) {
    const startMs = zonedMidnightMs(zone, dateKey);
    const nextKey = addDays(dateKey, 1);
    const endMs = nextKey === null ? null : zonedMidnightMs(zone, nextKey);
    if (startMs !== null && endMs !== null) {
      // A daylight saving day is 23 or 25 hours long; the window is
      // the place's real day, not a fixed 24 hours from its start.
      return { startMs, endMs, zoneFallback: null };
    }
    const utcStart = utcMidnightMs(dateKey);
    return utcStart === null
      ? null
      : { startMs: utcStart, endMs: utcStart + DAY_MS, zoneFallback: { zone, frame: 'utc' } };
  }
  const startMs = utcMidnightMs(dateKey);
  return startMs === null ? null : { startMs, endMs: startMs + DAY_MS, zoneFallback: null };
}

// ---------------------------------------------------------------------------
// Internal helpers (calendar math only, no timezone decisions).
// ---------------------------------------------------------------------------
function parseInstant(now: string): number {
  if (typeof now !== 'string' || !INSTANT_RE.test(now)) {
    throw new RangeError(
      'now must be an ISO instant with Z or an offset, got ' + String(now),
    );
  }
  const ms = Date.parse(now);
  if (Number.isNaN(ms)) throw new RangeError('now is not a valid instant: ' + now);
  return ms;
}
function utcMidnightMs(dateKey: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  // Rejects impossible dates such as 2024-02-30.
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    return null;
  }
  return ms;
}
function addDays(dateKey: string, days: number): string | null {
  const ms = utcMidnightMs(dateKey);
  return ms === null ? null : new Date(ms + days * DAY_MS).toISOString().slice(0, 10);
}
function dateKeyOf(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim();
  const date = DATE_ONLY_RE.exec(text);
  const dt = date === null ? DATETIME_RE.exec(text) : null;
  const m = date ?? dt;
  if (!m) return null;
  if (dt !== null) {
    // The time part must be a real time of day, not just digits in
    // the right places: "2024-05-01T25:00" is not a datetime.
    const hh = Number(dt[4]);
    const mm = Number(dt[5]);
    const ss = dt[6] === undefined ? 0 : Number(dt[6]);
    if (hh > 23 || mm > 59 || ss > 59) return null;
  }
  const key = m[1] + '-' + m[2] + '-' + m[3];
  return utcMidnightMs(key) === null ? null : key;
}
function deadlineKey(check: Check): string | null {
  return dateKeyOf(check.deadline);
}
function createdMs(check: Check): number {
  const ms = Date.parse(check.createdAtISO);
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
}
function compareKeys(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}
/** Open means not done and not closed as skipped, cancelled or not applicable. */
export function checkIsOpen(check: Check): boolean {
  if (check.done === true) return false;
  return check.status === undefined || check.status === 'open';
}
function isOpen(check: Check): boolean {
  return checkIsOpen(check);
}

// ---------------------------------------------------------------------------
// Public selectors.
// ---------------------------------------------------------------------------
/** Sort by deadline, then creation order. Does not filter. */
export function sortChecks(checks: readonly Check[]): Check[] {
  return checks
    .map((check, index) => ({ check, index, key: deadlineKey(check), created: createdMs(check) }))
    .sort(
      (a, b) =>
        compareKeys(a.key, b.key) ||
        // Infinity - Infinity is NaN, which falls through to the index.
        a.created - b.created ||
        a.index - b.index,
    )
    .map((e) => e.check);
}

/** Open checks whose deadline day ended before the day containing `now`. */
export function overdue(checks: readonly Check[], now: string, zone?: string | null): Check[] {
  const today = dateKeyAt(parseInstant(now), zone).key;
  return sortChecks(
    checks.filter((c) => {
      if (!isOpen(c)) return false;
      const key = deadlineKey(c);
      return key !== null && key < today;
    }),
  );
}
/** Open checks whose deadline is the day containing `now`. */
export function dueToday(checks: readonly Check[], now: string, zone?: string | null): Check[] {
  const today = dateKeyAt(parseInstant(now), zone).key;
  return sortChecks(checks.filter((c) => isOpen(c) && deadlineKey(c) === today));
}
/**
 * Open, not-yet-overdue checks whose deadline day overlaps the window
 * [now, now + hours]. A date-only deadline covers a whole day, so a check
 * due tomorrow counts as "due within 24 hours" when tomorrow begins inside
 * the window. This choice errs toward surfacing a check early.
 *
 * A deadline day's window is end exclusive: a check stops matching at
 * the exact instant its deadline day ends. dueWithin(checks, now, 0)
 * therefore returns the same checks as dueToday(checks, now) at every
 * instant, the day boundary included: at the instant a deadline day
 * ends, dueToday has already moved on to the new day, and the ended
 * day's window no longer contains now either. The two reach the
 * boundary by different rules (a date equality against a window
 * test), so the agreement at the boundary is pinned by test, not
 * assumed (code pass round 2, slice 2, Claude 8).
 */
export function dueWithin(
  checks: readonly Check[],
  now: string,
  hours: number,
  zone?: string | null,
): Check[] {
  if (!Number.isFinite(hours) || hours < 0) {
    throw new RangeError('hours must be a finite number >= 0, got ' + String(hours));
  }
  const nowMs = parseInstant(now);
  const horizonMs = nowMs + hours * HOUR_MS;
  return sortChecks(
    checks.filter((c) => {
      if (!isOpen(c)) return false;
      const key = deadlineKey(c);
      if (key === null) return false;
      const win = dayWindow(key, zone);
      return win !== null && win.endMs > nowMs && win.startMs <= horizonMs;
    }),
  );
}
// The one day membership rule for a check, shared by every selector
// that answers "does this check belong to this day": the check is the
// day's own trip's, and either its own dayId names the day, or it is
// trip level (dayId null) and its item sits on the day. An explicit
// dayId (even dayId === 'day_2') always wins over item linkage, so a
// check never shows on two days. The trip test comes first: a check
// from another trip never belongs, however its dayId string or its
// item linkage reads. Done state is the caller's concern; this is
// membership only.
function checkBelongsToDay(
  check: Check,
  day: Day,
  itemsById: ReadonlyMap<string, Item>,
): boolean {
  if (check.tripId !== day.tripId) return false;
  if (check.dayId === day.id) return true;
  if (check.dayId === null && check.itemId !== null) {
    return itemsById.get(check.itemId)?.dayId === day.id;
  }
  return false;
}

/**
 * Whether a check belongs to a day, by the one membership rule
 * (checkBelongsToDay). Shared by the evening recap and the tomorrow
 * pack.
 */
export function checkTouchesDay(
  check: Check,
  day: Day,
  itemsById: ReadonlyMap<string, Item>,
): boolean {
  return checkBelongsToDay(check, day, itemsById);
}

/**
 * Open checks belonging to one day, by the one membership rule
 * (checkBelongsToDay): the check's own dayId names the day, or the
 * check is trip level and its item sits on the day, and in both cases
 * the check is the day's own trip's.
 *
 * Completed checks are excluded. `items` may be omitted, in which
 * case only direct dayId matches count.
 */
export function forDay(
  checks: readonly Check[],
  day: Day,
  items: readonly Item[] = [],
): Check[] {
  return forDayFromMap(checks, day, new Map(items.map((i) => [i.id, i])));
}

function forDayFromMap(
  checks: readonly Check[],
  day: Day,
  itemsById: ReadonlyMap<string, Item>,
): Check[] {
  return sortChecks(
    checks.filter((c) => isOpen(c) && checkBelongsToDay(c, day, itemsById)),
  );
}

// ---------------------------------------------------------------------------
// Missing information: a check whose title marks something as unknown. The
// provided files contain no "missing terminal" pattern, so this is a
// documented heuristic. It has one marker per distinct meaning. Labels are
// lowercase, and the first match wins.
// ---------------------------------------------------------------------------
export interface UnknownMarker {
  label: string;
  pattern: RegExp;
}
export const UNKNOWN_MARKERS: readonly UnknownMarker[] = [
  { label: 'tbd', pattern: /\btb[dca]\b/i }, // TBD, TBC, TBA
  { label: 'unknown', pattern: /\b(unknown|unconfirmed|undecided)\b/i },
  { label: 'not-sure', pattern: /\bnot (sure|known|confirmed|decided)\b/i },
  { label: 'to-be-confirmed', pattern: /\bto be (determined|confirmed|announced|decided)\b/i },
  { label: 'placeholder', pattern: /\?\?|\bx{3,}\b/i }, // ??, ???, XXX
  // No trailing-question-mark marker: an ordinary question as a title
  // ("Did we book the restaurant?") is a normal check, not missing
  // information. Genuinely unknown text is covered by the markers above.
];
/** Returns the label of the first marker found in the text, or null. */
export function unknownMarkerIn(text: string): string | null {
  for (const m of UNKNOWN_MARKERS) {
    if (m.pattern.test(text)) return m.label;
  }
  return null;
}

/** Why a check needs action now. */
export type ActionRequiredReason = 'overdue' | 'due-before-last-anchor';
export interface ActionRequiredEntry {
  check: Check;
  reason: ActionRequiredReason;
}
/** Why a check is missing information. */
export interface MissingInfoEntry {
  check: Check;
  /**
   * A marker label from UNKNOWN_MARKERS, 'invalid-deadline', or a trigger
   * problem from triggerProblem ('trigger-dropped' or 'trigger-missing').
   */
  marker: string;
}

/**
 * A check tied to an item whose premise is gone: the item was dropped, or
 * no item with its id exists (deleted, or never loaded). Such a check is
 * not silently hidden and never auto-completed; it is surfaced for a
 * decision (retire it, or reattach it to a live item). Returns null when
 * the check has no item link or its item is present and not dropped.
 */
export type TriggerProblem = 'trigger-dropped' | 'trigger-missing';
export function triggerProblem(check: Check, items: readonly Item[]): TriggerProblem | null {
  return triggerProblemFromMap(check, new Map(items.map((i) => [i.id, i])));
}

function triggerProblemFromMap(
  check: Check,
  itemsById: ReadonlyMap<string, Item>,
): TriggerProblem | null {
  if (check.itemId === null) return null;
  const item = itemsById.get(check.itemId);
  if (!item) return 'trigger-missing';
  return item.status === 'dropped' ? 'trigger-dropped' : null;
}
/**
 * A cancellation deadline check, as generated at parse time
 * (src/parse/apply.ts). This predicate tests exactly two things: the
 * check is generated (check.generated === true) and its title starts
 * with "Cancellation deadline:". It does not test any booking link:
 * which booking a check belongs to is resolved by the caller (see
 * cancellationDecisions for the link rule).
 */
export function isCancellationDeadlineCheck(check: Check): boolean {
  return check.generated === true && check.title.startsWith('Cancellation deadline:');
}

/** What keeping a booking costs, from the booking's own printed numbers. */
export interface KeepCost {
  amount: number;
  /** The currency the amount was printed in, or null when none was recorded. */
  currency: string | null;
  /**
   * 'balance-due': the amount still to pay (BookingDetails.balanceDueAmount).
   * 'total': the booking's total as printed (the item's costAmount).
   * A balance due wins when both are recorded: it is what keeping the
   * booking still commits the traveler to pay. A negative recorded
   * amount is never a keep cost (see recordedAmount): it is treated
   * as no recorded amount, so the other source still applies.
   */
  basis: 'balance-due' | 'total';
}

export interface CancellationDecision {
  check: Check;
  /** The booking the deadline belongs to. */
  item: Item;
  /** The deadline day (yyyy-mm-dd), a whole calendar day. */
  deadline: string;
  /**
   * The cost of keeping the booking, from its own numbers only. Null
   * when the booking printed neither a balance due nor a total: no
   * amount is invented, and no refund verdict is ever derived (the
   * booking's cancellation policy snippet is never read here).
   */
  keepCost: KeepCost | null;
}

/**
 * A recorded money amount, or null when the value is not one. A
 * negative amount is not a recorded amount: it is a credit or
 * corrupt data, never the cost of keeping a booking (code pass
 * round 2, slice 2, Claude 7). Zero is a real amount: a booking
 * with nothing left to pay costs nothing to keep.
 */
function recordedAmount(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function keepCostFor(item: Item): KeepCost | null {
  const d = item.booking;
  const balanceDue = d ? recordedAmount(d.balanceDueAmount) : null;
  if (d && balanceDue !== null) {
    return {
      amount: balanceDue,
      currency: d.balanceDueCurrency?.trim() ? d.balanceDueCurrency.trim() : null,
      basis: 'balance-due',
    };
  }
  const total = recordedAmount(item.costAmount);
  if (total !== null) {
    return {
      amount: total,
      currency: item.costCurrency?.trim() ? item.costCurrency.trim() : null,
      basis: 'total',
    };
  }
  return null;
}

/** Why a linked cancellation deadline check names no decision. */
export type CancellationRejectionReason =
  /** The booking printed a cancellation deadline on a different day than the check's. */
  | 'deadline-mismatch'
  /** The booking printed a cancellation deadline that cannot be read as a day. */
  | 'booking-deadline-invalid'
  /** The linked item is a booking whose booking details failed to parse (or are absent). */
  | 'booking-details-missing';

/**
 * A cancellation deadline check that names no decision because the
 * booking it links to cannot carry one, with the reason recorded.
 * cancellationDecisionReport returns these alongside the decisions
 * so the data problem is visible to whoever can act on it, instead
 * of the check vanishing silently (code pass round 2, slice 2,
 * Claude 6 and GPT 8).
 */
export interface CancellationRejection {
  check: Check;
  /** The booking item the check linked to. */
  item: Item;
  reason: CancellationRejectionReason;
}

export interface CancellationDecisionReport {
  decisions: CancellationDecision[];
  rejected: CancellationRejection[];
}

/**
 * Cancel now, or keep it: the cancellation deadline checks whose
 * deadline day has arrived (today or past) while the booking is still
 * on the trip. A check qualifies when it is open, is a generated
 * cancellation deadline check, its deadline day is today or earlier,
 * and the booking it names exists and is not dropped (a dropped
 * booking has already been decided). Sorted by deadline, then
 * creation order, like every other selector.
 *
 * Link rule: the booking is the item named by the check's itemId,
 * which is the recorded item link (parse time sets it, see
 * src/parse/apply.ts); when both fields are present and diverge,
 * itemId wins. sourceRef is the fallback, used only when itemId
 * does not resolve to an item, and a fallback link is followed only
 * when the booking itself corroborates it: sourceRef names what
 * caused a check, which for other generated checks is a rule id,
 * not an item id (src/core/types.ts on Check.sourceRef), so a
 * fallback value is not read as an item link on its own word. The
 * corroboration is the booking's printed cancellation deadline
 * naming the check's deadline day; a fallback that resolves to a
 * booking with no printed deadline, or a different one, names no
 * decision (the mismatch itself is still recorded as a rejection).
 *
 * When the linked booking carries a cancellationDeadlineISO, the
 * check's deadline day must equal that booking deadline's day (the
 * date part, a whole calendar day, as deadlineKey reads a check's
 * deadline). A check whose deadline disagrees with the booking's own
 * printed deadline names no decision here, and no deadline is ever
 * auto chosen between the two: the disagreement is returned as a
 * rejection with reason 'deadline-mismatch', and a printed deadline
 * that cannot be read as a day as 'booking-deadline-invalid'. A
 * booking item whose details failed to parse is likewise returned,
 * as 'booking-details-missing', instead of being skipped silently.
 * When the booking carries no cancellationDeadlineISO and the link
 * came from itemId, the check's deadline stands on its own.
 */
export function cancellationDecisionReport(
  checks: readonly Check[],
  items: readonly Item[],
  now: string,
  zone?: string | null,
): CancellationDecisionReport {
  const today = dateKeyAt(parseInstant(now), zone).key;
  const byId = new Map(items.map((i) => [i.id, i]));
  const decisions: CancellationDecision[] = [];
  const rejected: CancellationRejection[] = [];
  for (const check of sortChecks(checks)) {
    if (!isOpen(check) || !isCancellationDeadlineCheck(check)) continue;
    const key = deadlineKey(check);
    if (key === null || key > today) continue;
    // Link rule (see the doc comment): itemId preferred, sourceRef
    // as the fallback when itemId does not resolve to an item.
    const viaItemId = check.itemId !== null ? byId.get(check.itemId) : undefined;
    const item =
      viaItemId ?? (check.sourceRef ? byId.get(check.sourceRef) : undefined);
    if (!item) continue;
    if (item.tripId !== check.tripId) continue;
    if (item.status === 'dropped') continue;
    if (item.kind !== 'booking') continue;
    if (!item.booking) {
      rejected.push({ check, item, reason: 'booking-details-missing' });
      continue;
    }
    // When the booking printed its own cancellation deadline, the
    // check's deadline day must be that same day.
    const printedDeadline = item.booking.cancellationDeadlineISO?.trim() ?? '';
    const printedKey = printedDeadline !== '' ? dateKeyOf(printedDeadline) : null;
    if (printedDeadline !== '' && printedKey === null) {
      rejected.push({ check, item, reason: 'booking-deadline-invalid' });
      continue;
    }
    if (printedKey !== null && printedKey !== key) {
      rejected.push({ check, item, reason: 'deadline-mismatch' });
      continue;
    }
    if (viaItemId === undefined && printedKey === null) {
      // A fallback link the booking does not corroborate: sourceRef
      // alone does not record an item link, so the check names no
      // decision. Not a rejection: the booking may be healthy; the
      // link is what is unproven.
      continue;
    }
    decisions.push({ check, item, deadline: key, keepCost: keepCostFor(item) });
  }
  return { decisions, rejected };
}

/**
 * The decisions from cancellationDecisionReport, without the
 * rejected records. Surfaces that can show a data problem should
 * read the report instead.
 */
export function cancellationDecisions(
  checks: readonly Check[],
  items: readonly Item[],
  now: string,
  zone?: string | null,
): CancellationDecision[] {
  return cancellationDecisionReport(checks, items, now, zone).decisions;
}

export interface ChecksSplit {
  /**
   * Open checks to settle before the trip: everything due after today
   * but before the trip's first travel day, plus trip level checks
   * (dayId === null) due after today. A trip level check is trip prep
   * by nature, so it belongs here even when its deadline falls on or
   * after the first travel day.
   */
  beforeYouGo: Check[];
  /** Open checks due today, overdue included: they are acted on today. */
  today: Check[];
  /**
   * Open day linked checks whose deadline cannot be parsed. They
   * belong to a day but cannot be placed on any day, so they are
   * named here explicitly instead of vanishing from the split.
   * (A trip level check with an unparseable deadline still surfaces
   * in beforeYouGo: trip prep is shown regardless of its deadline.)
   */
  unscheduled: Check[];
  /** True when the today list is empty: the traveler is done for today. */
  doneForToday: boolean;
  /**
   * Set when a place zone was supplied but could not be resolved, so
   * the "today" this split rests on is the UTC calendar day, not the
   * place's. Null when no zone was supplied or the zone resolved.
   */
  zoneFallback: ZoneFallbackDiagnostic | null;
}

/**
 * Split the traveler's open checks for the Today surface.
 *
 * - today: deadline day is today or earlier (due today, plus overdue).
 * - beforeYouGo: deadline day is after today and either before the
 *   trip's first travel day (`firstDayDate`, an ISO date, or null when
 *   the trip has no days yet) or the check is trip level.
 * - unscheduled: a day linked check whose deadline cannot be parsed.
 *   No day can claim it, so it is named here instead of dropped.
 * - Everything else (a day linked check with a readable deadline due
 *   tomorrow or later, on or after the first travel day) is in none of
 *   the lists: tomorrow's checks stay hidden until tomorrow. They
 *   still exist in the Plan and the full checks list, which do not
 *   use this split.
 *
 * Completed checks never appear, matching every other selector.
 */
export function splitChecks(
  checks: readonly Check[],
  now: string,
  firstDayDate: string | null,
  zone?: string | null,
): ChecksSplit {
  const dayReading = dateKeyAt(parseInstant(now), zone);
  const today = dayReading.key;
  const firstDay =
    firstDayDate !== null && utcMidnightMs(firstDayDate) !== null ? firstDayDate : null;
  const beforeYouGo: Check[] = [];
  const todayList: Check[] = [];
  const unscheduled: Check[] = [];
  for (const check of sortChecks(checks)) {
    if (!isOpen(check)) continue;
    const key = deadlineKey(check);
    if (key !== null && key <= today) {
      todayList.push(check);
      continue;
    }
    if (check.dayId === null) {
      // Trip level: prep, shown before you go (an unparseable deadline
      // still surfaces here rather than vanishing).
      beforeYouGo.push(check);
      continue;
    }
    if (key === null) {
      // Day linked but unplaceable: the deadline cannot be read, so
      // no day can claim this check. It lands in the unscheduled
      // group rather than nowhere.
      unscheduled.push(check);
      continue;
    }
    if (firstDay !== null && key < firstDay) {
      beforeYouGo.push(check);
    }
  }
  return {
    beforeYouGo,
    today: todayList,
    unscheduled,
    doneForToday: todayList.length === 0,
    zoneFallback: dayReading.zoneFallback,
  };
}

export interface DayReadiness {
  dayId: string;
  /** The timed anchor or booking with the latest start, or null. */
  lastAnchor: Item | null;
  /** Calendar date of the last anchor's start. Null if day.date is invalid. */
  referenceDate: string | null;
  /**
   * A problem with the day itself, independent of any check:
   * 'invalid-day-date' when day.date cannot be read as a calendar
   * date. The due-before-last-anchor rule rests on the day's date,
   * so with the date unreadable that rule cannot run; the problem is
   * named here instead of the rule being skipped in silence. Null
   * when the day's date is readable.
   */
  dayProblem: 'invalid-day-date' | null;
  actionRequired: ActionRequiredEntry[];
  missingInfo: MissingInfoEntry[];
  /** Open checks for the day that need nothing yet. */
  onTrack: Check[];
  /**
   * True when there is no day problem and actionRequired and
   * missingInfo are both empty.
   */
  ready: boolean;
  /**
   * Set when a place zone was supplied but could not be resolved, so
   * the "today" the overdue test rests on is the UTC calendar day,
   * not the place's. Null when no zone was supplied or it resolved.
   */
  zoneFallback: ZoneFallbackDiagnostic | null;
}
/**
 * Readiness for one day. The groups are disjoint. A dead trigger item (see
 * triggerProblem) is reported first; otherwise time pressure takes
 * precedence:
 *
 *  1. actionRequired: the check is overdue, or its deadline falls on or
 *     before the calendar date of the day's last anchor. Date-only deadlines
 *     carry no time of day, so a deadline on the day itself counts as
 *     before the last anchor (the conservative reading). An anchor whose
 *     startMin passes 1440 moves the reference date forward.
 *     With no timed items, the reference date is the day's own date.
 *  2. missingInfo: the title carries an unknown marker, the deadline
 *     cannot be parsed, or the check's trigger item was dropped or is
 *     missing (see triggerProblem). A dead trigger is reported ahead of
 *     time pressure: the obligation's premise is gone, so it needs a
 *     decision, not a deadline alarm. It is never hidden or auto-completed.
 *  3. onTrack: everything else.
 *
 * A day whose own date cannot be read cannot run rule 1's anchor
 * comparison (its referenceDate is null). That is reported as
 * dayProblem rather than skipped silently, and the day is never
 * ready while it stands. The overdue half of rule 1 and rule 2 do
 * not rest on the day's date and still run.
 *
 * "Anchor" follows derive.ts: timed, non-dropped items that are not bench
 * items, which includes bookings. Pass branch-filtered items (see
 * visibleUnderBranch) when a decision branch selection should apply.
 */
export function readinessForDay(
  checks: readonly Check[],
  now: string,
  day: Day,
  items: readonly Item[],
  zone?: string | null,
): DayReadiness {
  const dayReading = dateKeyAt(parseInstant(now), zone);
  const today = dayReading.key;
  const dayItems = items.filter((i) => i.dayId === day.id);
  const timed = timedItems(dayItems);
  const lastAnchor = timed.length > 0 ? timed[timed.length - 1] : null;
  // The anchor's start can spill past midnight into the next
  // calendar day (a 1 AM start is 1500), moving the reference date
  // one day forward. It cannot legitimately spill further: a
  // startMin two or more days past the day's midnight, or a
  // negative one, is corrupt data, and letting it move the
  // reference date would flag (or clear) checks against a date the
  // day never touches. The offset is clamped to 0..1 (code pass 3,
  // slice 4, finding 4).
  const anchorDayOffset = lastAnchor
    ? Math.min(1, Math.max(0, Math.floor((lastAnchor.startMin ?? 0) / 1440)))
    : 0;
  const referenceDate = addDays(day.date, anchorDayOffset);
  // The day's own date, read on its own: referenceDate is null
  // exactly when this fails, and the anchor rule below rests on it.
  const dayProblem = utcMidnightMs(day.date) === null ? 'invalid-day-date' : null;
  const actionRequired: ActionRequiredEntry[] = [];
  const missingInfo: MissingInfoEntry[] = [];
  const onTrack: Check[] = [];
  // One item map for the whole assessment: the day membership test
  // and every trigger lookup read it, instead of each rebuilding or
  // rescanning the item list per check.
  const itemsById = new Map(items.map((i) => [i.id, i]));
  for (const check of forDayFromMap(checks, day, itemsById)) {
    const problem = triggerProblemFromMap(check, itemsById);
    if (problem !== null) {
      missingInfo.push({ check, marker: problem });
      continue;
    }
    const key = deadlineKey(check);
    if (key !== null && key < today) {
      actionRequired.push({ check, reason: 'overdue' });
      continue;
    }
    if (key !== null && referenceDate !== null && key <= referenceDate) {
      actionRequired.push({ check, reason: 'due-before-last-anchor' });
      continue;
    }
    const marker = unknownMarkerIn(check.title) ?? (key === null ? 'invalid-deadline' : null);
    if (marker !== null) {
      missingInfo.push({ check, marker });
      continue;
    }
    onTrack.push(check);
  }
  return {
    dayId: day.id,
    lastAnchor,
    referenceDate,
    dayProblem,
    actionRequired,
    missingInfo,
    onTrack,
    ready:
      dayProblem === null && actionRequired.length === 0 && missingInfo.length === 0,
    zoneFallback: dayReading.zoneFallback,
  };
}

// ---------------------------------------------------------------------------
// Anchored deadlines (S-375): a check may say "7 days before the trip starts". The stored
// deadline stays the one truth every reader uses; these helpers keep it in step with the trip.
// ---------------------------------------------------------------------------

function addIsoDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetweenIso(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}

/** The anchor a fixed deadline already implies against a trip: how far from its start or end. */
export function anchorForDeadline(
  deadline: string,
  trip: Pick<Trip, 'startDate' | 'endDate'>,
  to: CheckDeadlineAnchor['to'] = 'trip-start',
): CheckDeadlineAnchor {
  const base = to === 'trip-start' ? trip.startDate : trip.endDate;
  return { to, offsetDays: daysBetweenIso(base, deadline) };
}

/** The date an anchored deadline falls on for this trip. */
export function deadlineFromAnchor(anchor: CheckDeadlineAnchor, trip: Pick<Trip, 'startDate' | 'endDate'>): string {
  return addIsoDays(anchor.to === 'trip-start' ? trip.startDate : trip.endDate, anchor.offsetDays);
}

/**
 * The checks whose stored deadline no longer matches their anchor under this trip's dates,
 * each with its deadline moved. Checks with no anchor, done or closed checks, and checks of
 * another trip are never touched.
 */
export function rebaseAnchoredChecks(
  checks: readonly Check[],
  trip: Pick<Trip, 'id' | 'startDate' | 'endDate'>,
): Check[] {
  const moved: Check[] = [];
  for (const check of checks) {
    if (check.tripId !== trip.id || !check.deadlineAnchor || !checkIsOpen(check)) continue;
    const next = deadlineFromAnchor(check.deadlineAnchor, trip);
    if (next !== check.deadline) moved.push({ ...check, deadline: next });
  }
  return moved;
}

// ---------------------------------------------------------------------------
// Recurrence (S-376): a repeating prep item ("take the tablet", "refill the water bottle")
// appears on each of its dates. Occurrences are real checks with deterministic ids, so making
// them again changes nothing and each one keeps its own done state.
// ---------------------------------------------------------------------------

export const MAX_OCCURRENCES = 60;

export function recurrenceOccurrences(check: Check, trip: Pick<Trip, 'endDate'>): Check[] {
  const rule = check.recurrence;
  if (!rule || check.recurrenceOf || !Number.isInteger(rule.everyDays) || rule.everyDays < 1) return [];
  const last = rule.until && rule.until < trip.endDate ? rule.until : trip.endDate;
  const out: Check[] = [];
  for (let n = 1; n <= MAX_OCCURRENCES; n++) {
    const deadline = addIsoDays(check.deadline, n * rule.everyDays);
    if (deadline > last) break;
    const { recurrence: _drop, deadlineAnchor: _anchor, ...rest } = check;
    void _drop;
    void _anchor;
    out.push({ ...rest, id: check.id + '~' + n, deadline, done: false, recurrenceOf: check.id });
  }
  return out;
}

/**
 * Who a shared trip check is for and who finished it, as one short line, or '' when it records
 * neither. `label` turns a user id into a name; `meId` is the signed in user (or the local
 * author), whose own id reads as "you".
 */
export function checkWhoLine(check: Check, label: (userId: string) => string, meId: string | null): string {
  const name = (id: string): string => (id === meId || id === 'local' ? 'you' : label(id));
  const parts: string[] = [];
  if (check.assignee) parts.push('For ' + name(check.assignee));
  if (check.done && check.completedBy) parts.push('Finished by ' + name(check.completedBy));
  return parts.join(' · ');
}
