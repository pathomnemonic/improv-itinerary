// Discover: the per destination catalog surface and the on device
// recommendations that rank it for a day.
//
// Everything here is computed from data already on the device: the
// builder catalog (src/data/places.ts), the day's own items, and the
// traveler's own picks elsewhere in this trip. No model calls, no
// network, no tracking, and nothing leaves the device: the ranking
// signals are distance from the day's existing stops, fit into the
// day's real gaps, the day's kind balance, and the traveler's past
// picks in this trip. Every recommendation carries a plain reason
// line naming the signal that earned it; a candidate with no signal
// is never recommended at all (see recommendForDay, which drops any
// entry whose reason would be empty, and the tests that pin that).

import { formatDistance } from './prefs';
import {
  candidatesForCity,
  candidateForTitle,
  foldForMatch,
  type PlaceCandidate,
} from '../data/places';
import { lodgingAreaForCity, type LodgingArea } from '../data/lodging-areas';
import { gapsForDay } from './derive';
import { distanceKm, type GeoPoint } from './location-line';
import { newId, type Day, type Item } from './types';

// ---------- Kinds ----------

// The four groups the Discover surface offers. A catalog candidate
// lands in exactly one group, by the first rule that matches:
// food tag reads as eat; a social tag or an activity shaped name
// (a ride, a class, a night, a market stroll) reads as do; anything
// else is a sight to see. Stay areas are not candidates at all: they
// come from the lodging area guidance (src/data/lodging-areas.ts),
// which is advice about where to sleep, never inventory.
export type DiscoverKind = 'eat' | 'see' | 'do' | 'stay';

export const DISCOVER_KINDS: readonly DiscoverKind[] = ['eat', 'see', 'do', 'stay'];

export const DISCOVER_KIND_LABELS: Record<DiscoverKind, string> = {
  eat: 'Eat',
  see: 'See',
  do: 'Do',
  stay: 'Where to stay',
};

const DO_NAME_HINTS = [
  ' ride',
  'class',
  'tour',
  'night',
  'cruise',
  'boats',
  'walk',
  'stroll',
  'show',
  'lesson',
  'workshop',
];

export function kindOfCandidate(candidate: PlaceCandidate): Exclude<DiscoverKind, 'stay'> {
  if (candidate.tags.includes('food')) return 'eat';
  if (candidate.tags.includes('social')) return 'do';
  if (hasDoWord(candidate.name)) return 'do';
  return 'see';
}

/** Whole word matching: "Nightingale" is not a night. A hint matches a
 *  word exactly, or with a plural s or es. */
function hasDoWord(name: string): boolean {
  const words = foldForMatch(name).split(/[^a-z0-9]+/).filter(Boolean);
  return DO_NAME_HINTS.some((raw) => {
    const hint = raw.trim();
    return words.some((w) => w === hint || w === hint + 's' || w === hint + 'es');
  });
}

const EAT_WORDS = ['breakfast', 'brunch', 'lunch', 'dinner', 'supper', 'cafe', 'coffee', 'restaurant', 'tapas', 'bistro'];

/** The kind a day item reads as when it is not a catalog place: only
 *  eat and do are ever inferred, so an unknown stop never counts as a sight. */
function kindOfFreeText(title: string): 'eat' | 'do' | null {
  const words = foldForMatch(title).split(/[^a-z0-9]+/).filter(Boolean);
  if (words.some((w) => EAT_WORDS.includes(w))) return 'eat';
  if (hasDoWord(title)) return 'do';
  return null;
}

export interface DiscoverGroup {
  kind: DiscoverKind;
  places: PlaceCandidate[];
  /** The lodging area guidance for the city; present only on the
   *  stay group and only where guidance exists. */
  stayArea: LodgingArea | null;
}

export function discoverForCity(
  city: string,
  kind?: DiscoverKind | null,
): DiscoverGroup[] {
  const pool = candidatesForCity(city);
  const groups: DiscoverGroup[] = DISCOVER_KINDS.map((k) => ({
    kind: k,
    places:
      k === 'stay'
        ? []
        : pool.filter((c) => kindOfCandidate(c) === k),
    stayArea: k === 'stay' ? lodgingAreaForCity(city) : null,
  })).filter(
    (g) => g.kind === 'stay' ? g.stayArea !== null : g.places.length > 0,
  );
  return kind ? groups.filter((g) => g.kind === kind) : groups;
}

/** The catalog cities this trip can discover: the trip's stated
 *  destinations that the catalog covers, in destination order. */
export function discoverCitiesForTrip(destinations: readonly string[]): string[] {
  const seen = new Set<string>();
  const cities: string[] = [];
  for (const destination of destinations) {
    const city = destination.trim();
    if (!city || seen.has(foldForMatch(city))) continue;
    if (candidatesForCity(city).length === 0) continue;
    seen.add(foldForMatch(city));
    cities.push(city);
  }
  return cities;
}

// ---------- Adding a pick ----------

/** A catalog pick becomes an ordinary anchor item on the chosen
 *  day: the gloss as its note and its own gloss field, the catalog
 *  duration, no fabricated clock time (the day's layout seats
 *  untimed anchors the way the builder's own sights land). Mirrors
 *  benchItemForCandidate (core/startup.ts) field for field but for
 *  kind, so a Discover add is indistinguishable from a builder
 *  pick once it lands. */
export function dayItemForCandidate(
  candidate: PlaceCandidate,
  ctx: { tripId: string; dayId: string; createdBy: string; sortOrder: number; atISO?: string },
): Item {
  return {
    id: newId('item'),
    tripId: ctx.tripId,
    dayId: ctx.dayId,
    kind: 'anchor',
    title: candidate.name,
    notes: candidate.gloss,
    gloss: candidate.gloss,
    startMin: null,
    endMin: null,
    durationMin: candidate.estimatedDurationMin,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: ctx.sortOrder,
    costAmount: null,
    costCurrency: null,
    createdBy: ctx.createdBy,
    visibility: 'private',
    createdAtISO: ctx.atISO ?? new Date().toISOString(),
  };
}

// ---------- Recommendations ----------

export interface Recommendation {
  candidate: PlaceCandidate;
  score: number;
  /** The plain reason line naming the signals that earned this
   *  recommendation. Always non empty: recommendForDay never
   *  returns an entry without one. */
  reason: string;
}

function coordOf(candidate: PlaceCandidate): GeoPoint | null {
  return candidate.lat !== null && candidate.lng !== null
    ? { lat: candidate.lat, lng: candidate.lng }
    : null;
}

function formatKm(km: number): string {
  return formatDistance(Math.max(1, km * 1000));
}

function formatGap(minutes: number): string {
  if (minutes < 60) return minutes + ' min';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? hours + ' h' : hours + ' h ' + rest + ' min';
}

/** The catalog candidates the traveler has already picked anywhere
 *  in this trip: trip items (any day, planned or done) whose titles
 *  match a catalog place. Dropped items do not count as picks. */
export function pickedCandidatesInTrip(
  tripItems: readonly Item[],
  city?: string | null,
): PlaceCandidate[] {
  const found = new Map<string, PlaceCandidate>();
  for (const item of tripItems) {
    if (item.status === 'dropped') continue;
    const candidate = candidateForTitle(item.title, city ?? null);
    if (candidate) found.set(candidate.id, candidate);
  }
  return [...found.values()];
}

/**
 * Rank a city's catalog for one day, from on device signals only.
 *
 * Signals, strongest first:
 *  - Gap fit: the candidate's duration fits a real gap in the day
 *    (gapsForDay, protected spans already excluded).
 *  - Distance: the candidate sits near a stop already on the day
 *    (the day's items matched back to catalog coordinates).
 *  - Kind balance: the day has no food stop yet and this is one,
 *    or no sight yet and this is one.
 *  - Past picks: the traveler already picked places sharing this
 *    candidate's tags elsewhere in this trip.
 *
 * Candidates already on the day, or already picked anywhere in the
 * trip, are never recommended. Every returned entry carries the
 * reason built from its strongest signals; an entry whose reason
 * comes out empty is dropped, so a recommendation without a reason
 * cannot exist.
 */
/** How many places a day's recommendations show unless told otherwise. */
export const DEFAULT_RECOMMENDATION_LIMIT = 6;

function sanitizeLimit(limit: number | undefined, fallback: number): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return fallback;
  return Math.max(Math.floor(limit), 0);
}

export function recommendForDay(input: {
  day: Day;
  /** The day's own items. */
  dayItems: readonly Item[];
  /** Every item in the trip (for the past picks signal). */
  tripItems: readonly Item[];
  city: string;
  limit?: number;
}): Recommendation[] {
  const pool = candidatesForCity(input.city);
  if (pool.length === 0) return [];
  const dayItems = input.dayItems.filter((i) => i.status !== 'dropped');

  const onDayCandidates = pickedCandidatesInTrip(dayItems, input.city);
  const onDay = new Set(onDayCandidates.map((c) => c.id));
  const picked = pickedCandidatesInTrip(input.tripItems, input.city);
  const pickedIds = new Set(picked.map((c) => c.id));
  // The past picks signal is what the traveler chose elsewhere: this
  // day's own picks are not a past pick.
  const pickedElsewhere = pickedCandidatesInTrip(
    input.tripItems.filter((i) => i.dayId !== input.day.id),
    input.city,
  );

  // The day's stops with coordinates, matched back to the catalog.
  const dayStops: { candidate: PlaceCandidate; coord: GeoPoint }[] = [];
  for (const item of dayItems) {
    const candidate = candidateForTitle(item.title, input.city);
    if (!candidate) continue;
    const coord = coordOf(candidate);
    if (coord) dayStops.push({ candidate, coord });
  }

  const gaps = gapsForDay(input.day, dayItems as Item[]);
  const dayKinds = new Set<string>(onDayCandidates.map((c) => kindOfCandidate(c)));
  // Food and activities on the day that are not catalog places still count.
  for (const item of dayItems) {
    if (candidateForTitle(item.title, input.city)) continue;
    const k = kindOfFreeText(item.title);
    if (k) dayKinds.add(k);
  }
  const pickedTags = new Map<string, number>();
  for (const candidate of pickedElsewhere) {
    for (const tag of candidate.tags) {
      pickedTags.set(tag, (pickedTags.get(tag) ?? 0) + 1);
    }
  }

  const scored: Recommendation[] = [];
  for (const candidate of pool) {
    if (onDay.has(candidate.id) || pickedIds.has(candidate.id)) continue;
    let score = 0;
    const reasons: string[] = [];

    // Gap fit: the longest real gap this candidate fits into.
    const fitting = gaps
      .filter((g) => g.minutes >= candidate.estimatedDurationMin)
      .sort((a, b) => b.minutes - a.minutes)[0];
    if (fitting) {
      // Whole points decide the tier; a fraction (never a full point) lets
      // a snugger fit outrank a looser one before popularity is asked.
      score += 3 + 0.4 * Math.min(1, candidate.estimatedDurationMin / Math.max(1, fitting.minutes));
      reasons.push(
        'Fits the ' + formatGap(fitting.minutes) + ' gap in this day',
      );
    }

    // Distance to the nearest stop already on the day.
    const coord = coordOf(candidate);
    if (coord && dayStops.length > 0) {
      let nearest: { candidate: PlaceCandidate; km: number } | null = null;
      for (const stop of dayStops) {
        const km = distanceKm(coord, stop.coord);
        if (km === null) continue;
        if (!nearest || km < nearest.km) nearest = { candidate: stop.candidate, km };
      }
      if (nearest && nearest.km <= 2) {
        score += (nearest.km <= 0.75 ? 3 : 2) + 0.5 * (1 - Math.min(nearest.km, 2) / 2);
        reasons.push(
          'About ' + formatKm(nearest.km) + ' from ' + nearest.candidate.name + ', already on this day',
        );
      }
    }

    // Kind balance: a kind the day has none of yet.
    const kind = kindOfCandidate(candidate);
    if (!dayKinds.has(kind)) {
      score += 1;
      reasons.push(
        kind === 'eat'
          ? 'Nothing to eat on this day yet'
          : kind === 'do'
            ? 'Nothing to do on this day yet, beyond sights'
            : 'No sight like this on this day yet',
      );
    }

    // Past picks: tags the traveler keeps choosing on this trip.
    let sharedTag: string | null = null;
    let sharedCount = 0;
    for (const tag of candidate.tags) {
      const count = pickedTags.get(tag) ?? 0;
      if (count > sharedCount) {
        sharedCount = count;
        sharedTag = tag;
      }
    }
    if (sharedTag && sharedCount > 0) {
      score += 1;
      reasons.push(
        'You picked ' +
          (sharedCount === 1 ? 'another' : sharedCount + ' other') +
          ' ' +
          sharedTag +
          ' ' +
          (sharedCount === 1 ? 'stop' : 'stops') +
          ' on this trip',
      );
    }

    const reason = reasons.join('. ') + (reasons.length > 0 ? '.' : '');
    if (reason === '') continue; // no signal, no recommendation
    scored.push({ candidate, score, reason });
  }

  return scored
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.candidate.popularity - a.candidate.popularity ||
        a.candidate.name.localeCompare(b.candidate.name),
    )
    .slice(0, sanitizeLimit(input.limit, DEFAULT_RECOMMENDATION_LIMIT));
}

// ---------- Similar places ----------

/** Places like this one, from the same city's catalog: shared tags
 *  first, then the catalog popularity signal. The place itself is
 *  never in its own row. */
export function similarPlaces(
  candidate: PlaceCandidate,
  limit = 4,
): PlaceCandidate[] {
  limit = sanitizeLimit(limit, 4);
  const kind = kindOfCandidate(candidate);
  return candidatesForCity(candidate.city)
    .filter((c) => c.id !== candidate.id)
    .map((c) => ({
      candidate: c,
      shared: c.tags.filter((t) => candidate.tags.includes(t)).length,
      sameKind: kindOfCandidate(c) === kind,
    }))
    // Shared tags make two places alike; failing that, the same kind
    // does, so a place with no tags still has a row and appears in others.
    .filter((entry) => entry.shared > 0 || entry.sameKind)
    .sort(
      (a, b) =>
        b.shared - a.shared ||
        Number(b.sameKind) - Number(a.sameKind) ||
        b.candidate.popularity - a.candidate.popularity ||
        a.candidate.name.localeCompare(b.candidate.name),
    )
    .slice(0, limit)
    .map((entry) => entry.candidate);
}
