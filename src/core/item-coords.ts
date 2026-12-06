// Where an item is. Sources, in order of trust: the item's own coords (set
// by an import or pinned by the traveler), then a position written into its
// notes (a Google Maps link carrying "@lat,lng" or "query=lat,lng", or a
// "Coords: lat, lng" line). Never inferred from the title: the catalog
// lookup stays a separate, labelled fallback in services/travel-time-osrm.
import type { Item } from './types';
import { isValidPoint, type GeoPoint } from './location-line';

const NOTE_PATTERNS: RegExp[] = [
  /[?&]query=(-?\d{1,2}(?:\.\d+)?)(?:,|%2C)(-?\d{1,3}(?:\.\d+)?)(?![\d.])/i,
  /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
  /\bcoords?:\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/i,
];

export function itemCoords(item: Item): GeoPoint | null {
  const own = item.coords;
  if (own && isValidPoint(own) && !(own.lat === 0 && own.lng === 0)) return { lat: own.lat, lng: own.lng };
  for (const re of NOTE_PATTERNS) {
    const m = re.exec(item.notes ?? '');
    if (!m) continue;
    const p = { lat: Number(m[1]), lng: Number(m[2]) };
    if (isValidPoint(p) && !(p.lat === 0 && p.lng === 0)) return p;
  }
  return null;
}
