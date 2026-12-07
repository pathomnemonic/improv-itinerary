// Offline pack service: builds, stores, opens, and removes trip
// offline packs (core/offline-pack.ts). A stored pack is one record
// in the store's 'settings' collection (device local, never synced),
// holding the pack manifest plus the tile images themselves as
// base64, so opening a pack is a local read and works with the
// network off by construction: nothing in the open path fetches.
//
// Tile fetching follows OpenFreeMap's offline terms: one
// request per tile in the pack's capped list, sequentially, with the
// app identified by the platform's normal fetch. A tile that fails
// to download is skipped and counted; the pack records how many of
// its tiles actually landed, so a partial pack never claims full
// coverage.

import { type TileSource } from '../core/tile-policy';
import { OFM_CREDIT, resolveTileTemplate, warmAssets } from './ofm';
import {
  buildOfflinePack,
  type OfflinePack,
  type OfflinePackDocument,
} from '../core/offline-pack';
import type { Day, Item, Trip } from '../core/types';
import type { Store } from './store';

export interface OfflinePackKv {
  get<T extends { id: string }>(id: string): Promise<T | null>;
  put<T extends { id: string }>(record: T): Promise<void>;
  all<T extends { id: string }>(): Promise<T[]>;
  remove(id: string): Promise<void>;
}

/** The store's 'settings' collection adapter, the calendar sync pattern. */
export function offlinePackKvFromStore(store: Store): OfflinePackKv {
  return {
    get: (id) => store.get('settings', id),
    put: (record) => store.put('settings', record),
    all: () => store.all('settings'),
    remove: (id) => store.remove('settings', id),
  };
}

export interface StoredTile {
  z: number;
  x: number;
  y: number;
  /** Vector tile bytes (gzip or raw pbf), base64. */
  dataBase64: string;
}

export interface StoredOfflinePack extends OfflinePack {
  storedTiles: StoredTile[];
  /** How many of the pack's tiles actually downloaded. */
  tilesStored: number;
  /** Bytes actually stored: snapshot plus tile bytes. */
  storedBytes: number;
}

type FetchTilesLike = (
  url: string,
) => Promise<{ ok: boolean; arrayBuffer: () => Promise<ArrayBuffer> }>;

function bytesToBase64(bytes: Uint8Array): string {
  const buf = (
    globalThis as { Buffer?: { from(b: Uint8Array): { toString(e: string): string } } }
  ).Buffer;
  if (buf) return buf.from(bytes).toString('base64');
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Stop downloading tiles at this many bytes (the provider's limit is about 50 MB). */
export const OFFLINE_PACK_MAX_TILE_BYTES = 45 * 1024 * 1024;

export class OfflinePackService {
  private readonly kv: OfflinePackKv;
  private readonly fetchFn: FetchTilesLike;

  constructor(
    kv: OfflinePackKv,
    fetchFn: FetchTilesLike = (url) => fetch(url),
  ) {
    this.kv = kv;
    this.fetchFn = fetchFn;
  }

  /**
   * Build the pack for a trip and store it, downloading its tiles.
   * Returns the stored record, whose tilesStored count is the honest
   * coverage: a tile that failed is absent, never faked.
   */
  async buildAndStore(input: {
    trip: Trip;
    days: readonly Day[];
    items: readonly Item[];
    documents: readonly OfflinePackDocument[];
    chosenDocumentIds: readonly string[];
    builtAtISO: string;
    tileSource?: TileSource | null;
  }): Promise<StoredOfflinePack> {
    let source = input.tileSource;
    if (source === undefined) {
      // OpenFreeMap is the one source packs download from: its terms allow a
      // traveler started offline download (a few thousand tiles, about 50 MB).
      const template = await resolveTileTemplate();
      source = template ? { template, attribution: OFM_CREDIT, host: 'tiles.openfreemap.org' } : null;
      // Fonts and sprites the map labels with, kept so it draws offline.
      if (source) await warmAssets();
    }
    const pack = buildOfflinePack({ ...input, tileSource: source });
    const storedTiles: StoredTile[] = [];
    let tileBytes = 0;
    for (const tile of pack.tiles) {
      // OpenFreeMap's stated ceiling for an offline download is about 50 MB.
      if (tileBytes >= OFFLINE_PACK_MAX_TILE_BYTES) break;
      try {
        const response = await this.fetchFn(tile.url);
        if (!response || !response.ok) continue;
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length === 0) continue;
        storedTiles.push({
          z: tile.z,
          x: tile.x,
          y: tile.y,
          dataBase64: bytesToBase64(bytes),
        });
        tileBytes += bytes.length;
      } catch {
        // A failed tile is skipped; the count tells the truth.
      }
    }
    const stored: StoredOfflinePack = {
      ...pack,
      storedTiles,
      tilesStored: storedTiles.length,
      storedBytes: pack.snapshotBytes + tileBytes,
    };
    await this.kv.put(stored);
    return stored;
  }

  /**
   * Open a stored pack. A pure local read: no fetch exists on this
   * path, so a trip opens from its pack with the network disabled.
   * Null when the trip has no pack.
   */
  async openPack(tripId: string): Promise<StoredOfflinePack | null> {
    const record = await this.kv.get<StoredOfflinePack>(
      'offline-pack-' + tripId,
    );
    if (!record || record.tripId !== tripId) return null;
    return record;
  }

  /** Every stored pack on this device, newest first. */
  async listPacks(): Promise<StoredOfflinePack[]> {
    const all = await this.kv.all<StoredOfflinePack>();
    return all
      .filter(
        (r) =>
          typeof r.id === 'string' &&
          r.id.startsWith('offline-pack-') &&
          Array.isArray(r.storedTiles),
      )
      .sort((a, b) => b.builtAtISO.localeCompare(a.builtAtISO));
  }

  /** Remove a trip's pack and its tiles from the device. */
  async removePack(tripId: string): Promise<void> {
    await this.kv.remove('offline-pack-' + tripId);
  }
}
