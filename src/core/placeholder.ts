// Placeholder trip detection: a trip the startup flow auto-created
// that the traveler has not yet filled. The placeholder is a one day
// trip dated today with the startup title and no user content; it
// must not inherit live trip copy (last day messaging, offline
// preparation, checks summaries, evening recap sections) that reads
// as an ending real trip when nothing has been planned.
//
// The predicate is intentionally strict: it fires only when all three
// markers hold (title, single day span, and zero user items), so a
// trip the traveler named themselves, or a placeholder that received
// even one booking, is never suppressed.

import { STARTUP_PLACEHOLDER_TITLE } from '../services/startup-flow';
import type { Item, Trip } from './types';

/** True when the trip is the auto-created startup placeholder with no
 *  user content: title is "My trip", startDate equals endDate, and the
 *  items array is empty. Every surface that shows live trip copy (last
 *  day line, offline preparation, evening recap, checks summary) checks
 *  this before rendering that copy. */
export function isPlaceholderTrip(
  trip: Pick<Trip, 'title' | 'startDate' | 'endDate'>,
  items: readonly Pick<Item, 'tripId' | 'status'>[],
): boolean {
  if (trip.title !== STARTUP_PLACEHOLDER_TITLE) return false;
  if (trip.startDate !== trip.endDate) return false;
  // A dropped item is still user content (the traveler interacted);
  // only a truly empty items array qualifies.
  if (items.length > 0) return false;
  return true;
}

/** The honest line the Today sheet shows when the trip is a placeholder
 *  instead of the live trip's last day or offline readiness messaging.
 *  Plain everyday words, no hyphens or dashes. */
export const PLACEHOLDER_LINE =
  'No plans yet. Add a booking or build your trip to see your day here.';
