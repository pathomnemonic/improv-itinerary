// Plan view city note pin: the city specific safety notes from
// Essentials pin to the top of the first day in that city (UI-SPEC.md,
// "Homes for the handbook content"). Pure helper: given the trip's
// days and items it decides which day, if any, carries each city's
// pin, and renders the pin's HTML for the Plan day card.
//
// A day's city is the shared cityForDay resolution (where the traveler
// sleeps wins, then where the day's flights land, and so on). The
// first day in a city, in date order, is the only day pinned for that
// city; a city with no bundled safety notes gets no pin.

import type { Day, Item } from '../core/types';
import { cityForDay } from '../core/jit';
import { cityNotesFor } from '../data/essentials-content';

export interface CityNotePin {
  dayId: string;
  city: string;
  notes: string[];
}

/**
 * Dedup key for a city: diacritics are folded (the same fold
 * location-line uses), so a city spelled with accents on one day
 * and without them on another is one city and pins only once.
 */
export function cityKey(city: string): string {
  return city
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * The pins for a trip: a map from day id to that day's pin, with at
 * most one pin per city (its first day) and only for cities that have
 * safety notes. Days are considered in date order, whatever order
 * they arrive in.
 */
export function cityNotePins(
  days: readonly Day[],
  items: readonly Item[],
): Map<string, CityNotePin> {
  const ordered = [...days].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
  const pins = new Map<string, CityNotePin>();
  const pinnedCities = new Set<string>();
  for (const day of ordered) {
    const found = cityForDay(day, items);
    if (!found) continue;
    const key = cityKey(found.city);
    if (!key || pinnedCities.has(key)) continue;
    const notes = cityNotesFor(found.city);
    if (notes.length === 0) continue;
    pinnedCities.add(key);
    pins.set(day.id, { dayId: day.id, city: found.city, notes: [...notes] });
  }
  return pins;
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * The pin's HTML for a Plan day card: the city's safety notes at the
 * top of the card, with a route to the full Essentials section.
 */
export function cityNotePinHtml(pin: CityNotePin, tripId: string): string {
  return (
    '<details class="city-note-pin"><summary class="city-note-pin__summary"><span class="city-note-pin__title">Safety in ' +
    esc(pin.city) +
    '</span></summary><ul class="city-note-pin__notes">' +
    pin.notes.map((note) => '<li>' + esc(note) + '</li>').join('') +
    '</ul><p class="city-note-pin__more"><a href="#/trip/' +
    esc(tripId) +
    '/essentials">Full Essentials for ' +
    esc(pin.city) +
    '</a></p></details>'
  );
}
