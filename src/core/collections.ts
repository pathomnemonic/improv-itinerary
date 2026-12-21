// Curated collections per city: named groups of catalog places selected
// by the catalog's own fields. A collection whose rule matches nothing
// in a city simply does not exist for that city and is never rendered.
//
// Every rule selects on exactly these PlaceCandidate fields:
//   tags        — PlaceTag[]  ('food', 'social', 'history', 'nature', 'rest')
//   indoor      — boolean
//   idealTimeOfDay — IdealTimeOfDay ('morning', 'afternoon', 'evening', 'any')
//
// No new data, no new model fields.

import { candidatesForCity, type PlaceCandidate } from '../data/places';

export interface CollectionDef {
  /** The plain name shown to the traveler. */
  name: string;
  /** The rule: returns true when the candidate belongs. */
  match: (c: PlaceCandidate) => boolean;
  /** The catalog fields this rule selects on (for the hand-back record). */
  fields: string[];
}

/**
 * The collection definitions. Each is a named rule over catalog fields.
 *
 * Fields selected on, per collection:
 *   "Markets and food halls"  — tags (includes 'food') AND name (contains 'market')
 *   "Rainy day picks"         — indoor (=== true)
 *   "Morning starts"          — idealTimeOfDay (=== 'morning')
 *   "Free to enter"           — tags (does NOT include 'food') AND indoor === false
 *                                AND tags includes 'nature' or 'rest'
 *                                (parks, gardens, beaches, viewpoints: outdoor, free, restful/natural)
 *   "Evening plans"           — idealTimeOfDay (=== 'evening')
 *   "History and heritage"    — tags (includes 'history')
 */
export const COLLECTION_DEFS: readonly CollectionDef[] = [
  {
    name: 'Markets and food halls',
    match: (c) =>
      c.tags.includes('food') &&
      /market|bazaar|mercado|boqueria|nishiki|chatuchak|souk/i.test(c.name),
    fields: ['tags (food)', 'name (market-like word)'],
  },
  {
    name: 'Rainy day picks',
    match: (c) => c.indoor === true,
    fields: ['indoor'],
  },
  {
    name: 'Morning starts',
    match: (c) => c.idealTimeOfDay === 'morning',
    fields: ['idealTimeOfDay'],
  },
  {
    name: 'Free to enter',
    match: (c) =>
      !c.tags.includes('food') &&
      c.indoor === false &&
      (c.tags.includes('nature') || c.tags.includes('rest')),
    fields: ['tags (nature or rest, not food)', 'indoor'],
  },
  {
    name: 'Evening plans',
    match: (c) => c.idealTimeOfDay === 'evening',
    fields: ['idealTimeOfDay'],
  },
  {
    name: 'History and heritage',
    match: (c) => c.tags.includes('history'),
    fields: ['tags (history)'],
  },
];

export interface CityCollection {
  name: string;
  places: PlaceCandidate[];
}

/**
 * The non-empty collections for a city. A collection whose rule matches
 * nothing in this city is not returned.
 */
export function collectionsForCity(city: string): CityCollection[] {
  const pool = candidatesForCity(city);
  if (pool.length === 0) return [];
  const out: CityCollection[] = [];
  for (const def of COLLECTION_DEFS) {
    const places = pool.filter(def.match);
    if (places.length > 0) {
      out.push({ name: def.name, places });
    }
  }
  return out;
}
