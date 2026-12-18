// Writes an ImportPlan (parse/itinerary-json.ts) into the repo, either
// as a new trip or into an existing one. Days come from the plan's
// dates (dayForDate creates a missing day), timed entries become
// anchors, bookings keep their provider, reference and flight
// fields, ideas go on the bench, and a choice becomes a decision
// branch whose options are items scoped to it. Nothing is applied
// without the review screen having shown the plan first.

import { checkFromChore, itemIsChore } from '../core/chores';
import type { Repo } from '../services/repo';
import type { Branch, BookingDetails, Check, Day, GuideNote, Item, Trip } from '../core/types';
import { buildEmergencyContact, isDialablePhone } from '../core/emergency-contacts';
import { buildPackingItemsFromLabels } from '../core/packing';
import { newId } from '../core/types';
import { addDays, daysBetween } from '../core/time';
import { dayForDate } from './apply';
import { ticketUrlIn } from '../core/ticket-link';
import type { ImportPlan, PlanItem } from './itinerary-json';
import { bestSuggestion } from './plan-diff';

export interface PlanImportResult {
  trip: Trip;
  days: number;
  entries: number;
  bookings: number;
  ideas: number;
  choices: number;
  checks: number;
  packing: number;
  guide: number;
  contacts: number;
  backups: number;
}

const MAX_DAYS = 366;

function itemFrom(
  plan: PlanItem,
  trip: Trip,
  day: Day,
  order: number,
  createdBy: string,
  now: string,
  patch: Partial<Item> = {},
): Item {
  const kind = plan.type === 'booking' ? 'booking' : plan.type === 'idea' ? 'bench' : 'anchor';
  let booking: BookingDetails | null = null;
  if (plan.booking) {
    booking = {
      subtype: plan.booking.subtype,
      provider: plan.booking.provider,
      reference: plan.booking.reference,
      address: plan.booking.address,
      cutoffs: plan.booking.cutoffs.map((c) => ({ label: c.label, atISO: c.at })),
    };
    if (plan.booking.flightNumber) booking.flightNumber = plan.booking.flightNumber;
    if (plan.booking.fromCode) booking.fromCode = plan.booking.fromCode;
    if (plan.booking.toCode) booking.toCode = plan.booking.toCode;
    if (plan.booking.ticketNumber) booking.ticketNumber = plan.booking.ticketNumber;
    if (plan.booking.paidWith) booking.paidWith = plan.booking.paidWith;
  }
  const notes = [plan.place && kind !== 'booking' ? 'Where: ' + plan.place : '', plan.notes]
    .filter(Boolean)
    .join('\n');
  const conditions =
    kind === 'bench' && (plan.weather || plan.energy)
      ? { ...(plan.weather ? { weather: plan.weather } : {}), ...(plan.energy ? { energy: plan.energy } : {}) }
      : null;
  const benchConditions =
    kind === 'bench' && plan.bestOn ? { ...(conditions ?? {}), dayOfWeek: plan.bestOn } : conditions;
  return {
    id: newId('item'),
    tripId: trip.id,
    dayId: day.id,
    kind,
    title: plan.title,
    notes,
    startMin: kind === 'bench' ? null : plan.startMin,
    endMin: kind === 'bench' ? null : plan.endMin,
    durationMin: plan.durationMin,
    daypart: plan.daypart,
    ...(kind === 'bench' && plan.suggest.length > 0
      ? {
          suggest: plan.suggest.map((x) => ({
            date: x.date,
            rank: x.rank,
            ...(x.startMin !== null ? { startMin: x.startMin } : {}),
          })),
        }
      : {}),
    ...(plan.coords ? { coords: plan.coords } : {}),
    ...(plan.timeFlex ? { timeFlex: plan.timeFlex } : {}),
    ...(plan.importance ? { importance: plan.importance } : {}),
    leaveByBufferMin: null,
    conditions: benchConditions,
    booking,
    branchId: null,
    branchOptionId: null,
    status: plan.dropped ? 'dropped' : 'planned',
    sortOrder: order,
    costAmount: plan.costAmount,
    ...(plan.costMaxAmount !== null ? { costMaxAmount: plan.costMaxAmount } : {}),
    costCurrency: plan.costCurrency,
    createdBy,
    visibility: 'private',
    createdAtISO: now,
    ...patch,
  };
}

export async function applyImportPlan(
  repo: Repo,
  plan: ImportPlan,
  createdBy: string,
  existing?: Trip,
): Promise<PlanImportResult> {
  const now = new Date().toISOString();
  let trip: Trip;
  if (existing) {
    trip = existing;
    // The trip widens to hold what was imported; it never shrinks.
    const start = plan.startDate < trip.startDate ? plan.startDate : trip.startDate;
    const end = plan.endDate > trip.endDate ? plan.endDate : trip.endDate;
    if (start !== trip.startDate || end !== trip.endDate) {
      trip = { ...trip, startDate: start, endDate: end };
      await repo.saveTrip(trip);
    }
  } else {
    trip = {
      id: newId('trip'),
      title: plan.title,
      startDate: plan.startDate,
      endDate: plan.endDate,
      destinations: plan.destinations,
      createdBy,
      createdAtISO: now,
    };
    await repo.saveTrip(trip);
    const span = Math.min(daysBetween(plan.startDate, plan.endDate), MAX_DAYS);
    for (let i = 0; i <= span; i++) {
      await repo.saveDay({ id: newId('day'), tripId: trip.id, date: addDays(plan.startDate, i), title: '', note: '' });
    }
  }

  const result: PlanImportResult = { trip, days: 0, entries: 0, bookings: 0, ideas: 0, choices: 0, checks: 0, packing: 0, guide: 0, contacts: 0, backups: 0 };
  let firstDay: Day | null = null;

  // Substitute stitch map: tracks PlanItem → saved Item for every
  // saved entry so that substituteFor references can be resolved to
  // item ids in the post-save stitch below.
  const planToItem = new Map<PlanItem, Item>();

  for (const planDay of plan.days) {
    const day = await dayForDate(repo, trip, planDay.date);
    if (!firstDay) firstDay = day;
    const next: Day = {
      ...day,
      title: day.title || planDay.title,
      note: [day.note, planDay.note].filter(Boolean).join('\n'),
    };
    if (planDay.rest.length > 0) {
      next.protectedGaps = [
        ...(day.protectedGaps ?? []),
        ...planDay.rest.map((r) => ({ startMin: r.startMin, endMin: r.endMin, ...(r.label ? { label: r.label } : {}) })),
      ];
    }
    if (next.title !== day.title || next.note !== day.note || planDay.rest.length > 0) await repo.saveDay(next);
    result.days += 1;
    let order = 0;
    for (const entry of planDay.entries) {
      order += 10;
      if ('item' in entry) {
        const item = itemFrom(entry.item, trip, next, order, createdBy, now);
        await repo.saveItem(item);
        planToItem.set(entry.item, item);
        await repo.logEvent(trip.id, item.id, 'created', 'Imported from an itinerary');
        result.entries += 1;
        if (item.status === 'dropped') result.backups += 1;
        if (item.kind === 'booking') result.bookings += 1;
        if (item.kind === 'bench') result.ideas += 1;
        continue;
      }
      const branch: Branch = {
        id: newId('branch'),
        tripId: trip.id,
        dayId: next.id,
        label: entry.choice.label,
        scope: entry.choice.scope,
        options: entry.choice.options.map((o) => ({ id: newId('opt'), label: o.title })),
        selectedOptionId: null,
        createdBy,
      };
      await repo.saveBranch(branch);
      for (let i = 0; i < entry.choice.options.length; i++) {
        order += 1;
        const item = itemFrom(entry.choice.options[i], trip, next, order, createdBy, now, {
          branchId: branch.id,
          branchOptionId: branch.options[i].id,
        });
        await repo.saveItem(item);
        planToItem.set(entry.choice.options[i], item);
        await repo.logEvent(trip.id, item.id, 'created', 'Imported from an itinerary');
        result.entries += 1;
      }
      result.choices += 1;
    }
  }

  if (plan.ideas.length > 0) {
    const home = firstDay ?? (await dayForDate(repo, trip, trip.startDate));
    // Build a map from city name (lowercase) to the first day that has
    // entries in that city, so a bench idea with a place but no suggest
    // list lands on a day in its own city rather than on the trip's
    // first day.
    const cityToDay = new Map<string, Day>();
    for (const planDay of plan.days) {
      for (const entry of planDay.entries) {
        const place = 'item' in entry ? entry.item.place : '';
        const city = cityFromPlace(place);
        if (city && !cityToDay.has(city)) {
          const d = await findDay(repo, trip, planDay.date);
          if (d) cityToDay.set(city, d);
        }
      }
    }
    let order = 1000;
    for (const idea of plan.ideas) {
      order += 10;
      // An idea lives on its best ranked suggestion day; with no
      // suggestion it lands on the first day in its city, falling back
      // to the home day only when no city matches.
      const best = bestSuggestion(idea.suggest);
      let target: Day;
      if (best) {
        target = (await findDay(repo, trip, best.date)) ?? home;
      } else {
        const city = cityFromPlace(idea.place);
        const matchedDay = city
          ? [...cityToDay.entries()].find(([c]) => cityMatchesDay(city, c))?.[1]
          : undefined;
        target = matchedDay ?? home;
      }
      const item = itemFrom(idea, trip, target, order, createdBy, now);
      await repo.saveItem(item);
      planToItem.set(idea, item);
      await repo.logEvent(trip.id, item.id, 'created', 'Imported from an itinerary');
      result.ideas += 1;
    }
  }

  // Prep lines ("Final pack to the cabin limit") that came in as day entries
  // belong on the checklist: move the ones this import just created, with the
  // same conservative test the manual Move to Checklist tap uses.
  {
    const days = await repo.listDays(trip.id);
    for (const d of days) {
      for (const it of await repo.listItems(d.id)) {
        if (it.createdAtISO !== now || !itemIsChore(it)) continue;
        await repo.saveCheck(checkFromChore(it, d, { id: newId('check'), createdBy, atISO: now }));
        await repo.removeItem(it.id);
        result.checks += 1;
      }
    }
  }

  // A fixed plan that comes with a ticket link but no booking needs its ticket
  // bought: give it a to-do on its day, linked to the stop. The itinerary's
  // ticket tile crosses off once the ticket is in the wallet.
  {
    const days = await repo.listDays(trip.id);
    const existingChecks = await repo.listChecks(trip.id);
    for (const d of days) {
      for (const it of await repo.listItems(d.id)) {
        if (it.kind !== 'anchor' || it.status !== 'planned' || it.booking || it.createdAtISO !== now) continue;
        const url = ticketUrlIn(it.notes);
        if (!url || existingChecks.some((c) => c.itemId === it.id)) continue;
        await repo.saveCheck({
          id: newId('check'),
          tripId: trip.id,
          dayId: d.id,
          itemId: it.id,
          title: 'Buy tickets: ' + it.title,
          notes: url,
          deadline: d.date,
          done: false,
          createdBy,
          createdAtISO: now,
        });
        result.checks += 1;
      }
    }
  }

  // --- Substitute stitch (Defect 30, Item 2) ---
  // Walk saved bench items whose PlanItems carry resolved substituteFor
  // references. Set substituteForIds from the planToItem map and save
  // each changed item again. A reference whose target was never saved
  // (cannot happen for a resolved reference) is dropped silently.
  {
    // Build a reverse lookup: for each PlanItem that became an Item,
    // index by (title, date) so we can find the target Item from the
    // substituteFor reference's (title, date).
    const titleDateToItem = new Map<string, Item>();
    const days = await repo.listDays(trip.id);
    for (const [pi, it] of planToItem) {
      const itemDay = days.find((d) => d.id === it.dayId);
      if (itemDay) {
        const key = pi.title.trim() + '\0' + itemDay.date;
        if (!titleDateToItem.has(key)) {
          titleDateToItem.set(key, it);
        }
      }
    }

    for (const [pi, savedItem] of planToItem) {
      if (pi.type !== 'idea' || (pi.substituteFor ?? []).length === 0) continue;
      const ids: string[] = [];
      const seen = new Set<string>();
      for (const ref of (pi.substituteFor ?? [])) {
        if (!ref.date) continue; // unresolved (no date) references were already cleared by the parser
        const key = ref.title.trim() + '\0' + ref.date;
        if (seen.has(key)) continue;
        seen.add(key);
        const targetItem = titleDateToItem.get(key);
        if (targetItem) {
          ids.push(targetItem.id);
        }
        // If not found, drop silently per the design
      }
      if (ids.length > 0) {
        savedItem.substituteForIds = ids;
        await repo.saveItem(savedItem);
      }
    }
  }

  for (const c of plan.checks) {
    const day = c.date ? await dayForDate(repo, trip, c.date) : null;
    const check: Check = {
      id: newId('check'),
      tripId: trip.id,
      dayId: day ? day.id : null,
      itemId: null,
      title: c.title,
      ...(c.notes ? { notes: c.notes } : {}),
      deadline: c.deadline,
      done: false,
      createdBy,
      createdAtISO: now,
    };
    await repo.saveCheck(check);
    result.checks += 1;
  }

  if (plan.packing.length > 0) {
    const have = await repo.listPackingItems(trip.id);
    const labels = plan.packing.filter((l) => !have.some((h) => h.label.toLowerCase() === l.toLowerCase()));
    const base = have.reduce((m, i) => Math.max(m, i.sortOrder), 0);
    for (const item of buildPackingItemsFromLabels(trip.id, labels, createdBy)) {
      await repo.savePackingItem({ ...item, sortOrder: base + item.sortOrder });
      result.packing += 1;
    }
  }

  const existingGuide = await repo.listGuideNotes(trip.id);
  let gOrder = existingGuide.reduce((m, n) => Math.max(m, n.sortOrder), 0);
  for (const g of plan.guide) {
    gOrder += 10;
    const note: GuideNote = {
      id: newId('guide'),
      tripId: trip.id,
      section: g.section,
      title: g.title,
      body: g.body,
      place: g.place,
      ...(g.origin === 'ai' ? { source: 'ai' as const } : {}),
      sortOrder: gOrder,
      createdBy,
      createdAtISO: now,
    };
    await repo.saveGuideNote(note);
    result.guide += 1;
  }

  for (const c of plan.contacts) {
    if (!isDialablePhone(c.phone)) continue;
    await repo.saveEmergencyContact(
      buildEmergencyContact({ tripId: trip.id, name: c.name, phone: c.phone, relationship: c.relationship, email: c.email, createdBy }),
    );
    result.contacts += 1;
  }
  return result;
}

/**
 * Extract the trailing city name from a place string like "Thonburi, Bangkok"
 * or "5 Tani Rd. (Banglampoo), Taladyod Phranakorn, 10200, Bangkok".
 * Returns the last comma-separated segment, trimmed and lowercased, or
 * empty string when the place is empty.
 */
export function cityFromPlace(place: string): string {
  if (!place) return '';
  const parts = place.split(',');
  return parts[parts.length - 1].trim().toLowerCase();
}

/**
 * True when an idea's city and a day entry's city refer to the same place.
 * Exact match, or one is a prefix of the other followed by a space
 * (so "siem reap" matches "siem reap countryside" and vice versa).
 */
export function cityMatchesDay(ideaCity: string, dayCity: string): boolean {
  if (!ideaCity || !dayCity) return false;
  if (ideaCity === dayCity) return true;
  if (ideaCity.startsWith(dayCity + ' ') || dayCity.startsWith(ideaCity + ' ')) return true;
  return false;
}

async function findDay(repo: Repo, trip: Trip, date: string): Promise<Day | null> {
  const days = await repo.listDays(trip.id);
  return days.find((d) => d.date === date) ?? null;
}
