// Puts the practical readiness items (core/readiness-items.ts) on the trip timeline as generated
// Checks, each on its own date, never in one undated list. Same reconcile contract as
// core/readiness-gen.ts: create what is missing, keep what stands (a done check is never
// resurrected), retire open ones whose reason is gone. Identity is the item id alone, so the date
// can move with the trip: each check carries a trip start anchor, and core/checks.ts rebases it.
//
// Its checks carry sourceRef "rl:<item id>", which keeps them apart from the entry form checks that
// generateReadiness owns: neither reconciler touches the other's checks.

import type { Check, Day, Item, Trip } from './types';
import { computeReadinessItems, type ReadinessItem, type ReadinessOptions } from './readiness-items';
import type { ReadinessPlan } from './readiness-gen';

export const LAYER_REF_PREFIX = 'rl:';

/** True for a check this layer owns. */
export function isLayerCheck(c: Pick<Check, 'sourceRef'>): boolean {
  return typeof c.sourceRef === 'string' && c.sourceRef.startsWith(LAYER_REF_PREFIX);
}

function createdAt(todayISO: string): string {
  return todayISO + 'T00:00:00.000Z';
}

function checkFor(trip: Trip, item: ReadinessItem, todayISO: string): Check {
  const notes = item.sourceUrl ? item.notes + ' Confirm at ' + item.sourceUrl : item.notes;
  return {
    id: 'gen_rl_' + item.id,
    tripId: trip.id,
    dayId: null,
    itemId: null,
    title: item.title,
    notes,
    deadline: item.dueISO,
    deadlineAnchor: { to: 'trip-start', offsetDays: -item.offsetDays },
    done: false,
    createdBy: trip.createdBy,
    createdAtISO: createdAt(todayISO),
    generated: true,
    sourceRef: LAYER_REF_PREFIX + item.id,
    ...(item.country ? { country: item.country } : {}),
  };
}

export function generateReadinessLayer(
  trip: Trip,
  days: readonly Day[],
  items: readonly Item[],
  existingChecks: readonly Check[],
  todayISO: string,
  options: ReadinessOptions = {},
): ReadinessPlan {
  const wanted = computeReadinessItems(trip, days, items, todayISO, options);
  const existing = existingChecks.filter((c) => c.tripId === trip.id && c.generated === true && isLayerCheck(c));
  const byRef = new Map(existing.map((c) => [c.sourceRef as string, c]));
  const create: Check[] = [];
  const keep: Check[] = [];
  const retire: Check[] = [];
  const matched = new Set<string>();
  for (const item of wanted) {
    const ref = LAYER_REF_PREFIX + item.id;
    const found = byRef.get(ref);
    if (found) {
      keep.push(found);
      matched.add(ref);
    } else create.push(checkFor(trip, item, todayISO));
  }
  for (const c of existing) {
    if (matched.has(c.sourceRef as string)) continue;
    if (c.done === true) keep.push(c);
    else retire.push(c);
  }
  return { create, keep, retire };
}
