// Tile policy: which tile servers may be downloaded ahead of time, and the
// one source offline packs use. Pure.
//
// Two separate things, never mixed:
//  - the ONLINE source (VITE_TILE_URL) draws the live map, one tile at a time
//    as the traveler looks at it;
//  - the OFFLINE source (VITE_OFFLINE_TILE_URL) is the only server a pack may
//    download from, and only when its terms allow storing tiles ahead of time.
// The offline source never falls back to the online one. A pack built with no
// offline source (or one on a no-bulk host) is the "no bulk" variant: the trip
// snapshot, places and documents, with no map tiles, and it says so.

export interface TileSource {
  /** XYZ template with {z}/{x}/{y}. */
  template: string;
  attribution: string;
  host: string;
}

/** Hosts whose published terms forbid or discourage downloading tiles ahead of time. */
export const NO_BULK_HOSTS: readonly string[] = [
  'tile.openstreetmap.org',
  'tile.openstreetmap.de',
  'a.tile.openstreetmap.org',
  'b.tile.openstreetmap.org',
  'c.tile.openstreetmap.org',
  'tile.osm.org',
];

export const NO_BULK_NOTE =
  'Map tiles are not saved for offline use: the map provider does not allow downloading tiles ahead of time. Your plan, places and documents are saved. The map needs a connection.';

export function hostOfTemplate(template: string): string | null {
  try {
    return new URL(template.replace(/\{[a-z]\}/gi, '0')).host.toLowerCase();
  } catch {
    return null;
  }
}

/** True only for an https template with all three placeholders on a host not on the no-bulk list. */
export function bulkAllowed(template: string): boolean {
  const host = hostOfTemplate(template);
  if (!host || !template.startsWith('https://')) return false;
  if (!/\{z\}/.test(template) || !/\{x\}/.test(template) || !/\{y\}/.test(template)) return false;
  return !NO_BULK_HOSTS.some((h) => host === h || host.endsWith('.' + h));
}

/** The offline source from build settings, or null when packs must not carry tiles. */
export function offlineTileSource(template?: string, attribution?: string): TileSource | null {
  const t = (template ?? '').trim();
  if (!t || !bulkAllowed(t)) return null;
  const host = hostOfTemplate(t);
  const a = (attribution ?? '').trim();
  if (!host || !a) return null; // a credit is part of the licence: no credit, no tiles
  return { template: t, attribution: a, host };
}

export function tileUrlFor(template: string, z: number, x: number, y: number): string {
  return template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
}
