// Offline pack core: pure building of one trip's offline pack.
//
// A pack holds everything the trip page needs with the network off:
// the trip's own days and items as a snapshot, the enriched place
// details for the places those items name, the map tiles covering
// the trip's area, and the vault documents the traveler chose. The
// network work (fetching tiles, storing the pack) lives in
// services/offline-packs.ts; everything here is pure and testable.
//
// Tile discipline: a pack downloads tiles only from the dedicated offline
// source (core/tile-policy.ts), a server whose terms allow it, never from
// the online map source and never from a host that forbids bulk download
// (the OpenStreetMap servers). With no such source the pack is the no bulk
// variant: no tiles, and it says so. When tiles are allowed, a pack covers
// only the trip's own area at moderate zooms under a hard cap, dropping the
// highest zooms first and saying so. The source's attribution travels with
// the pack and is shown wherever its tiles are used.

import { coordinatesForPlace } from './forecast';
import { catalogPlaceForItem } from './location-line';
import type { Day, Item, Trip } from './types';
import { NO_BULK_NOTE, tileUrlFor, type TileSource } from './tile-policy';

export interface OfflinePackPlace {
  candidateId: string;
  name: string;
  city: string;
  country: string;
  gloss: string;
  indoor: boolean;
  estimatedDurationMin: number;
  lat: number | null;
  lng: number | null;
}

export interface OfflinePackDocument {
  /** The vault document's id; its bytes stay in the vault. */
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export interface OfflinePackTile {
  z: number;
  x: number;
  y: number;
  url: string;
}

export interface OfflinePack {
  id: string;
  tripId: string;
  builtAtISO: string;
  trip: Trip;
  days: Day[];
  items: Item[];
  places: OfflinePackPlace[];
  /** The documents the traveler chose, metadata only. */
  documents: OfflinePackDocument[];
  tiles: OfflinePackTile[];
  /** Zooms actually included after the cap was applied. */
  tileZooms: number[];
  /** True when the cap dropped at least one requested zoom. */
  tilesCapped: boolean;
  /** Estimated stored size: snapshot bytes plus tile estimates. */
  estimatedBytes: number;
  /** The snapshot's own byte size (JSON), measured, not estimated. */
  snapshotBytes: number;
  attribution: string;
  /** Host the tiles came from; null for the no bulk variant. Online tiles are never mixed with these. */
  tileHost: string | null;
  /** Plain sentence saying why the pack has no tiles, or null. */
  tilesNote: string | null;
}

/** The zooms a pack asks for: street level context, never a bulk scrape. */
export const OFFLINE_PACK_ZOOMS: readonly number[] = [12, 13, 14];

/** Hard cap on tiles per pack, per the tile usage policy's spirit. */
export const OFFLINE_PACK_MAX_TILES = 400;

/** A planning estimate for one PNG tile's stored size. */
export const OFFLINE_TILE_ESTIMATE_BYTES = 20_000;

/** Standard slippy map tile indices for a coordinate at a zoom. */
export function tileForLatLng(
  lat: number,
  lng: number,
  z: number,
): { x: number; y: number } {
  const n = Math.pow(2, z);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return {
    x: Math.min(n - 1, Math.max(0, x)),
    y: Math.min(n - 1, Math.max(0, y)),
  };
}

interface Bounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

function tilesForBounds(bounds: Bounds, z: number, template: string): OfflinePackTile[] {
  const nw = tileForLatLng(bounds.maxLat, bounds.minLng, z);
  const se = tileForLatLng(bounds.minLat, bounds.maxLng, z);
  const tiles: OfflinePackTile[] = [];
  for (let x = nw.x; x <= se.x; x++) {
    for (let y = nw.y; y <= se.y; y++) {
      tiles.push({ z, x, y, url: tileUrlFor(template, z, x, y) });
    }
  }
  return tiles;
}

/**
 * Build the pack for one trip. Places come from the items' catalog
 * places (the enriched details already in the app) plus the day
 * cities' coordinates for the tile area; a trip whose places carry
 * no coordinates gets a pack with no tiles, and says so through an
 * empty tile list rather than a guessed area. Documents are the
 * vault documents whose ids the traveler chose; an id naming no
 * document is dropped, never invented.
 */
export function buildOfflinePack(input: {
  trip: Trip;
  days: readonly Day[];
  items: readonly Item[];
  documents: readonly OfflinePackDocument[];
  chosenDocumentIds: readonly string[];
  builtAtISO: string;
  zooms?: readonly number[];
  maxTiles?: number;
  /** The offline tile source; absent or null builds the no bulk variant. */
  tileSource?: TileSource | null;
}): OfflinePack {
  const { trip } = input;
  const days = [...input.days]
    .filter((d) => d.tripId === trip.id)
    .sort((a, b) => a.date.localeCompare(b.date));
  const dayIds = new Set(days.map((d) => d.id));
  const items = input.items
    .filter((i) => dayIds.has(i.dayId))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const placesById = new Map<string, OfflinePackPlace>();
  const points: Array<{ lat: number; lng: number }> = [];
  for (const item of items) {
    const candidate = catalogPlaceForItem(item);
    if (!candidate) continue;
    if (!placesById.has(candidate.id)) {
      placesById.set(candidate.id, {
        candidateId: candidate.id,
        name: candidate.name,
        city: candidate.city,
        country: candidate.country,
        gloss: candidate.gloss,
        indoor: candidate.indoor,
        estimatedDurationMin: candidate.estimatedDurationMin,
        lat: candidate.lat,
        lng: candidate.lng,
      });
    }
    if (candidate.lat !== null && candidate.lng !== null) {
      points.push({ lat: candidate.lat, lng: candidate.lng });
    }
  }
  // Trip destinations widen the tile area to where the traveler
  // sleeps, even on a day whose items name no catalog place.
  for (const destination of trip.destinations) {
    const coords = coordinatesForPlace(destination);
    if (coords !== null) points.push({ lat: coords.lat, lng: coords.lng });
  }

  const chosen = new Set(input.chosenDocumentIds);
  const documents = input.documents.filter((d) => chosen.has(d.id));

  let tiles: OfflinePackTile[] = [];
  let tileZooms: number[] = [];
  let tilesCapped = false;
  const source = input.tileSource ?? null;
  if (points.length > 0 && source) {
    const pad = 0.05;
    const bounds: Bounds = {
      minLat: Math.min(...points.map((p) => p.lat)) - pad,
      maxLat: Math.max(...points.map((p) => p.lat)) + pad,
      minLng: Math.min(...points.map((p) => p.lng)) - pad,
      maxLng: Math.max(...points.map((p) => p.lng)) + pad,
    };
    const maxTiles = input.maxTiles ?? OFFLINE_PACK_MAX_TILES;
    const zooms = [...(input.zooms ?? OFFLINE_PACK_ZOOMS)].sort((a, b) => a - b);
    const perZoom = zooms.map((z) => ({ z, tiles: tilesForBounds(bounds, z, source.template) }));
    let total = perZoom.reduce((sum, p) => sum + p.tiles.length, 0);
    // Drop the highest zooms first until the cap holds.
    while (total > maxTiles && perZoom.length > 1) {
      const dropped = perZoom.pop();
      if (!dropped) break;
      total -= dropped.tiles.length;
      tilesCapped = true;
    }
    if (total > maxTiles) {
      // One zoom alone still exceeds the cap: keep the lowest zoom's
      // tiles nearest the area's center, up to the cap, and say so.
      const only = perZoom[0];
      if (only) {
        const center = tileForLatLng(
          (bounds.minLat + bounds.maxLat) / 2,
          (bounds.minLng + bounds.maxLng) / 2,
          only.z,
        );
        only.tiles.sort(
          (a, b) =>
            Math.abs(a.x - center.x) + Math.abs(a.y - center.y) -
            (Math.abs(b.x - center.x) + Math.abs(b.y - center.y)),
        );
        only.tiles = only.tiles.slice(0, maxTiles);
        tilesCapped = true;
      }
    }
    tileZooms = perZoom.map((p) => p.z);
    tiles = perZoom.flatMap((p) => p.tiles);
  }

  const snapshot = { trip, days, items };
  const snapshotBytes = new TextEncoder().encode(JSON.stringify(snapshot)).length;
  // The places travel with the pack too, so they are measured like the rest.
  const placesBytes = new TextEncoder().encode(JSON.stringify([...placesById.values()])).length;
  const estimatedBytes =
    snapshotBytes +
    placesBytes +
    tiles.length * OFFLINE_TILE_ESTIMATE_BYTES +
    documents.reduce((sum, d) => sum + d.sizeBytes, 0);

  return {
    id: 'offline-pack-' + trip.id,
    tripId: trip.id,
    builtAtISO: input.builtAtISO,
    trip,
    days,
    items,
    places: [...placesById.values()],
    documents,
    tiles,
    tileZooms,
    tilesCapped,
    estimatedBytes,
    snapshotBytes,
    attribution: source?.attribution ?? '',
    tileHost: source && tiles.length > 0 ? source.host : null,
    tilesNote: source ? null : NO_BULK_NOTE,
  };
}

/** A plain size line for the pack: "About 4.2 MB". */
export function packSizeLabel(bytes: number): string {
  if (bytes < 1000) return bytes + ' B';
  if (bytes < 1_000_000) return (bytes / 1000).toFixed(1) + ' KB';
  return (bytes / 1_000_000).toFixed(1) + ' MB';
}
