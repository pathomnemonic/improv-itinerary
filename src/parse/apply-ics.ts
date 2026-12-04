// Applies accepted calendar events to a trip. Parsing an .ics file only
// ever produces offers in the review queue; nothing reaches the trip
// until the traveler accepts an event, and each accept runs through
// here. A timed event becomes an anchor on its day with its times; an
// all day event becomes a bench item on its first day (it has no clock
// times to anchor to), with its span in the notes. The parser's honesty
// notes travel into the item notes, so a floating or UTC framed time is
// never silently presented as a converted local time.

import type { Repo } from '../services/repo';
import type { IcsEvent } from './ics';
import type { Day, Item, Trip } from '../core/types';
import { newId } from '../core/types';
import { dateLabel } from '../core/time';
import { dayForDate } from './apply';

export interface ApplyIcsResult {
  items: Item[];
  // Events skipped because the same event is already in the trip (same
  // day, same title, same start), so accepting twice adds nothing.
  // A booking item with the same title and day does not count: the two
  // import paths keep separate duplicate books (see the test below).
  skippedDuplicates: IcsEvent[];
}

export function icsEventNotes(event: IcsEvent): string {
  const parts: string[] = [];
  if (event.location) parts.push('Place: ' + event.location);
  if (event.description) parts.push(event.description);
  if (event.timeKind === 'date' && event.endDateIso > event.dateIso) {
    parts.push(
      'All day, ' + dateLabel(event.dateIso) + ' to ' + dateLabel(event.endDateIso) + '.',
    );
  }
  if (event.timeNote) parts.push(event.timeNote);
  if (event.timeKind === 'zoned' && event.tzid) {
    parts.push('Times are local to ' + event.tzid + '.');
  }
  return parts.join('\n');
}

export async function applyCalendarEvents(
  repo: Repo,
  trip: Trip,
  events: IcsEvent[],
  createdBy: string,
): Promise<ApplyIcsResult> {
  const items: Item[] = [];
  const skippedDuplicates: IcsEvent[] = [];
  const now = new Date().toISOString();

  const existing: Item[] = await repo.listTripItems(trip.id);
  const knownDays: Day[] = await repo.listDays(trip.id);
  const dateByDayId = new Map(knownDays.map((d) => [d.id, d.date]));

  for (const event of events) {
    const titleKey = event.summary.trim().toLowerCase();
    // Booking items never count as a calendar duplicate: a confirmation
    // booking and a calendar event are different sources that can name
    // the same stay or outing (a stay booking carries the property name
    // and no clock start, exactly an all day event's shape), and the
    // booking path is symmetric (sameBookingIdentity requires kind
    // 'booking', so a calendar item never suppresses a booking either).
    const duplicate = existing.some(
      (it) =>
        it.kind !== 'booking' &&
        it.status !== 'dropped' &&
        dateByDayId.get(it.dayId) === event.dateIso &&
        it.title.trim().toLowerCase() === titleKey &&
        it.startMin === event.startMin,
    );
    if (duplicate) {
      skippedDuplicates.push(event);
      continue;
    }
    const day = await dayForDate(repo, trip, event.dateIso, knownDays);
    dateByDayId.set(day.id, day.date);
    const timed = event.startMin !== null;
    const item: Item = {
      id: newId('item'),
      tripId: trip.id,
      dayId: day.id,
      kind: timed ? 'anchor' : 'bench',
      title: event.summary,
      notes: icsEventNotes(event),
      startMin: event.startMin,
      endMin: event.endMin,
      // An end at or before the start (a malformed file) means the
      // duration is unknown, never negative: the event is still kept,
      // the same reading the parser gives other malformed ends.
      durationMin:
        timed && event.endMin !== null && event.endMin > event.startMin!
          ? event.endMin - event.startMin!
          : null,
      leaveByBufferMin: null,
      conditions: null,
      booking: null,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: timed ? 20 : 50,
      costAmount: null,
      costCurrency: null,
      createdBy,
      visibility: 'private',
      createdAtISO: now,
    };
    await repo.saveItem(item);
    await repo.logEvent(trip.id, item.id, 'created', 'Imported from a calendar file');
    items.push(item);
    existing.push(item);
  }
  return { items, skippedDuplicates };
}
