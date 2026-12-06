// Trip level Highlights: the Ideas surface scoped by place rather than
// by day. UI-SPEC.md ("Homes for the handbook content") in full:
// "Highlights: Ideas gains a trip level list scoped by place rather
// than by day (the ranked best things on the route, and what did not
// fit). Any highlight can be promoted into a swap slot when the
// traveler reaches its city."
//
// Entries come only from the trip's own data, never from a catalog
// recommendation feed:
//   - bench items that were never placed (kind 'bench', still planned).
//     Builder overflow lands exactly here: the assembly engine puts
//     what does not fit on the bench (see core/builder.ts), so an
//     unpicked or overflowing sight is a bench item on a day of its
//     city and shows up as a highlight for that place.
//   - dropped items (any kind the traveler dropped along the way).
// Placed, done, and timed items are the plan itself, not highlights.
//
// A highlight's place is derived, never invented: the place of the
// item's day (cityForDay, the same derivation the just in time cards
// use), refined to a trip destination the day's place names, then the
// builder catalog city of a candidate the item is titled after, then
// the item's own booking cities. An item whose data carries no place
// groups under the trip's destinations, labeled as such, rather than
// being assigned a place it never named.

import type { Day, Item, ItemEvent, Trip } from './types';
import { newId } from './types';
import { cityForDay } from './jit';
import { catalogPlaceForItem } from './location-line';
import { PLACE_CANDIDATES, type PlaceCandidate } from '../data/places';

export type HighlightSource = 'bench' | 'dropped';

export interface HighlightEntry {
  item: Item;
  source: HighlightSource;
  /** The place this entry is scoped to, or null when the trip's data
   * carries no place for it. Null entries group under the trip's
   * destinations (see HighlightGroup.label). */
  place: string | null;
  dayId: string;
  /** ISO date of the item's day, or '' when the day is not in the trip. */
  date: string;
  /** Builder catalog popularity (1 to 5) when the item is a catalog
   * candidate, else 0. Drives the ranking inside a place. */
  popularity: number;
}

export interface HighlightGroup {
  place: string | null;
  /** Heading for the group: the place, or the trip's destinations for
   * the placeless group. */
  label: string;
  entries: HighlightEntry[];
}

function placeKey(place: string): string {
  return place.trim().toLowerCase().replace(/\s+/g, ' ');
}

// The place a day belongs to, as a highlight scope: cityForDay's
// derivation, refined to the trip destination it names when it names
// one (a day titled "Bangkok arrival" scopes to "Bangkok").
export function placeForDay(trip: Trip, day: Day, items: readonly Item[]): string | null {
  const found = cityForDay(day, items);
  if (!found) return null;
  const city = found.city.trim();
  if (city === '') return null;
  const named = trip.destinations.find(
    (d) => d.trim() !== '' && placeKey(city).includes(placeKey(d)),
  );
  return named ?? city;
}

function candidateFor(item: Item): PlaceCandidate | null {
  // An exact title match wins outright, as it always has. Anything
  // less exact resolves through the same catalog matcher the rest
  // of the app uses (location-line's catalogPlaceForItem, the least
  // strict of the copies in the codebase): a title that is a prefix
  // of the catalog name, or differs only in accents, still finds
  // its place instead of silently scoring zero popularity.
  const title = placeKey(item.title);
  const exact = PLACE_CANDIDATES.find((c) => placeKey(c.name) === title) ?? null;
  if (exact) return exact;
  return catalogPlaceForItem(item);
}

// The place an idea names for itself ("Where: Chinatown, Bangkok" in its
// notes), resolved to the trip destination it mentions. This outranks the
// day the idea happens to sit on: ideas imported in one batch all share
// one home day, and must not all group under that day's city.
export function namedDestination(trip: Trip, item: Item): string | null {
  const m = /^Where:\s*(.+)$/im.exec(item.notes);
  if (!m) return null;
  const where = placeKey(m[1]);
  return (
    trip.destinations.find((d) => d.trim() !== '' && where.includes(placeKey(d))) ?? null
  );
}

/** The place one item scopes to, derived from its day and its own data. */
export function placeForItem(
  trip: Trip,
  day: Day | null,
  item: Item,
  items: readonly Item[],
): string | null {
  if (item.kind === 'bench') {
    const named = namedDestination(trip, item);
    if (named) return named;
  }
  if (day) {
    const fromDay = placeForDay(trip, day, items);
    if (fromDay !== null) return fromDay;
  }
  const candidate = candidateFor(item);
  if (candidate) return candidate.city;
  if (item.booking?.toCity) return item.booking.toCity.trim() || null;
  if (item.booking?.fromCity) return item.booking.fromCity.trim() || null;
  return null;
}

function isHighlight(item: Item): boolean {
  if (item.status === 'dropped') return true;
  return item.kind === 'bench' && item.status === 'planned';
}

function sourceOf(item: Item): HighlightSource {
  return item.status === 'dropped' ? 'dropped' : 'bench';
}

/**
 * The trip's highlights, grouped by place. Groups are ordered by the
 * earliest day their entries sit on (the route order), with the
 * placeless group last. Inside a group, entries rank by catalog
 * popularity, then bench before dropped, then the item's own order.
 */
export function buildHighlights(
  trip: Trip,
  days: readonly Day[],
  items: readonly Item[],
): HighlightGroup[] {
  const tripDays = days.filter((d) => d.tripId === trip.id);
  const dayById = new Map(tripDays.map((d) => [d.id, d]));
  const tripItems = items.filter((i) => i.tripId === trip.id);

  const groups = new Map<string, HighlightGroup & { firstDate: string }>();
  for (const item of tripItems) {
    if (!isHighlight(item)) continue;
    const suggested = item.suggest?.[0]?.date;
    const day =
      (suggested ? tripDays.find((d) => d.date === suggested) : undefined) ??
      dayById.get(item.dayId) ??
      null;
    const place = placeForItem(trip, day, item, tripItems);
    const key = place === null ? '' : placeKey(place);
    let group = groups.get(key);
    if (!group) {
      group = {
        place,
        label:
          place ??
          (trip.destinations.length > 0
            ? trip.destinations.join(', ')
            : 'No place recorded'),
        entries: [],
        firstDate: day?.date ?? '9999-99-99',
      };
      groups.set(key, group);
    }
    const date = day?.date ?? '';
    if (date !== '' && date < group.firstDate) group.firstDate = date;
    group.entries.push({
      item,
      source: sourceOf(item),
      place,
      dayId: item.dayId,
      date,
      popularity: candidateFor(item)?.popularity ?? 0,
    });
  }

  const ordered = [...groups.values()].sort((a, b) => {
    if ((a.place === null) !== (b.place === null)) return a.place === null ? 1 : -1;
    if (a.firstDate !== b.firstDate) return a.firstDate < b.firstDate ? -1 : 1;
    return a.label.localeCompare(b.label);
  });
  for (const group of ordered) {
    group.entries.sort(
      (a, b) =>
        b.popularity - a.popularity ||
        (a.source === b.source ? 0 : a.source === 'bench' ? -1 : 1) ||
        a.item.sortOrder - b.item.sortOrder ||
        a.item.title.localeCompare(b.item.title) ||
        a.item.id.localeCompare(b.item.id),
    );
  }
  return ordered.map(({ place, label, entries }) => ({ place, label, entries }));
}

/**
 * The day a highlight can be promoted into, or null when there is
 * nowhere honest to promote it to:
 *   - When the traveler is standing in the highlight's place (the
 *     current day scopes to the same place), the target is that day:
 *     the highlight joins its bench, which is exactly the candidate
 *     pool the day's swap decks draw from.
 *   - Otherwise, a dropped highlight can be restored onto its own day.
 *   - A bench highlight already on the target day is already a swap
 *     candidate there, so it has no promotion.
 */
export function promotionTargetDay(
  trip: Trip,
  days: readonly Day[],
  items: readonly Item[],
  entry: HighlightEntry,
  currentDayId: string | null,
): Day | null {
  const tripDays = days.filter((d) => d.tripId === trip.id);
  const dayById = new Map(tripDays.map((d) => [d.id, d]));
  const ownDay = dayById.get(entry.item.dayId) ?? null;
  const currentDay = currentDayId ? (dayById.get(currentDayId) ?? null) : null;

  if (currentDay && entry.place !== null) {
    const here = placeForDay(trip, currentDay, items);
    if (here !== null && placeKey(here) === placeKey(entry.place)) {
      if (entry.item.kind === 'booking') {
        // A booking lives on its own day; it can only be restored there.
        return ownDay && ownDay.id === currentDay.id ? currentDay : null;
      }
      const alreadyCandidate =
        entry.item.kind === 'bench' &&
        entry.item.status === 'planned' &&
        entry.item.dayId === currentDay.id &&
        !entry.item.branchId;
      return alreadyCandidate ? null : currentDay;
    }
  }
  if (entry.item.status === 'dropped' && ownDay) return ownDay;
  return null;
}

export interface HighlightPromotion {
  item: Item;
  event: ItemEvent;
}

export interface PromoteOptions {
  atISO?: string;
  makeId?: (prefix: string) => string;
}

/**
 * Promote a highlight into a day's swap candidates, through the same
 * shape every other bench placement uses: the item becomes (or returns
 * to) a planned bench item on the target day, branch free, so the
 * day's swap decks pick it up as a candidate unchanged. A dropped
 * anchor keeps its length as the bench duration, the demote rule from
 * core/branches.ts. A dropped booking is the one exception: it is
 * restored as the booking it is, on its own day only, never stripped
 * to a bench idea. Returns null when there is nothing to do (the item
 * is already a candidate on that day, or a booking was aimed at a day
 * that is not its own).
 */
export function promoteHighlight(
  items: readonly Item[],
  itemId: string,
  targetDay: Day,
  options: PromoteOptions = {},
): HighlightPromotion | null {
  const item = items.find((i) => i.id === itemId);
  if (!item || item.tripId !== targetDay.tripId) return null;
  const atISO = options.atISO ?? new Date().toISOString();
  const makeId = options.makeId ?? newId;
  const event = (patched: Item): ItemEvent => ({
    id: makeId('evt'),
    tripId: item.tripId,
    itemId: item.id,
    type: 'promoted',
    atISO,
    detail:
      'Promoted from Highlights into the swap ideas for ' + targetDay.date + '.',
  });

  if (item.kind === 'booking') {
    if (item.status !== 'dropped' || item.dayId !== targetDay.id) return null;
    const patched: Item = { ...item, status: 'planned' };
    return { item: patched, event: event(patched) };
  }

  const alreadyCandidate =
    item.kind === 'bench' &&
    item.status === 'planned' &&
    item.dayId === targetDay.id &&
    !item.branchId &&
    !item.branchOptionId;
  if (alreadyCandidate) return null;

  const derivedDuration =
    item.startMin !== null && item.endMin !== null && item.endMin > item.startMin
      ? item.endMin - item.startMin
      : null;
  const nextSort =
    items
      .filter((i) => i.dayId === targetDay.id && i.id !== item.id)
      .reduce((max, i) => Math.max(max, i.sortOrder), 0) + 10;
  const patched: Item = {
    ...item,
    kind: 'bench',
    status: 'planned',
    dayId: targetDay.id,
    startMin: null,
    endMin: null,
    durationMin: item.durationMin ?? derivedDuration,
    conditions: item.conditions ?? {},
    branchId: null,
    branchOptionId: null,
    sortOrder: nextSort,
  };
  return { item: patched, event: event(patched) };
}
