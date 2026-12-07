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
  const chunk = 0x2000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

/** Stop downloading tiles at this many bytes (the provider's limit is about 50 MB). */
export const OFFLINE_PACK_MAX_TILE_BYTES = 45 * 1024 * 1024;
/** One tile larger than this is not a map tile worth keeping. */
export const OFFLINE_PACK_MAX_ONE_TILE_BYTES = 4 * 1024 * 1024;
/** A tile that has not arrived by now is abandoned. */
export const OFFLINE_PACK_TILE_TIMEOUT_MS = 15_000;

export class OfflinePackService {
  private readonly kv: OfflinePackKv;
  private readonly fetchFn: FetchTilesLike;
  // One build per trip at a time: a second ask joins the first.
  private readonly building = new Map<string, Promise<StoredOfflinePack>>();
  // Bumped by removePack, so a build that finishes after a removal does not bring the pack back.
  private readonly removals = new Map<string, number>();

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
    /** Aborting stops further downloads and stores nothing. */
    signal?: AbortSignal;
  }): Promise<StoredOfflinePack> {
    const running = this.building.get(input.trip.id);
    if (running) return running;
    const work = this.runBuild(input).finally(() => this.building.delete(input.trip.id));
    this.building.set(input.trip.id, work);
    return work;
  }

  private async runBuild(input: {
    trip: Trip;
    days: readonly Day[];
    items: readonly Item[];
    documents: readonly OfflinePackDocument[];
    chosenDocumentIds: readonly string[];
    builtAtISO: string;
    tileSource?: TileSource | null;
    signal?: AbortSignal;
  }): Promise<StoredOfflinePack> {
    const removalsAtStart = this.removals.get(input.trip.id) ?? 0;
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
      if (input.signal?.aborted) throw new Error('The offline pack download was cancelled.');
      try {
        const bytes = await this.fetchTile(tile.url);
        if (bytes === null) continue;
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
      // What is actually held: the base64 text is a third bigger than the tile bytes.
      storedBytes: pack.snapshotBytes + storedTiles.reduce((n, t) => n + t.dataBase64.length, 0),
    };
    if (input.signal?.aborted) throw new Error('The offline pack download was cancelled.');
    // The pack was removed while it downloaded: leave it removed.
    if ((this.removals.get(input.trip.id) ?? 0) !== removalsAtStart) return stored;
    // A rebuild that got no tiles at all (offline, a blocked host) must not
    // replace a pack that has some.
    if (storedTiles.length === 0 && pack.tiles.length > 0) {
      const existing = await this.openPack(input.trip.id);
      if (existing && existing.tilesStored > 0) return existing;
    }
    await this.kv.put(stored);
    return stored;
  }

  /** One tile's bytes, or null when it failed, timed out, was empty or oversize. */
  private async fetchTile(url: string): Promise<Uint8Array | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), OFFLINE_PACK_TILE_TIMEOUT_MS);
    });
    try {
      const work = (async (): Promise<Uint8Array | null> => {
        const response = await this.fetchFn(url);
        if (!response || !response.ok) return null;
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length === 0 || bytes.length > OFFLINE_PACK_MAX_ONE_TILE_BYTES) return null;
        return bytes;
      })();
      work.catch(() => undefined);
      return await Promise.race([work, timeout]);
    } catch {
      return null;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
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
          typeof r.tripId === 'string' &&
          typeof r.builtAtISO === 'string' &&
          Array.isArray(r.storedTiles),
      )
      .sort((a, b) => b.builtAtISO.localeCompare(a.builtAtISO));
  }

  /** Remove a trip's pack and its tiles from the device. */
  async removePack(tripId: string): Promise<void> {
    this.removals.set(tripId, (this.removals.get(tripId) ?? 0) + 1);
    await this.kv.remove('offline-pack-' + tripId);
  }
}
