// Photo time and location matching (UI-SPEC.md, "Photos on items, and
// the end of trip album"): "A photo taken at a place belongs to that
// place's item without the traveler filing anything: time and location
// on the photo suggest the match, the traveler confirms or moves it."
//
// This module only suggests. It never attaches, moves, or reassigns a
// photo: the ranked list is an offer, and resolveConfirmedItemId turns
// it into an attach target only from the traveler's own confirmation
// (confirm the best suggestion, or move to an item they picked). With
// no confirmation it returns null, so a caller cannot apply a
// suggestion silently by accident.
//
// Signals, either of which may be absent:
//   - Time: the photo's capture time (the date picks the day, the
//     written wall clock time is the local time at the place) inside
//     an item's window on that day. A time shortly outside a window
//     (within TIME_NEAR_MIN minutes) is a weaker time signal.
//   - Location: the item's place resolved to catalog coordinates
//     (src/data/places.ts, the same title resolution the highlights
//     and short name lookups use) within LOCATION_NEAR_KM of the
//     photo's coordinates, ranked by distance.
// A photo with neither signal yields an honest empty list.
//
// Capture date gate: when the capture clock is known, only items on
// the capture date are considered at all, for either signal. A dated
// photo at a place whose item sits on a different day gets no
// suggestion for that item. Location only matching across days is
// the fallback for a photo with no capture date.
//
// Tier order (rankPhotoMatchSuggestions sorts by tier first, then
// distance, then minutes outside the window, then item order):
//   Tier 0: time inside the window AND location near.
//   Tier 1: time inside the window (no near location).
//   Tier 2: time near the window (within TIME_NEAR_MIN) AND
//     location near.
//   Tier 3: location near only (no inside or near time signal).
//   Tier 4: time near the window only (no near location).

import type { Day, Item } from './types';
import { PLACE_CANDIDATES, type PlaceCandidate } from '../data/places';
import { catalogPlaceForItem as catalogPlaceForItemShared } from './location-line';

export interface PhotoSignals {
  takenAtISO?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export type PhotoMatchReason = 'time' | 'location';

export interface PhotoMatchSuggestion {
  item: Item;
  /** The item's day, as passed in. */
  day: Day;
  reasons: PhotoMatchReason[];
  /** The capture time falls inside the item's window on its day. */
  timeInside: boolean;
  /** Minutes from the capture time to the item's window: 0 when
   * inside, null when there is no usable time signal for this item
   * (no capture time, the item is untimed, or the capture date is a
   * different day). */
  minutesOutsideWindow: number | null;
  /** Distance from the photo's coordinates to the item's catalog
   * place, or null when either side has no coordinates. */
  distanceKm: number | null;
  /** The catalog place the item resolved to, or null. */
  placeName: string | null;
}

/** A timed item this many minutes outside its window still counts as
 * a (weak) time match. Matches the photo service's suggestion window. */
export const TIME_NEAR_MIN = 90;

/** A catalog place this close to the photo counts as a location
 * match. Generous on purpose: ranking is by distance, so a nearer
 * place always outranks a farther one inside the radius. */
export const LOCATION_NEAR_KM = 2;

const EARTH_RADIUS_KM = 6371;

export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The catalog place an item names, or null when it names none (or the
 * place carries no coordinates). This is the one canonical
 * implementation in core/location-line.ts, run under the photo
 * match discipline: word boundary matching (a needle inside a
 * longer word never counts), needles of at least three folded
 * characters, and only candidates that carry coordinates, since a
 * photo match is a distance claim and a place with no coordinates
 * cannot back one. The longest matching needle wins, so "Wat Pho"
 * does not steal an item the catalog lists under a longer Wat Pho
 * name.
 */
export function catalogPlaceForItem(
  item: Item,
  candidates: readonly PlaceCandidate[] = PLACE_CANDIDATES,
): PlaceCandidate | null {
  return catalogPlaceForItemShared(item, candidates, {
    wordBoundaries: true,
    requireCoords: true,
    minNeedleLength: 3,
  });
}

// Wall clock minutes after midnight as written in the ISO string, and
// the written date. No timezone conversion: the written time is the
// local time where the photo was taken.
function captureClock(iso: string): { date: string; minutes: number } | null {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(iso.trim());
  if (!m) return null;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return Number.isFinite(minutes) ? { date: m[1], minutes } : null;
}

function windowOf(item: Item): { start: number; end: number } | null {
  if (item.startMin === null) return null;
  const end =
    item.endMin ?? (item.durationMin !== null ? item.startMin + item.durationMin : item.startMin);
  return { start: item.startMin, end: Math.max(end, item.startMin) };
}

function tierOf(s: {
  timeInside: boolean;
  timeNear: boolean;
  locationNear: boolean;
}): number {
  if (s.timeInside && s.locationNear) return 0;
  if (s.timeInside) return 1;
  if (s.timeNear && s.locationNear) return 2;
  if (s.locationNear) return 3;
  return 4; // timeNear only
}

/**
 * The ranked suggestions for one photo across the trip's days and
 * items. Items whose window contains the capture time rank first;
 * location matches rank by distance inside their tier. Dropped items
 * and items on days that were not passed in are never suggested. A
 * photo with no usable time and no coordinates gets an empty list.
 */
export function rankPhotoMatchSuggestions(
  photo: PhotoSignals,
  days: readonly Day[],
  items: readonly Item[],
  candidates: readonly PlaceCandidate[] = PLACE_CANDIDATES,
): PhotoMatchSuggestion[] {
  const clock =
    typeof photo.takenAtISO === 'string' && photo.takenAtISO !== ''
      ? captureClock(photo.takenAtISO)
      : null;
  const coords =
    typeof photo.lat === 'number' &&
    Number.isFinite(photo.lat) &&
    typeof photo.lng === 'number' &&
    Number.isFinite(photo.lng)
      ? { lat: photo.lat, lng: photo.lng }
      : null;
  if (clock === null && coords === null) return [];

  const dayById = new Map(days.map((d) => [d.id, d]));
  const ranked: Array<{ suggestion: PhotoMatchSuggestion; tier: number }> = [];

  for (const item of items) {
    if (item.status === 'dropped') continue;
    const day = dayById.get(item.dayId);
    if (!day) continue;
    // Known capture date gate: a dated photo never suggests an item
    // on a different day, however close the place is. Cross day
    // location matching is only the no capture date fallback.
    if (clock !== null && day.date !== clock.date) continue;

    // Time signal: only on the capture date, only for timed items.
    let timeInside = false;
    let minutesOutsideWindow: number | null = null;
    if (clock !== null && day.date === clock.date) {
      const window = windowOf(item);
      if (window !== null) {
        if (clock.minutes >= window.start && clock.minutes <= window.end) {
          timeInside = true;
          minutesOutsideWindow = 0;
        } else {
          minutesOutsideWindow =
            clock.minutes < window.start
              ? window.start - clock.minutes
              : clock.minutes - window.end;
        }
      }
    }
    const timeNear =
      !timeInside && minutesOutsideWindow !== null && minutesOutsideWindow <= TIME_NEAR_MIN;

    // Location signal: the item's catalog place against the photo.
    const place = coords !== null ? catalogPlaceForItem(item, candidates) : null;
    const dist =
      coords !== null && place !== null && place.lat !== null && place.lng !== null
        ? distanceKm(coords, { lat: place.lat, lng: place.lng })
        : null;
    const locationNear = dist !== null && dist <= LOCATION_NEAR_KM;

    if (!timeInside && !timeNear && !locationNear) continue;

    const reasons: PhotoMatchReason[] = [];
    if (timeInside || timeNear) reasons.push('time');
    if (locationNear) reasons.push('location');
    ranked.push({
      tier: tierOf({ timeInside, timeNear, locationNear }),
      suggestion: {
        item,
        day,
        reasons,
        timeInside,
        minutesOutsideWindow,
        distanceKm: dist,
        placeName: place?.name ?? null,
      },
    });
  }

  ranked.sort((a, b) => {
    const sa = a.suggestion;
    const sb = b.suggestion;
    return (
      a.tier - b.tier ||
      (sa.distanceKm ?? Number.POSITIVE_INFINITY) -
        (sb.distanceKm ?? Number.POSITIVE_INFINITY) ||
      (sa.minutesOutsideWindow ?? Number.POSITIVE_INFINITY) -
        (sb.minutesOutsideWindow ?? Number.POSITIVE_INFINITY) ||
      sa.item.sortOrder - sb.item.sortOrder ||
      sa.item.title.localeCompare(sb.item.title) ||
      sa.item.id.localeCompare(sb.item.id)
    );
  });
  return ranked.map((r) => r.suggestion);
}

/** The single best suggestion, or null when there is none. Still only
 * a suggestion: attaching needs the traveler's confirmation (see
 * resolveConfirmedItemId). */
export function bestPhotoMatchSuggestion(
  photo: PhotoSignals,
  days: readonly Day[],
  items: readonly Item[],
  candidates: readonly PlaceCandidate[] = PLACE_CANDIDATES,
): PhotoMatchSuggestion | null {
  return rankPhotoMatchSuggestions(photo, days, items, candidates)[0] ?? null;
}

/** How the traveler answered a suggestion offer: confirm the best
 * suggestion as offered, or move the photo to an item they picked. */
export type PhotoMatchConfirmation =
  | { action: 'confirm' }
  | { action: 'move'; itemId: string };

/**
 * The item a photo may be attached to, given the traveler's answer.
 * No answer (null or undefined) yields null, however strong the best
 * suggestion is: a suggestion is never applied silently. Confirming
 * with no suggestions also yields null. A move names its item
 * outright; the caller still validates that the item exists.
 */
export function resolveConfirmedItemId(
  suggestions: readonly PhotoMatchSuggestion[],
  confirmation: PhotoMatchConfirmation | null | undefined,
): string | null {
  if (!confirmation) return null;
  if (confirmation.action === 'confirm') return suggestions[0]?.item.id ?? null;
  const itemId = confirmation.itemId.trim();
  return itemId === '' ? null : itemId;
}
