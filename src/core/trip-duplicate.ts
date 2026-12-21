// Duplicate a past trip with new dates in one tap.
//
// The copy runs over the export and import machinery in place:
// exportTrip produces the structured file, then every record is
// rebuilt with fresh ids and shifted dates. What the export does
// not carry (device-local photos, expenses, recaps) does not copy.
//
// The source trip is never modified.

import type { Repo } from '../services/repo';
import { exportTrip, type ExportedTrip } from './trip-export';
import { newId } from './types';
import type {
  Trip, Day, Item, Branch, Check, PackingItem, GuideNote,
  EmergencyContact, BranchOption,
} from './types';

const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDate(iso: string): number {
  const m = ISO_DATE.exec(iso);
  if (!m) throw new RangeError('Expected ISO date: ' + iso);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function addDaysIso(iso: string, n: number): string {
  return new Date(parseIsoDate(iso) + n * DAY_MS).toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((parseIsoDate(b) - parseIsoDate(a)) / DAY_MS);
}

/** Shift an ISO date string by deltaDays. */
function shiftDate(iso: string, deltaDays: number): string {
  return addDaysIso(iso, deltaDays);
}

/** Shift an ISO datetime string's date portion by deltaDays, keeping time of day. */
function shiftDatetime(iso: string, deltaDays: number): string {
  if (!iso) return iso;
  // If it's just a date, shift it.
  if (ISO_DATE.test(iso)) return shiftDate(iso, deltaDays);
  // Otherwise it's a full datetime; shift the date portion.
  const dateStr = iso.slice(0, 10);
  const rest = iso.slice(10);
  return shiftDate(dateStr, deltaDays) + rest;
}

export interface DuplicateResult {
  trip: Trip;
  days: Day[];
  items: Item[];
  branches: Branch[];
  checks: Check[];
  packing: PackingItem[];
  guide: GuideNote[];
  contacts: EmergencyContact[];
}

/**
 * Duplicate a trip with new dates. All ids are fresh. All dates shift
 * by the delta between the source first day and newStartDate. Times
 * of day are unchanged. The source is not modified.
 */
export async function duplicateTrip(
  repo: Repo,
  sourceTripId: string,
  newStartDate: string,
  options: { title?: string; createdBy: string; nowISO: string },
): Promise<DuplicateResult> {
  const sourceTrip = await repo.getTrip(sourceTripId);
  if (!sourceTrip) throw new Error('Trip not found: ' + sourceTripId);

  const deltaDays = daysBetween(sourceTrip.startDate, newStartDate);

  const sourceDays = await repo.listDays(sourceTripId);
  const sourceItems = await repo.listTripItems(sourceTripId);
  const sourceBranches = await repo.listTripBranches(sourceTripId);
  const sourceChecks = await repo.listChecks(sourceTripId);
  const sourcePacking = await repo.listPackingItems(sourceTripId);
  const sourceGuide = await repo.listGuideNotes(sourceTripId);
  const sourceContacts = await repo.listEmergencyContacts(sourceTripId);

  // Fresh trip
  const tripId = newId('trip');
  const trip: Trip = {
    id: tripId,
    title: options.title ?? (sourceTrip.title + ' again'),
    startDate: shiftDate(sourceTrip.startDate, deltaDays),
    endDate: shiftDate(sourceTrip.endDate, deltaDays),
    destinations: [...sourceTrip.destinations],
    createdBy: options.createdBy,
    createdAtISO: options.nowISO,
  };

  // Id maps: old id -> new id
  const dayIdMap = new Map<string, string>();
  const itemIdMap = new Map<string, string>();
  const branchIdMap = new Map<string, string>();
  const optionIdMap = new Map<string, string>();
  const checkIdMap = new Map<string, string>();

  // Days
  const days: Day[] = sourceDays.map((d) => {
    const id = newId('day');
    dayIdMap.set(d.id, id);
    return {
      ...d,
      id,
      tripId,
      date: shiftDate(d.date, deltaDays),
      cutOrder: d.cutOrder ? d.cutOrder.map(() => '') : undefined, // cleared; will remap below
    };
  });
  // Fix cutOrder references
  for (let i = 0; i < days.length; i++) {
    const src = sourceDays[i];
    if (src.cutOrder) {
      // We'll remap after items are created
      days[i].cutOrder = undefined; // set below
    }
  }

  // Branches
  const branches: Branch[] = sourceBranches.map((b) => {
    const id = newId('branch');
    branchIdMap.set(b.id, id);
    const options: BranchOption[] = b.options.map((o) => {
      const oid = newId('opt');
      optionIdMap.set(o.id, oid);
      return { id: oid, label: o.label };
    });
    return {
      ...b,
      id,
      tripId,
      dayId: dayIdMap.get(b.dayId) ?? b.dayId,
      options,
      selectedOptionId: b.selectedOptionId ? (optionIdMap.get(b.selectedOptionId) ?? null) : null,
      createdBy: options.length ? b.createdBy : b.createdBy,
    };
  });

  // Items
  const items: Item[] = sourceItems.map((item) => {
    const id = newId('item');
    itemIdMap.set(item.id, id);
    const newItem: Item = {
      ...item,
      id,
      tripId,
      dayId: dayIdMap.get(item.dayId) ?? item.dayId,
      branchId: item.branchId ? (branchIdMap.get(item.branchId) ?? null) : null,
      branchOptionId: item.branchOptionId ? (optionIdMap.get(item.branchOptionId) ?? null) : null,
      forCheckId: undefined, // remap below
      substituteForIds: undefined, // remap below
      createdAtISO: options.nowISO,
      // Shift suggest dates
      suggest: item.suggest
        ? item.suggest.map((s) => ({
            ...s,
            date: shiftDate(s.date, deltaDays),
          }))
        : undefined,
      // Shift booking dates
      booking: item.booking
        ? {
            ...item.booking,
            checkInDate: item.booking.checkInDate
              ? shiftDate(item.booking.checkInDate, deltaDays)
              : undefined,
            checkOutDate: item.booking.checkOutDate
              ? shiftDate(item.booking.checkOutDate, deltaDays)
              : undefined,
            departureUtc: item.booking.departureUtc
              ? shiftDatetime(item.booking.departureUtc, deltaDays)
              : undefined,
            arrivalUtc: item.booking.arrivalUtc
              ? shiftDatetime(item.booking.arrivalUtc, deltaDays)
              : undefined,
            cutoffs: (item.booking.cutoffs ?? []).map((c) => ({
              label: c.label,
              atISO: shiftDatetime(c.atISO, deltaDays),
            })),
            cancellationDeadlineISO: item.booking.cancellationDeadlineISO
              ? shiftDatetime(item.booking.cancellationDeadlineISO, deltaDays)
              : undefined,
          }
        : null,
    };
    return newItem;
  });

  // Remap substituteForIds and forCheckId
  for (const item of items) {
    const src = sourceItems.find((s) => itemIdMap.get(s.id) === item.id);
    if (src?.substituteForIds) {
      item.substituteForIds = src.substituteForIds
        .map((id) => itemIdMap.get(id))
        .filter((id): id is string => id !== undefined);
    }
  }

  // Fix cutOrder on days
  for (let i = 0; i < days.length; i++) {
    const src = sourceDays[i];
    if (src.cutOrder && src.cutOrder.length > 0) {
      days[i].cutOrder = src.cutOrder
        .map((id) => itemIdMap.get(id))
        .filter((id): id is string => id !== undefined);
    }
  }

  // Checks
  const checks: Check[] = sourceChecks.map((c) => {
    const id = newId('check');
    checkIdMap.set(c.id, id);
    return {
      ...c,
      id,
      tripId,
      dayId: c.dayId ? (dayIdMap.get(c.dayId) ?? null) : null,
      itemId: c.itemId ? (itemIdMap.get(c.itemId) ?? null) : null,
      deadline: shiftDate(c.deadline, deltaDays),
      reservedItemId: c.reservedItemId ? (itemIdMap.get(c.reservedItemId) ?? undefined) : undefined,
      recurrenceOf: c.recurrenceOf ? (checkIdMap.get(c.recurrenceOf) ?? undefined) : undefined,
      done: false,
      status: undefined,
      createdAtISO: options.nowISO,
    };
  });

  // Remap forCheckId on items
  for (const item of items) {
    const src = sourceItems.find((s) => itemIdMap.get(s.id) === item.id);
    if (src?.forCheckId) {
      item.forCheckId = checkIdMap.get(src.forCheckId);
    }
  }

  // Packing
  const packing: PackingItem[] = sourcePacking.map((p) => ({
    ...p,
    id: newId('pack'),
    tripId,
    done: false,
    createdAtISO: options.nowISO,
  }));

  // Guide
  const guide: GuideNote[] = sourceGuide.map((g) => ({
    ...g,
    id: newId('guide'),
    tripId,
    createdAtISO: options.nowISO,
  }));

  // Contacts
  const contacts: EmergencyContact[] = sourceContacts.map((c) => ({
    ...c,
    id: newId('contact'),
    tripId,
    createdAtISO: options.nowISO,
  }));

  return { trip, days, items, branches, checks, packing, guide, contacts };
}
