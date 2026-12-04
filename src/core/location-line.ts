// Location line for the Next card (UI-SPEC.md, "Today screen"): a single
// location aware line under the Next card, present only when a measured
// position exists and the next item resolves to a catalog place with
// coordinates. Pure and deterministic: no position, no resolvable place,
// or a place with no coordinates means no line at all, never a fabricated
// one.
//
// The number in the line is one of exactly two honest things:
//   - travel minutes, when the caller resolved them through the travel
//     time seam (services/travel-time.ts) and passed them in. This module
//     never computes a travel time itself.
//   - the straight line distance between the measured position and the
//     place's catalog coordinates (haversine), labelled as a distance.
// An unknown travel time stays unknown: it falls back to the distance,
// which is a fact about the two points, not an estimate of a journey.

import type { Item } from './types';
import { durationWords } from './time';
import { PLACE_CANDIDATES, type PlaceCandidate } from '../data/places';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export function isValidPoint(p: GeoPoint | null | undefined): p is GeoPoint {
  return (
    !!p &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lng) <= 180
  );
}

const EARTH_RADIUS_KM = 6371;

/** Straight line distance in kilometres between two points. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number | null {
  if (!isValidPoint(a) || !isValidPoint(b)) return null;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function isWordChar(ch: string): boolean {
  return /[\p{L}\p{N}]/u.test(ch);
}

/** True when needle occurs in text with a word boundary at both
 *  ends: the characters flanking the occurrence (when any) are not
 *  letters or digits. This keeps "wat pho" from matching inside
 *  "wat photography" and "pantheon" from matching inside
 *  "pantheonization". */
export function includesWithWordBoundaries(text: string, needle: string): boolean {
  if (needle === '') return false;
  let idx = text.indexOf(needle);
  while (idx !== -1) {
    const beforeOk = idx === 0 || !isWordChar(text.charAt(idx - 1));
    const end = idx + needle.length;
    const afterOk = end === text.length || !isWordChar(text.charAt(end));
    if (beforeOk && afterOk) return true;
    idx = text.indexOf(needle, idx + 1);
  }
  return false;
}

/** The matching disciplines catalogPlaceForItem can apply. The
 *  defaults are the location line discipline (plain containment,
 *  coordinate-less candidates resolve); photo matching opts into
 *  its stricter set by name rather than by carrying a second
 *  implementation of this function (pass 3, slice 09: the two
 *  copies had drifted apart in tie breaking and containment). */
export interface CatalogPlaceMatchOptions {
  /** Match on word boundaries in both directions, so a needle
   *  inside a longer word never counts. */
  wordBoundaries?: boolean;
  /** Skip candidates that carry no coordinates. */
  requireCoords?: boolean;
  /** Skip needles shorter than this many folded characters. */
  minNeedleLength?: number;
}

/**
 * The catalog place an item names, or null when none resolves. An item
 * resolves when its title is, contains, or (for a title of at least ten
 * characters) is contained in a candidate's name, short name, or one of
 * its match needles: the same meeting in the middle the catalog's own
 * shortNameForTitle uses. A booking's address naming a candidate also
 * resolves. Candidates with no coordinates still resolve here; the line
 * builder is what refuses to speak without coordinates. This is the
 * one canonical implementation: every surface that resolves an item
 * to a catalog place goes through it, with its discipline named in
 * CatalogPlaceMatchOptions where it differs from the defaults.
 */
export function catalogPlaceForItem(
  item: Item,
  candidates: readonly PlaceCandidate[] = PLACE_CANDIDATES,
  options: CatalogPlaceMatchOptions = {},
): PlaceCandidate | null {
  const texts = [item.title, item.booking?.address ?? ''].map(fold).filter((t) => t !== '');
  if (texts.length === 0) return null;
  // Collect every match, not just the first: a short early needle
  // (say "River") must not beat a longer, more specific one (say
  // "River Hostel") that also matches. Best match wins by longest
  // needle, then by exact equality of text and needle; remaining
  // ties keep catalog order, for determinism.
  let best: { candidate: PlaceCandidate; needleLength: number; exact: boolean } | null = null;
  for (const candidate of candidates) {
    if (options.requireCoords && (candidate.lat === null || candidate.lng === null)) continue;
    const needles = [candidate.name, candidate.shortName ?? '', ...(candidate.match ?? [])]
      .map(fold)
      .filter((n) => n !== '' && n.length >= (options.minNeedleLength ?? 0));
    for (const text of texts) {
      for (const needle of needles) {
        const exact = text === needle;
        const matches =
          exact ||
          (options.wordBoundaries
            ? includesWithWordBoundaries(text, needle) ||
              (text.length >= 10 && includesWithWordBoundaries(needle, text))
            : text.includes(needle) || (text.length >= 10 && needle.includes(text)));
        if (!matches) continue;
        if (
          !best ||
          needle.length > best.needleLength ||
          (needle.length === best.needleLength && exact && !best.exact)
        ) {
          best = { candidate, needleLength: needle.length, exact };
        }
      }
    }
  }
  return best?.candidate ?? null;
}

/** The catalog place's coordinates, or null when the catalog has none. */
export function placePoint(place: PlaceCandidate): GeoPoint | null {
  if (place.lat === null || place.lng === null) return null;
  const point = { lat: place.lat, lng: place.lng };
  return isValidPoint(point) ? point : null;
}

export interface LocationLineInput {
  /** Measured position, or null when location is unknown. */
  position: GeoPoint | null;
  /** The next item the line describes. */
  item: Item | null;
  /**
   * Travel minutes from the position to the place, resolved by the
   * caller through the travel time seam. Null or absent means the seam
   * returned unknown, and the line falls back to the honest distance.
   */
  travelMin?: number | null;
  candidates?: readonly PlaceCandidate[];
}

export const LOCATION_LINE_STRINGS = {
  prefix: 'Based on where you are: ',
  travel: (minutes: number, placeName: string) =>
    durationWords(minutes) + ' to ' + placeName,
  distanceKm: (km: number, placeName: string) =>
    km.toFixed(1) + ' km to ' + placeName,
  distanceM: (m: number, placeName: string) =>
    m + ' m to ' + placeName,
};

/**
 * The Next card's location line, or null when there is nothing honest
 * to say: no measured position, no next item, no catalog place behind
 * the item, or a place with no coordinates.
 */
export function locationLineFor(input: LocationLineInput): string | null {
  const { position, item } = input;
  if (!isValidPoint(position) || !item) return null;
  const place = catalogPlaceForItem(item, input.candidates);
  if (!place) return null;
  const point = placePoint(place);
  if (!point) return null;
  const name = place.shortName ?? place.name;
  const travel = input.travelMin;
  if (typeof travel === 'number' && Number.isFinite(travel) && travel >= 0) {
    return LOCATION_LINE_STRINGS.prefix + LOCATION_LINE_STRINGS.travel(Math.round(travel), name);
  }
  const km = distanceKm(position, point);
  if (km === null) return null;
  if (km < 1) {
    return (
      LOCATION_LINE_STRINGS.prefix +
      LOCATION_LINE_STRINGS.distanceM(Math.max(0, Math.round(km * 1000)), name)
    );
  }
  return LOCATION_LINE_STRINGS.prefix + LOCATION_LINE_STRINGS.distanceKm(km, name);
}
