// Map tiles from a trip's offline pack. The day map asks here first for each
// tile (zoom, x, y); a tile in the pack is served from the device as a data
// URL, anything else falls through to the network layer as before. So a trip
// with a downloaded pack keeps its map with no signal, inside the pack's area.

import type { StoredOfflinePack } from '../services/offline-packs';

let tiles: Map<string, string> = new Map();
let credit = '';

const key = (z: number, x: number, y: number): string => z + '/' + x + '/' + y;

/** Replaces the tiles served from the device with this pack's (or none). */
export function setOfflineTilesFromPack(pack: Pick<StoredOfflinePack, 'storedTiles'> & Partial<Pick<StoredOfflinePack, 'attribution'>> | null): void {
  credit = pack?.attribution ?? '';
  const next = new Map<string, string>();
  for (const t of pack?.storedTiles ?? []) {
    if (t.dataBase64) next.set(key(t.z, t.x, t.y), 'data:image/png;base64,' + t.dataBase64);
  }
  tiles = next;
}

/** The credit the downloaded tiles' provider requires, shown while they are used. */
export function offlineTileCredit(): string {
  return credit;
}

/**
 * True when the map must draw from the device. Downloaded tiles and live tiles
 * come from different providers, so they are never blended on one map: with a
 * connection the whole map is live, without one the whole map is the pack's.
 */
export function usingOfflineTiles(online: boolean = typeof navigator === 'undefined' ? true : navigator.onLine): boolean {
  return !online && tiles.size > 0;
}

export function offlineTileUrl(z: number, x: number, y: number): string | null {
  if (!usingOfflineTiles()) return null;
  return tiles.get(key(z, x, y)) ?? null;
}

export function offlineTileCount(): number {
  return tiles.size;
}
