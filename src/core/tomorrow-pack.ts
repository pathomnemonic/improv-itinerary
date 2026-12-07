// Offline pack manifest for tomorrow.
// Pure data in, pure data out. No IO, no clock, no mutation of inputs.
//
// Notes on how the rules map onto core/types.ts:
// - "Visible" means the item belongs to this day and its status is not
//   'dropped'. A stay also belongs to every day it covers, check in day
//   through check out day, not only the day its record sits on. Item
//   .visibility ('private' | 'shared') controls sharing, not whether the
//   traveler sees the item, so it does not filter the pack. Branch
//   records, when the caller supplies them, drive only the pack's
//   branchDecisions list (core/branch-decisions); the entries still
//   pack branch items like any other item.
// - Check carries a required ISO date deadline, so a check is packed when
//   it is not done, belongs to the day's trip, and it touches the day
//   (checkTouchesDay in checks.ts), or its deadline falls on the day's
//   date, or it is an overdue trip level check: an undone check whose
//   deadline has passed rides along on the next day's pack instead of
//   being silently lost.
// - Item has no "place" field. The only location field is
//   Item.booking.address, so a non-blank booking address on a visible item
//   turns the phrase entry on.

import type { Branch, Check, Day, Item } from './types';
import { checkIsOpen, checkTouchesDay } from './checks';
import { unresolvedBranchDecisions, type BranchDecision } from './branch-decisions';

export type PackEntryKind = 'item' | 'ticket' | 'check' | 'document' | 'phrase';

export const PACK_ENTRY_KINDS: readonly PackEntryKind[] = [
  'item',
  'ticket',
  'check',
  'document',
  'phrase',
];

export interface PackEntry {
  kind: PackEntryKind;
  refId: string;
  label: string;
  reason: string;
}

export interface TomorrowPack {
  dayId: string;
  date: string;
  entries: PackEntry[];
  /**
   * Tomorrow's unresolved decision branches (core/branch-decisions),
   * for the evening before surfacing on the pack card. Empty when the
   * caller supplied no branches or every branch is already resolved.
   */
  branchDecisions: BranchDecision[];
}

export interface TomorrowPackInput {
  day: Day;
  items: Item[];
  checks: Check[];
  documentIds: string[];
  /** The day's branches, when the caller has them. Absent, the pack
   *  carries no branch decisions (the pre branch behavior). */
  branches?: Branch[];
  /** IANA zone for reading datetime check deadlines, passed through
   *  to deadlineLocalDate. Without it a datetime deadline is read by
   *  its UTC date, which is the wrong day for most of the world; the
   *  shell passes the device zone. Date only deadlines never need it. */
  timeZone?: string;
}

export interface PackSummary {
  total: number;
  byKind: Record<string, number>;
}

const PHRASE_REASON = "Key phrases for the day's places";

function isVisibleOnDay(item: Item, day: Day): boolean {
  if (item.status === 'dropped') return false;
  // The pack is one trip's. The dayId path below was safe in
  // practice (day ids are unique across trips, so a foreign item's
  // dayId cannot equal this day's), but the stay coverage path has
  // no such anchor: another trip's hotel whose check in and check
  // out dates span this day's date would otherwise pack its title
  // and ticket reference into this trip's pack. Scope every item
  // to the pack's trip before either path runs.
  if (item.tripId !== day.tripId) return false;
  if (item.dayId === day.id) return true;
  // A stay covers every night: the item record sits on the check in day,
  // but the traveler is still in the property on the days between, and
  // still needs it offline on the check out morning.
  const b = item.booking;
  if (item.kind === 'booking' && b && b.subtype === 'hotel') {
    const from = b.checkInDate;
    const to = b.checkOutDate ?? b.checkInDate;
    if (from && to) return from <= day.date && day.date <= to;
  }
  return false;
}

function hasPlace(item: Item): boolean {
  const address = item.booking?.address;
  return typeof address === 'string' && address.trim().length > 0;
}

function compareItems(a: Item, b: Item): number {
  return (
    a.sortOrder - b.sortOrder ||
    (a.startMin ?? 9999) - (b.startMin ?? 9999) ||
    a.title.localeCompare(b.title)
  );
}

function ticketLabel(item: Item): string {
  const title = item.title.trim();
  if (title) return title;
  const b = item.booking;
  if (b && b.subtype === 'flight') {
    const flight = [b.carrier, b.flightNumber].filter((p) => !!p && p.trim()).join(' ');
    const route = b.fromCode && b.toCode ? b.fromCode + ' to ' + b.toCode : '';
    const label = [flight, route].filter((p) => p.length > 0).join(' ');
    if (label) return label;
  }
  if (b && b.provider.trim()) return b.provider.trim();
  return 'Untitled booking';
}

function ticketReason(item: Item): string {
  const noun = item.booking ? item.booking.subtype + ' booking' : 'booking';
  return 'Cache the in app ticket for this ' + noun;
}

function itemReason(item: Item): string {
  switch (item.kind) {
    case 'anchor':
      return 'Booked plan for the day, keep details offline';
    case 'bench':
      return 'Idea for the day, keep details offline';
    default:
      return 'Keep item details offline';
  }
}

function dateOnly(iso: string): string {
  return iso.slice(0, 10);
}

// The calendar date a deadline falls on. A plain ISO date is itself. A
// datetime is read in the given IANA time zone when one is supplied
// (the place the traveler will be, not the device's), and falls back to
// its UTC date when none is: an honest default, named here because a
// deadline near midnight can land on different dates in different zones.
export function deadlineLocalDate(check: Check, timeZone?: string): string {
  const deadline = check.deadline;
  if (/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return deadline;
  if (timeZone) {
    const ms = Date.parse(deadline);
    if (Number.isFinite(ms)) {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date(ms));
      const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
      const ymd = get('year') + '-' + get('month') + '-' + get('day');
      if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
    }
  }
  return dateOnly(deadline);
}

export type CheckMatch = 'attached' | 'due' | 'overdue';

// Why a check belongs in this day's pack, or null when it does not.
// 'attached': the check touches the day (its own dayId, or its item sits
// on the day) through checkTouchesDay, the same rule the recap uses.
// 'due': its deadline date is the day's date. 'overdue': a trip level
// check (no day, no item) whose deadline has passed and is still open;
// it rides along until it is done rather than vanishing.
export function checkMatch(
  check: Check,
  day: Day,
  itemsById: ReadonlyMap<string, Item> = new Map(),
  timeZone?: string,
): CheckMatch | null {
  if (!checkIsOpen(check)) return null;
  if (check.tripId !== day.tripId) return null;
  if (checkTouchesDay(check, day, itemsById)) return 'attached';
  const due = deadlineLocalDate(check, timeZone);
  if (due === day.date) return 'due';
  if (due < day.date && check.dayId === null && check.itemId === null) return 'overdue';
  return null;
}

function checkReason(
  check: Check,
  day: Day,
  itemsById: ReadonlyMap<string, Item>,
  timeZone?: string,
): string {
  const match = checkMatch(check, day, itemsById, timeZone);
  if (match === 'overdue') return 'Open check overdue, still to do';
  if (match === 'attached') return 'Open check attached to this day';
  return 'Open check due on this day';
}

export function buildTomorrowPack(input: TomorrowPackInput): TomorrowPack {
  const { day } = input;
  const entries: PackEntry[] = [];

  const visibleItems = input.items
    .filter((item) => isVisibleOnDay(item, day))
    .slice()
    .sort(compareItems);

  for (const item of visibleItems) {
    if (item.kind === 'booking') {
      entries.push({
        kind: 'ticket',
        refId: item.id,
        label: ticketLabel(item),
        reason: ticketReason(item),
      });
    } else {
      entries.push({
        kind: 'item',
        refId: item.id,
        label: item.title.trim() || 'Untitled item',
        reason: itemReason(item),
      });
    }
  }

  const itemsById = new Map(input.items.map((i) => [i.id, i] as const));
  const openChecks = input.checks
    .filter((check) => checkMatch(check, day, itemsById, input.timeZone) !== null)
    .slice()
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.title.localeCompare(b.title));

  for (const check of openChecks) {
    entries.push({
      kind: 'check',
      refId: check.id,
      label: check.title.trim() || 'Untitled check',
      reason: checkReason(check, day, itemsById, input.timeZone),
    });
  }

  const seenDocs = new Set<string>();
  for (const docId of input.documentIds) {
    if (!docId || seenDocs.has(docId)) continue;
    seenDocs.add(docId);
    entries.push({
      kind: 'document',
      refId: docId,
      label: 'Document ' + docId,
      reason: 'Offline copy from the documents vault',
    });
  }

  if (visibleItems.some(hasPlace)) {
    entries.push({
      kind: 'phrase',
      refId: day.id,
      label: 'Key phrases for ' + (day.title.trim() || day.date),
      reason: PHRASE_REASON,
    });
  }

  return {
    dayId: day.id,
    date: day.date,
    entries,
    branchDecisions: input.branches
      ? unresolvedBranchDecisions(day, input.items, input.branches)
      : [],
  };
}

export function packSummary(pack: TomorrowPack): PackSummary {
  const byKind: Record<string, number> = {};
  for (const kind of PACK_ENTRY_KINDS) byKind[kind] = 0;
  for (const entry of pack.entries) {
    byKind[entry.kind] = (byKind[entry.kind] ?? 0) + 1;
  }
  return { total: pack.entries.length, byKind };
}
