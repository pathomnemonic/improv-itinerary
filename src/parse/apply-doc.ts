// Applies a parsed itinerary document (parse/doc-import.ts) as a new
// trip. The document already decided everything the manual create
// form asks for, so this writes the trip, every day in its range,
// the plain day entries, and the bookings in one pass, with no
// further questions. Bookings go through applyParsedBookings, the
// same path a pasted confirmation takes, so they arrive with the
// same items, checks, and duplicate protection as any other booking.
//
// Text nothing in the document claimed is not dropped: the parsed
// days' prose is already on their day notes (the parser carries it),
// and the preamble lines the parser could not place ride on the
// first day's note, listed on the review screen before this runs.

import type { Repo } from '../services/repo';
import type { Day, Item, Trip } from '../core/types';
import { newId } from '../core/types';
import { addDays, daysBetween } from '../core/time';
import { applyParsedBookings, dayForDate, type ApplyResult } from './apply';
import type { ParsedItineraryDocument } from './doc-import';

export interface DocumentImportResult {
  trip: Trip;
  // Plain day entries written (bookings are counted in bookings).
  itemCount: number;
  bookings: ApplyResult;
}

// Days are created for the whole range up front, as the manual
// create does, so every date the document names has its day before
// any entry lands. The cap matches the manual form's spirit while
// leaving room for a long trip; a booking past it still gets its day
// from dayForDate inside applyParsedBookings.
const MAX_PREBUILT_DAYS = 366;

export async function applyDocumentImport(
  repo: Repo,
  parsed: ParsedItineraryDocument,
  createdBy: string,
): Promise<DocumentImportResult> {
  if (!parsed.startDate || !parsed.endDate) {
    throw new Error('The document states no trip dates, so there is nothing to import.');
  }
  const now = new Date().toISOString();
  const trip: Trip = {
    id: newId('trip'),
    title: parsed.title,
    startDate: parsed.startDate,
    endDate: parsed.endDate,
    destinations: parsed.destinations,
    createdBy,
    createdAtISO: now,
  };
  await repo.saveTrip(trip);

  const span = Math.min(daysBetween(parsed.startDate, parsed.endDate), MAX_PREBUILT_DAYS);
  for (let i = 0; i <= span; i++) {
    await repo.saveDay({
      id: newId('day'),
      tripId: trip.id,
      date: addDays(parsed.startDate, i),
      title: '',
      note: '',
    });
  }

  // The parsed days' own shape: the heading's place becomes the
  // day's title (the field the day views label the day with), and
  // the prose the parser carried becomes the day's note. The
  // unparsed preamble rides on the first day, so it survives the
  // import in the traveler's own words.
  let itemCount = 0;
  let preamblePlaced = false;
  for (const parsedDay of parsed.days) {
    const date = parsedDay.date;
    const day: Day = await dayForDate(repo, trip, date);
    const noteParts: string[] = [];
    if (!preamblePlaced && parsed.unparsed.length > 0) {
      noteParts.push(...parsed.unparsed);
      preamblePlaced = true;
    }
    noteParts.push(...parsedDay.notes);
    const next: Day = {
      ...day,
      title: day.title || parsedDay.city,
      note: [day.note, ...noteParts].filter(Boolean).join('\n'),
    };
    if (next.title !== day.title || next.note !== day.note) await repo.saveDay(next);

    let order = 0;
    for (const entry of parsedDay.items) {
      order += 10;
      const item: Item = {
        id: newId('item'),
        tripId: trip.id,
        dayId: next.id,
        kind: 'anchor',
        title: entry.title,
        notes: '',
        startMin: entry.startMin,
        endMin: entry.endMin,
        durationMin: null,
        leaveByBufferMin: null,
        conditions: null,
        booking: null,
        branchId: null,
        branchOptionId: null,
        status: 'planned',
        sortOrder: order,
        costAmount: null,
        costCurrency: null,
        createdBy,
        visibility: 'private',
        createdAtISO: now,
      };
      await repo.saveItem(item);
      await repo.logEvent(trip.id, item.id, 'created', 'Imported from a document');
      itemCount += 1;
    }
  }

  const bookings = await applyParsedBookings(repo, trip, parsed.bookings, createdBy);
  return { trip, itemCount, bookings };
}
