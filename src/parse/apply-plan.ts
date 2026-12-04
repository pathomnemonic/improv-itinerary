// Writes an ImportPlan (parse/itinerary-json.ts) into the repo, either
// as a new trip or into an existing one. Days come from the plan's
// dates (dayForDate creates a missing day), timed entries become
// anchors, bookings keep their provider, reference and flight
// fields, ideas go on the bench, and a choice becomes a decision
// branch whose options are items scoped to it. Nothing is applied
// without the review screen having shown the plan first.

import type { Repo } from '../services/repo';
import type { Branch, BookingDetails, Day, Item, Trip } from '../core/types';
import { newId } from '../core/types';
import { addDays, daysBetween } from '../core/time';
import { dayForDate } from './apply';
import type { ImportPlan, PlanItem } from './itinerary-json';

export interface PlanImportResult {
  trip: Trip;
  days: number;
  entries: number;
  bookings: number;
  ideas: number;
  choices: number;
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
      cutoffs: [],
    };
    if (plan.booking.flightNumber) booking.flightNumber = plan.booking.flightNumber;
    if (plan.booking.fromCode) booking.fromCode = plan.booking.fromCode;
    if (plan.booking.toCode) booking.toCode = plan.booking.toCode;
  }
  const notes = [plan.place && kind !== 'booking' ? 'Where: ' + plan.place : '', plan.notes]
    .filter(Boolean)
    .join('\n');
  const conditions =
    kind === 'bench' && (plan.weather || plan.energy)
      ? { ...(plan.weather ? { weather: plan.weather } : {}), ...(plan.energy ? { energy: plan.energy } : {}) }
      : null;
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
    leaveByBufferMin: null,
    conditions,
    booking,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: order,
    costAmount: plan.costAmount,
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

  const result: PlanImportResult = { trip, days: 0, entries: 0, bookings: 0, ideas: 0, choices: 0 };
  let firstDay: Day | null = null;

  for (const planDay of plan.days) {
    const day = await dayForDate(repo, trip, planDay.date);
    if (!firstDay) firstDay = day;
    const next: Day = {
      ...day,
      title: day.title || planDay.title,
      note: [day.note, planDay.note].filter(Boolean).join('\n'),
    };
    if (next.title !== day.title || next.note !== day.note) await repo.saveDay(next);
    result.days += 1;
    let order = 0;
    for (const entry of planDay.entries) {
      order += 10;
      if ('item' in entry) {
        const item = itemFrom(entry.item, trip, next, order, createdBy, now);
        await repo.saveItem(item);
        await repo.logEvent(trip.id, item.id, 'created', 'Imported from an itinerary');
        result.entries += 1;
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
        await repo.logEvent(trip.id, item.id, 'created', 'Imported from an itinerary');
        result.entries += 1;
      }
      result.choices += 1;
    }
  }

  if (plan.ideas.length > 0) {
    const home = firstDay ?? (await dayForDate(repo, trip, trip.startDate));
    let order = 1000;
    for (const idea of plan.ideas) {
      order += 10;
      const item = itemFrom(idea, trip, home, order, createdBy, now);
      await repo.saveItem(item);
      await repo.logEvent(trip.id, item.id, 'created', 'Imported from an itinerary');
      result.ideas += 1;
    }
  }
  return result;
}
