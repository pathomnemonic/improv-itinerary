// src/core/readiness-next.ts
//
// Ready for tomorrow: the evening check folded into the recap (ideal
// form round 1, proposal 3). Pure. Inputs are explicit, nothing reads
// the clock, and no network call happens here: the offline truth is
// the tomorrow bundle manifest (services/tomorrow-bundle.ts), whose
// verified blob counts the caller hands in.
//
// What the section carries, all from existing machinery, nothing
// invented:
//   - Saved for offline: the bundle manifest's own counts. The bundle
//     counts only vault blobs it actually opened (tickets plus the
//     day's photos, the documents the vault holds for tomorrow), and
//     names every reference that failed in its `missing` list. This
//     module adapts that shape; it never recounts blobs itself.
//   - Deadlines due tomorrow: open checks whose deadline falls on
//     tomorrow's date, through the checks machinery (sortChecks for
//     order, deadlineLocalDate from core/tomorrow-pack.ts for the
//     deadline's calendar date, the same rule the pack uses).
//   - Tomorrow's first commitment: the day's first timed anchor or
//     booking, through derive.timedItems (bench items never set the
//     shape of a day), branch aware through derive.visibleUnderBranch
//     plus the provisional member rule on the input's branches field,
//     or an honest nothing timed when the day is open.
//   - A standing preparation line: charge the phone and pack a power
//     bank tonight. A fixed checklist reminder, not data about the
//     traveler.
//
// Tomorrow is the next day after today in the trip. Today is the day
// named by currentDayId when the caller supplies one (the app shell
// renders the recap for a specific day), else the day whose date is
// the now instant's UTC date, the same date seam core/checks.ts uses.
// When today is the trip's last day there is no tomorrow: the section
// reports that the trip ends and carries no tomorrow items at all.
//
// Known limitations of this seam (documented, not defects to route
// around silently; the cross review raised them as findings 3 to 5):
//   - When currentDayId is absent, today is derived from the now
//     instant's UTC date, which can differ from the traveler's local
//     date. The shipped Today mount always passes currentDayId, so
//     this only affects callers who omit it.
//   - "Tomorrow" is the next day record in the trip, not the next
//     calendar date (the same definition the Tomorrow pack is built
//     with). On a non contiguous trip, a check due on a skipped
//     calendar day belongs to no day record and is not listed here.
//   - Before the trip starts, the first day record is treated as
//     tomorrow: the section prepares for day one, and "today" is the
//     now date, which is not a day of the trip.

import type { Branch, Check, Day, Item, Trip } from './types';
import { isPlaceholderTrip, PLACEHOLDER_LINE } from './placeholder';
import { sortChecks } from './checks';
import { deadlineLocalDate } from './tomorrow-pack';
import { calendarTomorrow, firstDayWhenBeforeTrip } from './tomorrow-day';
import { timedItems, visibleUnderBranch } from './derive';
import { minutesToLabel } from './time';

// The fixed preparation reminder. Wording is a checklist line, never
// a claim about the traveler's battery or bag.
export const READINESS_PREPARATION_LINE =
  'Charge the phone and pack a power bank tonight.';

// The structural slice of the tomorrow bundle manifest this module
// reads. services/tomorrow-bundle.ts's TomorrowBundle satisfies this
// shape exactly, so the shell can hand the bundle straight in; the
// adapter lives here so core never imports the services layer (the
// same pattern as core/recap.ts's RecapPhoto).
export interface ReadinessBundleLike {
  /** Identity of the bundle, when the caller carries it (the real
   * TomorrowBundle does). A bundle prepared for another day or trip
   * is not tomorrow's saved truth and is ignored, never attributed. */
  dayId?: string;
  tripId?: string;
  ticketsSaved: number;
  ticketsTotal: number;
  photosSaved: number;
  photosTotal: number;
  missing: readonly { label: string }[];
}

export interface ReadinessSaved {
  /** Verified saved references: tickets plus photos/documents. */
  savedCount: number;
  /** Every reference the bundle counted: tickets plus photos. */
  totalCount: number;
  ticketsSaved: number;
  ticketsTotal: number;
  photosSaved: number;
  photosTotal: number;
  /** Names of the references that are not saved, exactly as the
   * bundle manifest names them, in manifest order. */
  missingNames: string[];
  complete: boolean;
}

export interface ReadinessFirstCommitment {
  itemId: string;
  title: string;
  startMin: number;
  /** The start time as the day renders it, from minutesToLabel. */
  timeLabel: string;
}

export interface ReadinessNext {
  tripId: string;
  todayDayId: string | null;
  todayDate: string;
  tomorrowDayId: string | null;
  tomorrowDate: string | null;
  /** True when today is the trip's last day (or no day follows the
   * now date): the section reports the trip ends, and every tomorrow
   * field below is empty. */
  tripEnds: boolean;
  /** True when the trip is the auto-created startup placeholder with
   *  no user content. Surfaces rendering this readiness must suppress
   *  live trip copy (last day line, preparation line) when true. */
  placeholder: boolean;
  /** The bundle's verified counts, adapted. Null when no bundle was
   * handed in or the trip ends: no saved claim is made either way. */
  saved: ReadinessSaved | null;
  /** Open checks due on tomorrow's date, by title order of the
   * checks machinery (deadline, then creation). */
  dueTomorrow: { id: string; title: string }[];
  /** Tomorrow's first timed anchor or booking, or null when the day
   * has nothing timed. */
  firstCommitment: ReadinessFirstCommitment | null;
  /** One line naming the first commitment, or the honest open day
   * wording. Null when the trip ends. */
  firstCommitmentLine: string | null;
  preparationLine: string;
  /** The one readiness line the recap card leads with. */
  readyLine: string;
}

export interface ReadinessNextInput {
  trip: Trip;
  days: readonly Day[];
  /** The trip's items (any day); only tomorrow's shape the section. */
  items: readonly Item[];
  /**
   * The trip's decision branches, modeled exactly as app.ts and
   * core/now-mode.ts model them: each branch carries its own
   * selectedOptionId, the selections map is built from the branches
   * (filtered to this trip), and first commitment candidates pass
   * through derive.visibleUnderBranch, the same visibility rule
   * Today and Now use. An item on an unchosen branch option is never
   * the first commitment. One refinement beyond visibility: a branch
   * member whose branch has no selection yet is provisional, not a
   * commitment, so it is skipped too; undecided branches surface in
   * the Tomorrow pack, not here. Optional: without branches nothing
   * is hidden and nothing is provisional.
   */
  branches?: readonly Branch[];
  checks: readonly Check[];
  /** The verified tomorrow bundle for tomorrow's day, when the shell
   * prepared one. Absent, the section makes no saved claim. */
  bundle?: ReadinessBundleLike | null;
  /** The now instant: an ISO string or a Date. Its local calendar
   * date names today when currentDayId is not supplied. */
  now: Date | string;
  /** The day the recap is for, when the caller renders a specific
   * day. Wins over the now date. */
  currentDayId?: string | null;
  /** IANA zone for reading datetime deadlines, passed through to
   * deadlineLocalDate. Date only deadlines never need it. */
  timeZone?: string;
}

function nowDateKey(now: Date | string): string {
  const d = now instanceof Date ? now : new Date(now);
  // The traveler's local calendar date, read with the local getters
  // the way todayIso (core/time) and the offline contract read it.
  // A UTC key (toISOString) names yesterday for a traveler east of
  // UTC in their morning hours and tomorrow for one far west in
  // their evening, so this section and the offline contract could
  // disagree about which itinerary day is "today" near midnight.
  const mm = d.getMonth() + 1 < 10 ? '0' + (d.getMonth() + 1) : String(d.getMonth() + 1);
  const dd = d.getDate() < 10 ? '0' + d.getDate() : String(d.getDate());
  return d.getFullYear() + '-' + mm + '-' + dd;
}

function adaptBundle(bundle: ReadinessBundleLike): ReadinessSaved {
  return {
    savedCount: bundle.ticketsSaved + bundle.photosSaved,
    totalCount: bundle.ticketsTotal + bundle.photosTotal,
    ticketsSaved: bundle.ticketsSaved,
    ticketsTotal: bundle.ticketsTotal,
    photosSaved: bundle.photosSaved,
    photosTotal: bundle.photosTotal,
    missingNames: bundle.missing.map((m) => m.label),
    complete: bundle.missing.length === 0,
  };
}

export function buildReadinessNext(input: ReadinessNextInput): ReadinessNext {
  const days = [...input.days]
    .filter((d) => d.tripId === input.trip.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const todayDate = nowDateKey(input.now);
  let today: Day | null = null;
  if (input.currentDayId) {
    today = days.find((d) => d.id === input.currentDayId) ?? null;
  }
  if (!today) {
    today = days.find((d) => d.date === todayDate) ?? null;
  }
  // When now falls before the trip, the first upcoming day is the
  // day to prepare for; when it falls on or after the last day, there
  // is no tomorrow and the trip ends.
  // One meaning of tomorrow, shared with the offline contract (core/tomorrow-day): the next calendar
  // day. Before the trip begins the first day is the one to prepare for.
  const tomorrow: Day | null = today
    ? calendarTomorrow(days, today, todayDate)
    : firstDayWhenBeforeTrip(days, todayDate) ?? calendarTomorrow(days, null, todayDate);

  // Placeholder detection (Defect 13): the auto-created startup trip
  // with no user content must not inherit live trip copy. Suppress
  // the last day line and preparation line entirely.
  const tripItems = input.items.filter((i) => i.tripId === input.trip.id);
  const placeholder = isPlaceholderTrip(input.trip, tripItems);

  if (placeholder) {
    return {
      tripId: input.trip.id,
      todayDayId: today?.id ?? null,
      todayDate: today?.date ?? todayDate,
      tomorrowDayId: null,
      tomorrowDate: null,
      tripEnds: true,
      placeholder: true,
      saved: null,
      dueTomorrow: [],
      firstCommitment: null,
      firstCommitmentLine: null,
      preparationLine: '',
      readyLine: PLACEHOLDER_LINE,
    };
  }

  if (tomorrow === null) {
    return {
      tripId: input.trip.id,
      todayDayId: today?.id ?? null,
      todayDate: today?.date ?? todayDate,
      tomorrowDayId: null,
      tomorrowDate: null,
      tripEnds: true,
      placeholder: false,
      saved: null,
      dueTomorrow: [],
      firstCommitment: null,
      firstCommitmentLine: null,
      preparationLine: READINESS_PREPARATION_LINE,
      readyLine: 'This is the last day of the trip.',
    };
  }

  const tomorrowDay: Day = tomorrow;
  const bundleForTomorrow =
    input.bundle &&
    (input.bundle.dayId === undefined || input.bundle.dayId === tomorrowDay.id) &&
    (input.bundle.tripId === undefined || input.bundle.tripId === input.trip.id)
      ? input.bundle
      : null;
  const saved = bundleForTomorrow ? adaptBundle(bundleForTomorrow) : null;

  const dueTomorrow = sortChecks(
    input.checks.filter(
      (c) =>
        c.tripId === input.trip.id &&
        c.done !== true &&
        deadlineLocalDate(c, input.timeZone) === tomorrowDay.date,
    ),
  ).map((c) => ({ id: c.id, title: c.title.trim() || 'Untitled check' }));

  const tomorrowItems = input.items.filter(
    (i) => i.dayId === tomorrowDay.id && i.tripId === input.trip.id,
  );
  // Branch visibility, the same rule Today and Now apply: the
  // selections map is built from the branches' selectedOptionId, and
  // candidates pass through visibleUnderBranch before anything is
  // picked, so an item on an unchosen branch option can never be
  // named as tomorrow's first commitment.
  const branchSelections = new Map<string, string | null>();
  for (const branch of input.branches ?? []) {
    if (branch.tripId === input.trip.id) {
      branchSelections.set(branch.id, branch.selectedOptionId);
    }
  }
  const visible = visibleUnderBranch(tomorrowItems, branchSelections);
  // A branch member whose branch has no selection yet (or whose
  // branch was not handed in) is provisional, not a commitment: the
  // traveler has not chosen that option, so it cannot set the shape
  // of tomorrow. It is skipped, and the next qualifying item stands;
  // when none qualifies the day is honestly open.
  const isProvisionalBranchMember = (i: Item): boolean =>
    !!i.branchId &&
    !!i.branchOptionId &&
    (branchSelections.get(i.branchId) ?? null) === null;
  // A startMin at or beyond 1440 does not belong to tomorrow: the
  // type allows endMin to overflow past midnight for an item that
  // belongs to the previous day, but a start beyond the day is not
  // this day's commitment (and its clock label would wrap).
  const first =
    timedItems(visible)
      .filter((i) => !isProvisionalBranchMember(i))
      .filter((i) => (i.startMin ?? 0) < 1440)[0] ?? null;
  const firstCommitment: ReadinessFirstCommitment | null = first
    ? {
        itemId: first.id,
        title: first.title.trim() || 'Untitled item',
        startMin: first.startMin ?? 0,
        timeLabel: minutesToLabel(first.startMin ?? 0),
      }
    : null;
  const firstCommitmentLine = firstCommitment
    ? 'First tomorrow: ' + firstCommitment.title + ' at ' + firstCommitment.timeLabel
    : 'Nothing timed tomorrow; the day is open.';

  const readyLine =
    saved === null
      ? 'Ready for tomorrow'
      : saved.totalCount === 0
        ? 'Ready for tomorrow: nothing to save for offline'
        : 'Ready for tomorrow: ' + saved.savedCount + ' of ' + saved.totalCount + ' saved';

  return {
    tripId: input.trip.id,
    todayDayId: today?.id ?? null,
    todayDate: today?.date ?? todayDate,
    tomorrowDayId: tomorrowDay.id,
    tomorrowDate: tomorrowDay.date,
    tripEnds: false,
    placeholder: false,
    saved,
    dueTomorrow,
    firstCommitment,
    firstCommitmentLine,
    preparationLine: READINESS_PREPARATION_LINE,
    readyLine,
  };
}
