// Trip book: a keepsake assembled from the plan alone. Pure. A cover, a page per day with the
// stops as they stand, the postcards and the awards. It reads only what the traveler entered; it
// includes private notes only when asked, so a book made to hand to someone else leaves them out.

import { cityForDay } from './jit';
import { awardsFor, postcardsFor, type Award, type Postcard } from './postcards';
import { minutesToLabel } from './time';
import type { Day, Item, Trip } from './types';

export interface BookStop {
  time: string;
  title: string;
  note: string;
  fate: 'went' | 'planned' | 'skipped';
}

export interface BookPage {
  date: string;
  title: string;
  city: string | null;
  stops: BookStop[];
}

export interface TripBook {
  title: string;
  startDate: string;
  endDate: string;
  cities: string[];
  dayCount: number;
  stopCount: number;
  pages: BookPage[];
  postcards: Postcard[];
  awards: Award[];
}

function timeOf(i: Item): string {
  if (i.startMin === null) return '';
  const end = i.endMin ?? (i.durationMin ? i.startMin + i.durationMin : null);
  return minutesToLabel(i.startMin) + (end !== null && end !== i.startMin ? ' to ' + minutesToLabel(end % 1440) : '');
}

export function buildTripBook(trip: Trip, days: readonly Day[], items: readonly Item[], opts: { includePrivateNotes?: boolean } = {}): TripBook {
  const sortedDays = [...days].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const pages: BookPage[] = sortedDays.map((d) => {
    const mine = items
      .filter((i) => i.dayId === d.id && (i.kind !== 'bench' || i.startMin !== null))
      .sort((a, b) => (a.startMin ?? 1e9) - (b.startMin ?? 1e9) || a.sortOrder - b.sortOrder);
    return {
      date: d.date,
      title: d.title,
      city: cityForDay(d, items.filter((i) => i.dayId === d.id))?.city ?? null,
      stops: mine.map((i) => ({
        time: timeOf(i),
        title: i.title,
        note: opts.includePrivateNotes || i.visibility === 'shared' ? i.notes.split('\n')[0].trim() : '',
        fate: i.status === 'done' ? 'went' : i.status === 'dropped' ? 'skipped' : 'planned',
      })),
    };
  });
  const postcards = postcardsFor(days, items);
  return {
    title: trip.title,
    startDate: trip.startDate,
    endDate: trip.endDate,
    cities: trip.destinations.length ? [...trip.destinations] : postcards.map((p) => p.city),
    dayCount: sortedDays.length,
    stopCount: pages.reduce((n, p) => n + p.stops.filter((s) => s.fate !== 'skipped').length, 0),
    pages,
    postcards,
    awards: awardsFor(days, items),
  };
}
