// Offline packs: a pack holds the trip's days and items, the
// enriched place details for the places its items name, the map
// tiles for the trip's area within the OSM policy cap, and the
// vault documents the traveler chose. The service stores the pack
// with its tiles on the device; opening it is a local read, proven
// here by disabling the network after the build: the trip still
// opens in full from the pack.

import { describe, expect, it } from 'vitest';
import {
  buildOfflinePack,
  packSizeLabel,
  tileForLatLng,
  OFFLINE_PACK_MAX_TILES,
} from '../src/core/offline-pack';
import {
  OfflinePackService,
  offlinePackKvFromStore,
} from '../src/services/offline-packs';
import { MemoryStore } from '../src/services/store';
import type { Day, Item, Trip } from '../src/core/types';

const trip: Trip = {
  id: 'trip_nyc',
  title: 'New York weekend',
  startDate: '2027-05-14',
  endDate: '2027-05-16',
  destinations: ['New York City'],
  createdBy: 'local',
  createdAtISO: '2026-12-01T00:00:00Z',
};

const day: Day = {
  id: 'day_1',
  tripId: trip.id,
  date: '2027-05-14',
  title: 'Arrival',
  note: '',
};

function item(id: string, title: string): Item {
  return {
    id,
    tripId: trip.id,
    dayId: day.id,
    kind: 'anchor',
    title,
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'local',
    visibility: 'private',
    createdAtISO: '2026-12-01T00:00:00Z',
  };
}

const documents = [
  { id: 'doc_1', name: 'Passport.pdf', mimeType: 'application/pdf', sizeBytes: 120_000 },
  { id: 'doc_2', name: 'Insurance.pdf', mimeType: 'application/pdf', sizeBytes: 80_000 },
];

describe('offline pack core', () => {
  it('tile math matches the standard slippy map for a known point', () => {
    // New York City at zoom 12, from the standard tile formulas.
    expect(tileForLatLng(40.7128, -74.006, 12)).toEqual({ x: 1205, y: 1540 });
    expect(tileForLatLng(0, 0, 1)).toEqual({ x: 1, y: 1 });
  });

  it('builds a pack with places, chosen documents only, and capped tiles', () => {
    const pack = buildOfflinePack({
      trip,
      days: [day],
      items: [item('item_1', 'Metropolitan Museum of Art')],
      documents,
      chosenDocumentIds: ['doc_1', 'doc_missing'],
      builtAtISO: '2026-12-02T00:00:00Z',
    });
    expect(pack.places.length).toBeGreaterThan(0);
    expect(pack.places[0].city).toBe('New York City');
    expect(pack.documents.map((d) => d.id)).toEqual(['doc_1']);
    expect(pack.tiles.length).toBeGreaterThan(0);
    expect(pack.tiles.length).toBeLessThanOrEqual(OFFLINE_PACK_MAX_TILES);
    expect(pack.tileZooms).toEqual([12, 13, 14]);
    expect(pack.snapshotBytes).toBeGreaterThan(0);
    expect(pack.estimatedBytes).toBeGreaterThan(pack.snapshotBytes);
    expect(pack.attribution).toContain('OpenStreetMap');
  });

  it('a trip with no resolvable place gets no tiles, never a guessed area', () => {
    const nowhere: Trip = { ...trip, id: 'trip_none', destinations: [] };
    const pack = buildOfflinePack({
      trip: nowhere,
      days: [{ ...day, tripId: nowhere.id }],
      items: [{ ...item('item_x', 'A mystery stop'), tripId: nowhere.id }],
      documents: [],
      chosenDocumentIds: [],
      builtAtISO: '2026-12-02T00:00:00Z',
    });
    expect(pack.tiles).toEqual([]);
    expect(pack.tileZooms).toEqual([]);
  });

  it('size labels read plainly', () => {
    expect(packSizeLabel(500)).toBe('500 B');
    expect(packSizeLabel(4_200_000)).toBe('4.2 MB');
  });
});

describe('offline pack service', () => {
  it('stores tiles and opens the trip with the network disabled', async () => {
    const store = new MemoryStore();
    await store.init();
    let online = true;
    const tileBytes = new Uint8Array([137, 80, 78, 71]);
    const service = new OfflinePackService(
      offlinePackKvFromStore(store),
      async () => {
        if (!online) throw new Error('network disabled');
        return {
          ok: true,
          arrayBuffer: async () => tileBytes.buffer as ArrayBuffer,
        };
      },
    );
    const stored = await service.buildAndStore({
      trip,
      days: [day],
      items: [item('item_1', 'Metropolitan Museum of Art')],
      documents,
      chosenDocumentIds: ['doc_1', 'doc_2'],
      builtAtISO: '2026-12-02T00:00:00Z',
    });
    expect(stored.tilesStored).toBe(stored.tiles.length);
    expect(stored.tilesStored).toBeGreaterThan(0);
    expect(stored.documents).toHaveLength(2);

    // The negative control: the network goes away entirely, and
    // the trip still opens from its pack, complete.
    online = false;
    const opened = await service.openPack(trip.id);
    expect(opened).not.toBeNull();
    expect(opened?.trip.title).toBe('New York weekend');
    expect(opened?.days).toHaveLength(1);
    expect(opened?.items).toHaveLength(1);
    expect(opened?.places.length).toBeGreaterThan(0);
    expect(opened?.storedTiles.length).toBe(stored.tilesStored);

    const packs = await service.listPacks();
    expect(packs.map((p) => p.tripId)).toEqual([trip.id]);

    await service.removePack(trip.id);
    expect(await service.openPack(trip.id)).toBeNull();
  });

  it('a tile that fails to download is skipped and the count tells the truth', async () => {
    const store = new MemoryStore();
    await store.init();
    const service = new OfflinePackService(
      offlinePackKvFromStore(store),
      async () => ({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) }),
    );
    const stored = await service.buildAndStore({
      trip,
      days: [day],
      items: [item('item_1', 'Metropolitan Museum of Art')],
      documents: [],
      chosenDocumentIds: [],
      builtAtISO: '2026-12-02T00:00:00Z',
    });
    expect(stored.tiles.length).toBeGreaterThan(0);
    expect(stored.tilesStored).toBe(0);
  });
});
