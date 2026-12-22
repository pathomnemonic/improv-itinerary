// Geocode import items: after applyImportPlan saves items, this pass
// fills in coordinates for items that have a place but no coords.
// Uses Nominatim (free, 1 req/s), caches by place string to avoid
// duplicate lookups, and skips silently on failure. Items the AI
// already geocoded are untouched.

import type { Repo } from '../services/repo';
import { getErrorLog } from '../services/error-log';

export interface GeocodeOptions {
  /** Override for testing: a function that geocodes a place string.
   *  Default: Nominatim free API. */
  geocoder?: (place: string) => Promise<{ lat: number; lng: number } | null>;
  /** Delay between requests in ms. Default 1100 (Nominatim policy). */
  delayMs?: number;
}

async function nominatimGeocode(place: string): Promise<{ lat: number; lng: number } | null> {
  const url =
    'https://nominatim.openstreetmap.org/search?' +
    'q=' +
    encodeURIComponent(place) +
    '&format=json&limit=1';
  const res = await fetch(url, {
    headers: { 'User-Agent': 'ImprovItinerary/1.0' },
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!Array.isArray(data) || data.length === 0) return null;
  const lat = parseFloat(data[0].lat);
  const lng = parseFloat(data[0].lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Extract the place string from an item's notes. The import path
 * writes "Where: <place>" as the first line for non-booking items
 * with a place (see itemFrom in apply-plan.ts).
 */
function placeFromNotes(notes: string): string {
  if (!notes.startsWith('Where: ')) return '';
  const firstLine = notes.split('\n')[0];
  return firstLine.slice('Where: '.length).trim();
}

/**
 * Geocode items on a trip that have a place but no coords.
 * Returns the number of items geocoded.
 */
export async function geocodeImportItems(
  repo: Repo,
  tripId: string,
  options?: GeocodeOptions,
): Promise<number> {
  const geocoder = options?.geocoder ?? nominatimGeocode;
  const delayMs = options?.delayMs ?? 1100;
  const allItems = await repo.listTripItems(tripId);

  // Cache: lowercase trimmed place string → coords or null (tried and failed).
  const cache = new Map<string, { lat: number; lng: number } | null>();
  let geocoded = 0;
  let callsMade = 0;

  for (const item of allItems) {
    // Skip items that already have coords (AI-provided).
    if (item.coords) continue;

    // Extract place from notes.
    const place = placeFromNotes(item.notes);
    if (!place) continue;

    const cacheKey = place.toLowerCase().trim();

    if (!cache.has(cacheKey)) {
      // Rate limit: wait before each call (except the first).
      if (callsMade > 0 && delayMs > 0) await sleep(delayMs);
      callsMade++;
      try {
        const result = await geocoder(place);
        cache.set(cacheKey, result);
      } catch (err) {
        // Geocoding failure: cache as null, skip this place, and
        // leave the reason in the error log, so a thrown failure can
        // be told from a place that simply has no match.
        getErrorLog().record('error', err, 'geocode lookup');
        cache.set(cacheKey, null);
      }
    }

    const coords = cache.get(cacheKey) ?? null;
    if (coords) {
      await repo.saveItem({ ...item, coords });
      geocoded++;
    }
  }

  return geocoded;
}
