// Flight check-in reminder generator. Pure and deterministic.
//
// For every planned flight booking with a departureUtc, one generated check
// whose deadline is 24 hours before departure, titled in plain words naming
// the flight (carrier and flight number, and the route when known), with
// sourceRef 'flight-check-in' and a stable key that includes the flight
// item id so it survives regeneration.
//
// Reconciliation follows the same create / keep / retire contract as
// readiness-gen.ts:
//   create: desired checks not yet present.
//   keep:   existing generated checks that stay (done ones are NEVER
//           resurrected).
//   retire: existing OPEN generated checks whose flight is gone
//           (dropped, cancelled, or removed from the trip).
//
// The key is sourceRef + itemId + deadlineISO so a flight whose
// departure moves moves its check's deadline too.

import type { Check, Item, Trip } from './types';
import { checkinLinkFor } from '../data/checkin-links';

const SOURCE_REF = 'flight-check-in';
const DAY_MS = 86_400_000;

function isoDateFromUtc(utcIso: string, offsetMs: number): string {
  const ms = Date.parse(utcIso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + offsetMs);
  return d.toISOString().slice(0, 10);
}

function deadlineFromDeparture(departureUtc: string): string {
  const ms = Date.parse(departureUtc);
  if (!Number.isFinite(ms)) return '';
  // 24 hours before departure, as an ISO date
  const d = new Date(ms - DAY_MS);
  return d.toISOString().slice(0, 10);
}

function flightTitle(item: Item): string {
  const bk = item.booking;
  if (!bk) return 'Check in for your flight';
  const parts: string[] = [];
  const carrier = (bk.carrier ?? '').trim();
  const num = (bk.flightNumber ?? '').trim();
  if (carrier && num) {
    parts.push(carrier + num);
  } else if (num) {
    parts.push(num);
  }
  const from = (bk.fromCode ?? '').trim();
  const to = (bk.toCode ?? '').trim();
  if (from && to) {
    parts.push(from + ' to ' + to);
  }
  if (parts.length === 0) return 'Check in for your flight';
  return 'Check in for ' + parts.join(' ');
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function createdAtFrom(todayISO: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(todayISO)) return todayISO + 'T00:00:00.000Z';
  return todayISO;
}

export interface FlightCheckinPlan {
  create: Check[];
  keep: Check[];
  retire: Check[];
}

function keyOf(itemId: string, deadline: string): string {
  return SOURCE_REF + '|' + itemId + '|' + deadline;
}

export function generateFlightCheckins(
  trip: Trip,
  items: readonly Item[],
  existingChecks: readonly Check[],
  todayISO: string,
): FlightCheckinPlan {
  const tripItems = items.filter((i) => i.tripId === trip.id);
  const desired = new Map<string, Check>();

  for (const item of tripItems) {
    if (item.kind !== 'booking') continue;
    if (item.booking?.subtype !== 'flight') continue;
    if (item.status !== 'planned') continue;
    if (!item.booking.departureUtc) continue;

    const deadline = deadlineFromDeparture(item.booking.departureUtc);
    if (!deadline) continue;

    const title = flightTitle(item);
    const link = checkinLinkFor(item.booking.carrier)?.url ?? null;
    const key = keyOf(item.id, deadline);

    if (!desired.has(key)) {
      const check: Check = {
        id: 'gen_flight-checkin_' + slug(item.id) + '_' + deadline,
        tripId: trip.id,
        dayId: item.dayId,
        itemId: item.id,
        title,
        notes: link
          ? 'Check in online: ' + link
          : 'Check in with your airline. The check in link for this carrier is not in our records.',
        deadline,
        done: false,
        createdBy: trip.createdBy,
        createdAtISO: createdAtFrom(todayISO),
        generated: true,
        sourceRef: SOURCE_REF,
      };
      desired.set(key, check);
    }
  }

  // Existing generated checks from this generator
  const existing = existingChecks.filter(
    (c) => c.tripId === trip.id && c.generated === true && c.sourceRef === SOURCE_REF,
  );

  const byKey = new Map<string, Check>();
  for (const c of existing) {
    if (c.itemId) byKey.set(keyOf(c.itemId, c.deadline), c);
  }

  const create: Check[] = [];
  const keep: Check[] = [];
  const retire: Check[] = [];
  const matched = new Set<string>();

  for (const [key, want] of desired) {
    const found = byKey.get(key);
    if (found) {
      keep.push(found);
      matched.add(key);
    } else {
      create.push(want);
    }
  }

  for (const c of existing) {
    const key = c.itemId ? keyOf(c.itemId, c.deadline) : null;
    if (key !== null && matched.has(key)) continue;
    if (c.done === true) keep.push(c);
    else retire.push(c);
  }

  return { create, keep, retire };
}
