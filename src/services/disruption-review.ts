// The change review for a verified on device disruption extraction.
//
// A disruption message (delay, gate change, cancellation) is not a
// confirmation: it carries no booking reference and its flight keeps
// the identity a changed confirmation would need to change, so the
// changed confirmation apply (parse/apply.ts applyChangedConfirmation,
// whose reference and identity gates exist for full confirmations)
// cannot take it. The disruption machinery is the review flow built
// for exactly this shape, and this module is the seam into it:
//
//   prepareDisruptionReview matches the verified change to the one
//   stored flight it names and phrases the review in plain words.
//   Nothing is written by prepare, ever.
//
//   confirmDisruptionReview is the traveler's say so. For a time or
//   gate change it updates the stored item in place (same id; notes,
//   title, status, sort order, creator untouched, the same hand edit
//   protections applyChangedConfirmation documents) and then plans the
//   rest of the day's reflow through the existing planner
//   (services/apply-changed.ts), which the traveler confirms like any
//   other disruption plan. For a cancellation it plans through
//   core/disruption and applies through services/apply-disruption.ts,
//   the path the manual disruption flow already uses.
//
// A change that names no stored flight, or names several the date
// cannot disambiguate, prepares to null: no change, no error.

import type { Repo } from './repo';
import type { Item, Trip } from '../core/types';
import { addDays, minutesToLabel } from '../core/time';
import { localToUtc } from '../core/tz';
import { planDisruption, type DisruptionPlan } from '../core/disruption';
import type { ReflowUndo } from '../core/reflow';
import type { VerifiedDisruptionChange } from '../parse/model-grounding';
import { planReplanForChangedConfirmation } from './apply-changed';
import { applyDisruptionPlan } from './apply-disruption';
import type { ChangedConfirmationResult } from '../parse/apply';

export interface DisruptionReview {
  /** The stored flight item the change names. */
  item: Item;
  change: VerifiedDisruptionChange;
  /** The flight's day date (the item's day), for display and apply. */
  dateIso: string;
  /** The review story in plain traveler words. */
  lines: string[];
  cancelled: boolean;
}

function flightLabel(item: Item, dateIso: string): string {
  const number = item.booking?.flightNumber ?? item.title;
  return `${number} on ${dateIso}`;
}

export async function prepareDisruptionReview(
  repo: Repo,
  trip: Trip,
  change: VerifiedDisruptionChange,
): Promise<DisruptionReview | null> {
  const items = await repo.listTripItems(trip.id);
  const dateByDayId = new Map((await repo.listDays(trip.id)).map((d) => [d.id, d.date]));
  const matches = items.filter(
    (it) =>
      it.status !== 'dropped' &&
      it.booking?.subtype === 'flight' &&
      (it.booking.flightNumber ?? '').toUpperCase().replace(/[\s-]+/g, '') === change.flightNumber &&
      (change.dateIso === null || dateByDayId.get(it.dayId) === change.dateIso),
  );
  // No stored flight by that name, or several the message's date (or
  // lack of one) cannot tell apart: no review, no change.
  if (matches.length !== 1) return null;
  const item = matches[0] as Item;
  const dateIso = dateByDayId.get(item.dayId) ?? change.dateIso ?? '';
  const label = flightLabel(item, dateIso);
  const lines: string[] = [];
  if (change.cancelled) {
    lines.push(`${label} is cancelled, according to this message.`);
    lines.push('Confirming drops the flight and replans the rest of the day around the time it frees.');
    return { item, change, dateIso, lines, cancelled: true };
  }
  if (change.newDepartMin !== null && item.startMin !== null && change.newDepartMin !== item.startMin) {
    lines.push(
      `${label} now departs at ${minutesToLabel(change.newDepartMin)} instead of ${minutesToLabel(item.startMin)}.`,
    );
  }
  if (change.newArriveMin !== null && item.endMin !== null) {
    const storedArriveMin = ((item.endMin % 1440) + 1440) % 1440;
    // Both sides normalized to the day (pass 3 slice 21): the stored
    // side already was, and a new arrival carrying a day offset
    // would otherwise compare unequal to the identical clock time.
    const newArriveMin = ((change.newArriveMin % 1440) + 1440) % 1440;
    if (newArriveMin !== storedArriveMin) {
      lines.push(
        `It now arrives at ${minutesToLabel(newArriveMin)} instead of ${minutesToLabel(storedArriveMin)}.`,
      );
    }
  }
  if (change.newGate !== null && change.newGate !== (item.booking?.gate ?? '')) {
    const old = item.booking?.gate;
    lines.push(
      old
        ? `The gate is now ${change.newGate} instead of ${old}.`
        : `The gate is now ${change.newGate}.`,
    );
  }
  // The verified change restated the stored values exactly: grounded,
  // but nothing actually differs, so there is no review to show.
  if (lines.length === 0) return null;
  if (change.newDepartMin !== null && item.startMin !== null && change.newDepartMin > item.startMin) {
    lines.push('The rest of the day can be replanned around the later departure.');
  }
  return { item, change, dateIso, lines, cancelled: false };
}

export interface ConfirmTimeChangeResult {
  item: Item;
  previous: Item;
  /** The reflow plan for the rest of the day, when the flight moved later. */
  replan: DisruptionPlan | null;
}

/**
 * Apply a confirmed time or gate change in place. Only the fields the
 * verified change names move: departure and arrival minutes (an
 * arrival the message does not restate shifts by the departure delta,
 * preserving the printed duration), the gate, and the stored UTC
 * instants derived from them. Everything else on the item is the
 * traveler's and stays.
 */
export async function confirmDisruptionReview(
  repo: Repo,
  trip: Trip,
  review: DisruptionReview,
): Promise<ConfirmTimeChangeResult | null> {
  if (review.cancelled) return null;
  const { change } = review;
  const current = (await repo.listTripItems(trip.id)).find((i) => i.id === review.item.id);
  if (!current || current.status === 'dropped' || !current.booking) return null;
  // The review was prepared against the snapshot in review.item. If the
  // flight moved since (a retime from any other path), applying would
  // silently overwrite the newer state with figures derived from the
  // stale one, so the confirm refuses and writes nothing; the traveler
  // prepares a fresh review against the current flight.
  const snapshot = review.item;
  if (
    current.startMin !== snapshot.startMin ||
    current.endMin !== snapshot.endMin ||
    current.booking.terminal !== snapshot.booking?.terminal ||
    current.booking.gate !== snapshot.booking?.gate ||
    current.booking.fromCode !== snapshot.booking?.fromCode ||
    current.booking.toCode !== snapshot.booking?.toCode
  ) {
    return null;
  }
  const previous: Item = {
    ...current,
    booking: current.booking ? { ...current.booking } : null,
    conditions: current.conditions ? { ...current.conditions } : null,
  };
  const dateIso = review.dateIso;
  const oldStart = current.startMin;
  const newStart = change.newDepartMin ?? oldStart;
  const delta = oldStart !== null && newStart !== null ? newStart - oldStart : 0;

  let newEnd = current.endMin;
  if (current.endMin !== null) {
    if (change.newArriveMin !== null) {
      const spanDays = Math.floor(current.endMin / 1440);
      newEnd = change.newArriveMin + 1440 * spanDays;
      // The span came from the OLD arrival (pass 3 slice 21): when
      // a delay pushes a same day flight's arrival past midnight,
      // keeping the old span lands the new arrival at or before the
      // new departure, an arrival before the flight leaves. Roll it
      // forward a day at a time until it lands after the departure;
      // a flight never arrives before it departs.
      if (newStart !== null) {
        while (newEnd <= newStart) newEnd += 1440;
      }
    } else if (delta !== 0) {
      newEnd = current.endMin + delta;
    }
  }

  const details = { ...current.booking };
  if (change.newGate !== null) details.gate = change.newGate;
  if (details.fromCode && newStart !== null) {
    const utc = localToUtc(details.fromCode, dateIso, newStart);
    if (utc) details.departureUtc = utc;
  }
  if (details.toCode && newEnd !== null) {
    const arriveDate = addDays(dateIso, Math.floor(newEnd / 1440));
    const arriveMin = ((newEnd % 1440) + 1440) % 1440;
    const utc = localToUtc(details.toCode, arriveDate, arriveMin);
    if (utc) details.arrivalUtc = utc;
  }

  const item: Item = { ...current, startMin: newStart, endMin: newEnd, booking: details };
  await repo.saveItem(item);
  await repo.logEvent(
    trip.id,
    item.id,
    'moved',
    'Disruption message applied: ' + review.lines.join(' '),
  );

  let replan: DisruptionPlan | null = null;
  if (delta > 0) {
    const result: ChangedConfirmationResult = {
      item,
      previous,
      previousDayId: item.dayId,
      dayChanged: false,
      replanDeltaMin: delta,
    };
    replan = await planReplanForChangedConfirmation(repo, trip, result);
  }
  return { item, previous, replan };
}

export interface ConfirmCancellationResult {
  plan: DisruptionPlan;
  undo: ReflowUndo;
}

/**
 * Apply a confirmed cancellation through the existing disruption
 * path: planDisruption computes the reflow, applyDisruptionPlan
 * writes it. Returns the plan (its plainEnglish lines are the review
 * record) and the undo record, like every other disruption apply.
 */
export async function confirmDisruptionCancellation(
  repo: Repo,
  trip: Trip,
  review: DisruptionReview,
): Promise<ConfirmCancellationResult | null> {
  if (!review.cancelled) return null;
  const days = await repo.listDays(trip.id);
  const day = days.find((d) => d.id === review.item.dayId);
  if (!day) return null;
  const dayItems = await repo.listItems(day.id);
  if (!dayItems.some((i) => i.id === review.item.id)) return null;
  const plan = planDisruption(day, dayItems, { kind: 'cancel', itemId: review.item.id });
  const undo = await applyDisruptionPlan(repo, dayItems, plan);
  return { plan, undo };
}
