// Just in time information. Pure and deterministic: "now" is given as the
// traveler's current day plus minutes after local midnight on that day, and
// nothing here reads a clock. evaluateJit returns the cards that should
// surface at this moment, at most MAX_JIT_CARDS of them.
//
// Three trigger families (see UI-SPEC.md, "Just in time information"):
//   border: an entry requirement whose filing window has opened. A check
//     counts as an entry check when its title names one (a form, a visa,
//     an arrival card, TDAC, e Arrival) or it is a generated check whose
//     sourceRef starts with 'entry:'. It surfaces when the deadline is
//     between today and windowDays away, inclusive. The window is per
//     check (JitInput.entryWindowDays, keyed by check id) and defaults to
//     JitInput.windowDays, which defaults to 3.
//   place: the current day is the first day in a new city. The city's note
//     comes from the caller supplied cityNotes map. A card is produced
//     only when a note exists for the city.
//   time: a booking cutoff at most CUTOFF_WINDOW_MIN minutes away that has
//     not passed yet.
//
// Discipline enforced here:
//   - A dismissed dedupeKey never resurfaces, and never consumes a slot.
//   - Nothing interrupts a timed item in progress except the time trigger:
//     while a planned timed item on the current day covers nowMin, border
//     and place cards are suppressed entirely.
//   - Branch selections hide unchosen options from the attention
//     derivations: a hidden pivot item neither suppresses cards as
//     "in progress" nor decides which city's note surfaces. The rule
//     is the alerts.ts one (visibleUnderBranch, with its booking
//     exception reversed: an unchosen option's booking is not the
//     plan, whatever its kind).
//   - Done checks and passed cutoffs never produce cards.
//   - Cards are ordered border, then place, then time, and capped at 2.
//   - Every card carries its why: the exact reason it appeared, in plain
//     words.
//
// Interpretations worth knowing:
//   - Check has no windowDays field in the model, so the window rides on
//     the input (see above) rather than on the record.
//   - Cutoff datetimes are read as local wall time on their own date, which
//     is how BookingDetails cutoffs are stored (fixtures keep offsetless
//     local datetimes); a cutoff carrying an absolute instant (a Z or
//     numeric offset suffix) is converted into the day's frame instead.
//     A date only cutoff counts as the end of its day,
//     so it can only surface in that day's last CUTOFF_WINDOW_MIN minutes.
//   - The first day of the trip counts as a first day in its city.

import type { Branch, Check, Day, Item, Trip } from './types';
import { sortChecks } from './checks';
import { timedItems, visibleUnderBranch } from './derive';
import { dateLabel, daysBetween, minutesToLabel } from './time';

export type JitKind = 'border' | 'place' | 'time';

export interface JitCard {
  /** Deterministic id, derived from the dedupeKey. */
  id: string;
  kind: JitKind;
  title: string;
  /** One or two plain sentences. */
  body: string;
  /** The exact reason this card appeared, in plain words. */
  why: string;
  refItemId?: string;
  refCheckId?: string;
  /** Stable per trigger. A shown or dismissed key is never repeated. */
  dedupeKey: string;
}

export interface JitCityNote {
  title: string;
  body: string;
}

export interface JitInput {
  trip: Trip;
  days: readonly Day[];
  items: readonly Item[];
  checks: readonly Check[];
  /** The trip's branches; selections hide unchosen options from the
   *  in progress check and from city selection, the same treatment
   *  alerts and Now give them. Optional: without branches nothing is
   *  hidden. */
  branches?: readonly Branch[];
  /** The day the traveler is on. Nothing surfaces without it. */
  currentDayId: string;
  /** Minutes after local midnight on the current day. */
  nowMin: number;
  /** The real calendar date (yyyy-mm-dd) in the place's frame. The day the
   *  traveler is viewing can be a trip day that is still weeks away; "today"
   *  and every deadline distance are measured from this date, not from the
   *  viewed day. Defaults to the viewed day's date, which is right only when
   *  the trip is under way. */
  todayDate?: string;
  /** Overrides the derived city for the current day when given. */
  currentCity?: string | null;
  /** City notes keyed by city name; matching is case insensitive. */
  cityNotes?: Readonly<Record<string, JitCityNote>> | ReadonlyMap<string, JitCityNote>;
  /** dedupeKeys already dismissed (or already shown). */
  dismissed?: ReadonlySet<string> | readonly string[];
  /** Default entry window in days. Defaults to 3. */
  windowDays?: number;
  /** Per check entry window in days, keyed by check id. */
  entryWindowDays?: Readonly<Record<string, number>>;
}

export const MAX_JIT_CARDS = 2;
export const CUTOFF_WINDOW_MIN = 120;
export const DEFAULT_ENTRY_WINDOW_DAYS = 3;

// ---------------------------------------------------------------------------
// Entry checks.
// ---------------------------------------------------------------------------
const ENTRY_TITLE_RE =
  /\b(visa|e[-\s]?visa|tdac|e[-\s]?arrival|arrival card|landing card|entry form|immigration form|customs form|entry requirement|form)\b/i;

/** True when a check is an entry requirement (border trigger source). */
export function isEntryCheck(check: Check): boolean {
  if (check.generated === true && typeof check.sourceRef === 'string' && check.sourceRef.startsWith('entry:')) {
    return true;
  }
  return ENTRY_TITLE_RE.test(check.title);
}

function windowDaysFor(input: JitInput, check: Check): number {
  const per = input.entryWindowDays?.[check.id];
  if (typeof per === 'number' && Number.isFinite(per) && per >= 0) return Math.floor(per);
  const dflt = input.windowDays;
  if (typeof dflt === 'number' && Number.isFinite(dflt) && dflt >= 0) return Math.floor(dflt);
  return DEFAULT_ENTRY_WINDOW_DAYS;
}

// ---------------------------------------------------------------------------
// Dates. Date keys are validated the same way checks.ts validates them, so
// impossible dates never produce cards.
// ---------------------------------------------------------------------------
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
function isValidDateKey(key: string): boolean {
  const m = DATE_KEY_RE.exec(key);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const back = new Date(Date.UTC(y, mo - 1, d));
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d;
}
function deadlineKeyOf(check: Check): string | null {
  const key = (check.deadline ?? '').slice(0, 10);
  return isValidDateKey(key) ? key : null;
}
function whenText(daysUntil: number): string {
  if (daysUntil <= 0) return 'today';
  if (daysUntil === 1) return 'tomorrow';
  return 'in ' + daysUntil + ' days';
}

// ---------------------------------------------------------------------------
// Branch visibility. The selections map is built from the branches'
// selectedOptionId, as in now-mode.ts, and the attention derivations
// (the in progress check, the day's city) run over the visible items
// only. As in alerts.ts, a branch member on an unchosen option is out
// whatever its kind: derive.visibleUnderBranch never hides a booking
// (the editing surfaces need it on the day for review), but a hidden
// option's booking suppressing cards or naming the day's city would
// be the unchosen plan acting as if it were the plan.
// ---------------------------------------------------------------------------
function branchSelectionsFor(input: JitInput): Map<string, string | null> {
  const selections = new Map<string, string | null>();
  for (const branch of input.branches ?? []) {
    if (branch.tripId === input.trip.id) selections.set(branch.id, branch.selectedOptionId);
  }
  return selections;
}

function isUnchosenBranchMember(item: Item, selections: Map<string, string | null>): boolean {
  if (!item.branchId || !item.branchOptionId) return false;
  const selected = selections.get(item.branchId);
  if (selected === null || selected === undefined) return false;
  return selected !== item.branchOptionId;
}

function attentionVisibleItems(
  items: readonly Item[],
  selections: Map<string, string | null>,
): Item[] {
  return visibleUnderBranch([...items], selections).filter(
    (i) => !isUnchosenBranchMember(i, selections),
  );
}

// ---------------------------------------------------------------------------
// City of a day. Where the traveler sleeps wins, then where the day's
// flights land, then any booking address, then a departure city, and
// finally the day title (the notes lookup simply misses when the title is
// not a city name).
// ---------------------------------------------------------------------------
function cityFromAddress(address: string): string | null {
  const tail = address.split(',').pop()?.trim() ?? '';
  const cleaned = tail.replace(/^\d{3,}\s+/, '').replace(/\.$/, '').trim();
  return cleaned === '' ? null : cleaned;
}

export interface DayCity {
  city: string;
  refItemId?: string;
}

/** The city a day belongs to, and the item that decided it, if any.
 *  When branch selections are given, items on an unchosen option do
 *  not decide the city (see the branch visibility section above);
 *  callers that pass none get the unfiltered reading, as before. */
export function cityForDay(
  day: Day,
  items: readonly Item[],
  branchSelections?: Map<string, string | null>,
): DayCity | null {
  const visible =
    branchSelections === undefined ? [...items] : attentionVisibleItems(items, branchSelections);
  const dayItems = visible
    .filter((i) => i.dayId === day.id && i.status !== 'dropped')
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const bookings = dayItems.filter((i) => i.kind === 'booking' && i.booking !== null);

  const hotel = bookings.find((i) => i.booking?.subtype === 'hotel');
  if (hotel?.booking?.address) {
    const city = cityFromAddress(hotel.booking.address);
    if (city !== null) return { city, refItemId: hotel.id };
  }
  const flights = bookings.filter((i) => i.booking?.subtype === 'flight' && i.booking?.toCity);
  if (flights.length > 0) {
    const last = flights[flights.length - 1];
    return { city: (last.booking?.toCity ?? '').trim(), refItemId: last.id };
  }
  const anyTo = bookings.find((i) => i.booking?.toCity);
  if (anyTo?.booking?.toCity) return { city: anyTo.booking.toCity.trim(), refItemId: anyTo.id };
  for (const b of bookings) {
    if (b.booking?.address) {
      const city = cityFromAddress(b.booking.address);
      if (city !== null) return { city, refItemId: b.id };
    }
  }
  const anyFrom = bookings.find((i) => i.booking?.fromCity);
  if (anyFrom?.booking?.fromCity) return { city: anyFrom.booking.fromCity.trim(), refItemId: anyFrom.id };
  const title = day.title.trim();
  return title === '' ? null : { city: title };
}

function cityKey(city: string): string {
  return city.trim().toLowerCase().replace(/\s+/g, ' ');
}

function noteFor(
  notes: JitInput['cityNotes'],
  city: string,
): JitCityNote | null {
  if (!notes) return null;
  const want = cityKey(city);
  const entries: [string, JitCityNote][] =
    notes instanceof Map ? [...notes.entries()] : Object.entries(notes);
  for (const [k, v] of entries) if (cityKey(k) === want) return v;
  return null;
}

// ---------------------------------------------------------------------------
// Trigger builders. Each returns candidates in its own deterministic order.
// ---------------------------------------------------------------------------
function borderCards(input: JitInput, todayKey: string): JitCard[] {
  const cards: JitCard[] = [];
  const open = sortChecks(
    input.checks.filter((c) => c.tripId === input.trip.id && c.done !== true && isEntryCheck(c)),
  );
  for (const check of open) {
    const key = deadlineKeyOf(check);
    if (key === null) continue;
    const daysUntil = daysBetween(todayKey, key);
    if (daysUntil < 0 || daysUntil > windowDaysFor(input, check)) continue;
    const dedupeKey = 'border:' + check.id;
    const where = check.country ? ' for ' + check.country : '';
    cards.push({
      id: 'jit:' + dedupeKey,
      kind: 'border',
      title: check.title,
      body:
        'The filing window for this entry requirement has opened. Complete it by ' +
        dateLabel(key) +
        '.',
      why: 'You have an entry requirement' + where + '; its deadline is ' + whenText(daysUntil) + '.',
      ...(check.itemId !== null ? { refItemId: check.itemId } : {}),
      refCheckId: check.id,
      dedupeKey,
    });
  }
  return cards;
}

function placeCard(
  input: JitInput,
  days: readonly Day[],
  currentIndex: number,
  branchSelections: Map<string, string | null>,
): JitCard | null {
  const day = days[currentIndex];
  const derived = cityForDay(day, input.items, branchSelections);
  const city = (input.currentCity ?? derived?.city ?? '').trim();
  if (city === '') return null;
  if (currentIndex > 0) {
    const prev = cityForDay(days[currentIndex - 1], input.items, branchSelections);
    if (prev !== null && cityKey(prev.city) === cityKey(city)) return null;
  }
  const note = noteFor(input.cityNotes, city);
  if (note === null) return null;
  const dedupeKey = 'place:' + cityKey(city);
  return {
    id: 'jit:' + dedupeKey,
    kind: 'place',
    title: note.title,
    body: note.body,
    why: 'Today is your first day in ' + city + '.',
    ...(input.currentCity == null && derived?.refItemId ? { refItemId: derived.refItemId } : {}),
    dedupeKey,
  };
}

interface CutoffHit {
  item: Item;
  label: string;
  atISO: string;
  minutesUntil: number;
  minuteOfDay: number;
  dayOffset: number;
  hasTime: boolean;
}

// The three cutoff forms, the same contract behind-schedule.ts
// reads (its cutoffMinuteOnDay): a date only cutoff counts as the
// end of its day; a local datetime is wall time on its printed date;
// an absolute instant (a Z or numeric offset suffix) names a moment,
// not wall text, so it is converted into the day's frame (the device
// frame: this surface carries no zone of its own) and read on the
// date it lands there. Each form is matched whole: nothing may
// trail a complete form. Clock ranges are validated: an impossible
// time (25:99) is not a minute of any day.
const CUTOFF_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CUTOFF_LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;
const CUTOFF_INSTANT_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2}|[+-]\d{2})$/;

function validClockParts(hour: number, minute: number, second: number): boolean {
  return hour <= 23 && minute <= 59 && second <= 59;
}

function dateKeyOf(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + mm + '-' + dd;
}

function cutoffHits(input: JitInput, todayKey: string): CutoffHit[] {
  const hits: CutoffHit[] = [];
  const items = input.items
    .filter((i) => i.tripId === input.trip.id && i.kind === 'booking' && i.status === 'planned' && i.booking !== null)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  for (const item of items) {
    for (const cutoff of item.booking?.cutoffs ?? []) {
      const raw = (cutoff.atISO ?? '').trim();
      let dateKey: string | null = null;
      let minuteOfDay = 1440; // A date only cutoff counts as the end of its day.
      let hasTime = false;
      const instant = CUTOFF_INSTANT_RE.exec(raw);
      const local = instant ? null : CUTOFF_LOCAL_RE.exec(raw);
      if (instant) {
        if (
          !validClockParts(Number(instant[4]), Number(instant[5]), Number(instant[6] ?? 0))
        ) {
          continue;
        }
        const d = new Date(raw.replace(' ', 'T'));
        if (!Number.isFinite(d.getTime())) continue;
        dateKey = dateKeyOf(d);
        minuteOfDay = d.getHours() * 60 + d.getMinutes();
        hasTime = true;
      } else if (local) {
        if (!validClockParts(Number(local[4]), Number(local[5]), Number(local[6] ?? 0))) {
          continue;
        }
        dateKey = local[1] + '-' + local[2] + '-' + local[3];
        minuteOfDay = Number(local[4]) * 60 + Number(local[5]);
        hasTime = true;
      } else if (CUTOFF_DATE_RE.test(raw)) {
        dateKey = raw;
      }
      if (dateKey === null || !isValidDateKey(dateKey)) continue;
      const dayOffset = daysBetween(todayKey, dateKey);
      const minutesUntil = dayOffset * 1440 + minuteOfDay - input.nowMin;
      if (minutesUntil < 0 || minutesUntil > CUTOFF_WINDOW_MIN) continue;
      hits.push({ item, label: cutoff.label, atISO: raw, minutesUntil, minuteOfDay, dayOffset, hasTime });
    }
  }
  return hits.sort(
    (a, b) =>
      a.minutesUntil - b.minutesUntil ||
      a.item.sortOrder - b.item.sortOrder ||
      (a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
  );
}

function timeCards(input: JitInput, todayKey: string): JitCard[] {
  return cutoffHits(input, todayKey).map((hit) => {
    const dedupeKey = 'time:' + hit.item.id + ':' + hit.label + ':' + hit.atISO;
    const at = hit.hasTime
      ? 'at ' + minutesToLabel(hit.minuteOfDay) + (hit.dayOffset === 1 ? ' tomorrow' : '')
      : 'at the end of today';
    return {
      id: 'jit:' + dedupeKey,
      kind: 'time' as const,
      title: hit.label,
      body: 'For "' + hit.item.title + '". The cutoff is ' + at + '.',
      why:
        'This cutoff for ' +
        hit.item.title +
        (hit.minutesUntil === 0 ? ' is now.' : ' is in ' + hit.minutesUntil + ' minutes.'),
      refItemId: hit.item.id,
      dedupeKey,
    };
  });
}

// ---------------------------------------------------------------------------
// The evaluation.
// ---------------------------------------------------------------------------
function timedItemInProgress(
  input: JitInput,
  day: Day,
  branchSelections: Map<string, string | null>,
): boolean {
  const dayItems = attentionVisibleItems(input.items, branchSelections).filter(
    (i) => i.dayId === day.id && i.status === 'planned',
  );
  return timedItems(dayItems).some((i) => {
    const start = i.startMin ?? 0;
    const end = i.endMin ?? (i.durationMin !== null ? start + (i.durationMin ?? 0) : start);
    return start <= input.nowMin && input.nowMin < end;
  });
}

/**
 * The cards that should surface now, at most MAX_JIT_CARDS, ordered border
 * before place before time. Pure: the same input always gives the same
 * cards, in the same order.
 */
export function evaluateJit(input: JitInput): JitCard[] {
  const days = input.days
    .filter((d) => d.tripId === input.trip.id)
    .map((day, index) => ({ day, index }))
    .sort((a, b) => (a.day.date < b.day.date ? -1 : a.day.date > b.day.date ? 1 : a.index - b.index))
    .map((e) => e.day);
  const currentIndex = days.findIndex((d) => d.id === input.currentDayId);
  if (currentIndex === -1) return [];
  const day = days[currentIndex];
  if (!isValidDateKey(day.date)) return [];
  const dismissed = new Set<string>(input.dismissed ?? []);
  const branchSelections = branchSelectionsFor(input);

  const todayKey = input.todayDate !== undefined && isValidDateKey(input.todayDate) ? input.todayDate : day.date;
  // Nothing is in progress on a viewed day that is not today.
  const inProgress = todayKey === day.date && timedItemInProgress(input, day, branchSelections);
  const pool: JitCard[] = inProgress
    ? timeCards(input, todayKey)
    : [
        ...borderCards(input, todayKey),
        ...[placeCard(input, days, currentIndex, branchSelections)].filter(
          (c): c is JitCard => c !== null,
        ),
        ...timeCards(input, todayKey),
      ];
  return pool.filter((c) => !dismissed.has(c.dedupeKey)).slice(0, MAX_JIT_CARDS);
}
