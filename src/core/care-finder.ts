// Find medical care nearby: builds an Overpass query for hospitals,
// clinics, pharmacies and doctors around a centre, and shapes the
// results into place cards. When offline or without a position, falls
// back to the Essentials emergency content.

import type { LatLng } from './day-map';

/** The amenity values we query. */
export const CARE_AMENITIES: readonly string[] = ['hospital', 'clinic', 'pharmacy', 'doctors'];

/** Default search radius in metres. */
export const CARE_RADIUS_M = 3000;

export interface CarePlace {
  name: string;
  amenity: string;
  lat: number;
  lng: number;
  distanceM: number;
}

export interface CareQuery {
  overpassQuery: string;
  centre: LatLng;
}

export interface CareFallback {
  kind: 'fallback';
  reason: string;
}

export type CareResult =
  | { kind: 'results'; places: CarePlace[]; centre: LatLng }
  | CareFallback;

/**
 * Builds the Overpass QL query for care amenities around a centre.
 * Returns null when the centre is missing or invalid.
 */
export function buildCareQuery(centre: LatLng | null | undefined, radiusM: number = CARE_RADIUS_M): CareQuery | null {
  if (!centre) return null;
  if (
    typeof centre.lat !== 'number' ||
    typeof centre.lng !== 'number' ||
    !Number.isFinite(centre.lat) ||
    !Number.isFinite(centre.lng)
  ) {
    return null;
  }

  // Build a union of nwr queries for each amenity value.
  const filters = CARE_AMENITIES.map(
    (a) =>
      'nwr["amenity"="' + a + '"](around:' + radiusM + ',' + centre.lat + ',' + centre.lng + ');',
  ).join('\n  ');

  const overpassQuery = '[out:json][timeout:15];\n(\n  ' + filters + '\n);\nout center;';

  return { overpassQuery, centre };
}

/**
 * Returns a fallback result for when no connection or no position is
 * available. The caller supplies the Essentials emergency content.
 */
export function careFallbackResult(reason: string): CareFallback {
  return { kind: 'fallback', reason };
}

/** Haversine distance in metres between two points. */
function haversineM(a: LatLng, b: LatLng): number {
  const toRad = (d: number): number => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Parses an Overpass JSON response into care places, nearest first.
 */
export function parseCareResponse(json: unknown, centre: LatLng): CarePlace[] {
  if (!json || typeof json !== 'object') return [];
  const elements = (json as Record<string, unknown>).elements;
  if (!Array.isArray(elements)) return [];

  const places: CarePlace[] = [];

  for (const el of elements) {
    if (!el || typeof el !== 'object') continue;
    const e = el as Record<string, unknown>;
    const tags = e.tags;
    if (!tags || typeof tags !== 'object') continue;
    const t = tags as Record<string, unknown>;
    const name = typeof t.name === 'string' ? t.name.trim() : '';
    if (!name) continue;
    const amenity = typeof t.amenity === 'string' ? t.amenity : '';
    if (!CARE_AMENITIES.includes(amenity)) continue;

    // Coordinates: use center for ways/relations, direct for nodes.
    let lat: number | undefined;
    let lng: number | undefined;
    const center = e.center;
    if (center && typeof center === 'object') {
      const c = center as Record<string, unknown>;
      if (typeof c.lat === 'number') lat = c.lat;
      if (typeof c.lon === 'number') lng = c.lon;
    }
    if (lat === undefined && typeof e.lat === 'number') lat = e.lat;
    if (lng === undefined && typeof e.lon === 'number') lng = e.lon;

    if (lat === undefined || lng === undefined) continue;

    const dist = haversineM(centre, { lat, lng });
    places.push({ name, amenity, lat, lng, distanceM: dist });
  }

  places.sort((a, b) => a.distanceM - b.distanceM);
  return places;
}
