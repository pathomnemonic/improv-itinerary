import { describe, it, expect, beforeEach } from 'vitest';
import type { Item } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import {
  EngineVaultService,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
} from '../src/services/vault';
import {
  attachPhoto,
  listPhotosForItem,
  listPhotosForTrip,
  formatLocalWallClockISO,
  openPhoto,
  removePhoto,
} from '../src/services/photos';

// Fake in memory vault engine, the same pattern as tests/vault.test.ts.
class MemoryVaultEngine implements VaultEngine {
  entries = new Map<string, { doc: VaultDocument; data: StoredBlob }>();

  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    this.entries.set(doc.id, {
      doc: { ...doc },
      data: { bytes: data.bytes.slice(0), type: data.type },
    });
  }

  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    const e = this.entries.get(id);
    if (!e) return null;
    return { doc: { ...e.doc }, data: { bytes: e.data.bytes.slice(0), type: e.data.type } };
  }

  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    return [...this.entries.values()]
      .filter((e) => e.doc.tripId === tripId)
      .map((e) => ({ ...e.doc }));
  }

  async remove(id: string): Promise<void> {
    this.entries.delete(id);
  }
}

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'maya',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function jpeg(bytes: number[]): Blob {
  return new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
}

describe('photo attach and list round trip on the memory store', () => {
  let store: MemoryStore;
  let engine: MemoryVaultEngine;
  let vault: EngineVaultService;
  let item: Item;
  let otherItem: Item;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    engine = new MemoryVaultEngine();
    vault = new EngineVaultService({ engine, storage: undefined });
    item = makeItem({ id: 'item_a', title: 'Sunset viewpoint' });
    otherItem = makeItem({ id: 'item_b', title: 'Fado dinner', dayId: 'day_2' });
    await store.put('items', item);
    await store.put('items', otherItem);
  });

  it('stores the bytes in the vault and the link in the photos index', async () => {
    const record = await attachPhoto(store, vault, item.id, jpeg([1, 2, 3]), {
      takenAtISO: '2027-03-12T18:40:00+00:00',
      lat: 38.7223,
      lng: -9.1393,
    });

    expect(record.itemId).toBe(item.id);
    expect(record.tripId).toBe('trip_1');
    expect(record.dayId).toBe('day_1');
    expect(record.takenAtISO).toBe('2027-03-12T18:40:00+00:00');
    expect(record.lat).toBeCloseTo(38.7223);
    expect(record.lng).toBeCloseTo(-9.1393);
    expect(record.mimeType).toBe('image/jpeg');
    expect(record.sizeBytes).toBe(3);

    // The bytes are in the vault under the recorded document id, linked to
    // the item, and they read back unchanged.
    const docs = await vault.list({ tripId: 'trip_1', itemId: item.id });
    expect(docs.map((d) => d.id)).toEqual([record.vaultDocumentId]);
    const blob = await openPhoto(vault, record);
    expect(Array.from(new Uint8Array(await blob.arrayBuffer()))).toEqual([1, 2, 3]);

    // The index lists per item and per trip.
    expect((await listPhotosForItem(store, item.id)).map((p) => p.id)).toEqual([record.id]);
    expect(await listPhotosForItem(store, otherItem.id)).toEqual([]);
    expect((await listPhotosForTrip(store, 'trip_1')).map((p) => p.id)).toEqual([record.id]);
    expect(await listPhotosForTrip(store, 'trip_other')).toEqual([]);
  });

  it('orders trip photos by capture time', async () => {
    const later = await attachPhoto(store, vault, item.id, jpeg([9]), {
      takenAtISO: '2027-03-12T19:00:00+00:00',
    });
    const earlier = await attachPhoto(store, vault, otherItem.id, jpeg([8]), {
      takenAtISO: '2027-03-12T08:15:00+00:00',
    });
    const listed = await listPhotosForTrip(store, 'trip_1');
    expect(listed.map((p) => p.id)).toEqual([earlier.id, later.id]);
  });

  it('removePhoto drops the index record and the vault bytes', async () => {
    const record = await attachPhoto(store, vault, item.id, jpeg([4, 5]), {});
    await removePhoto(store, vault, record.id);
    expect(await listPhotosForItem(store, item.id)).toEqual([]);
    expect(await vault.list({ tripId: 'trip_1' })).toEqual([]);
    await expect(vault.open(record.vaultDocumentId)).rejects.toThrow();
    // Removing again is not an error.
    await removePhoto(store, vault, record.id);
  });

  it('refuses to attach to a missing item', async () => {
    await expect(attachPhoto(store, vault, 'item_missing', jpeg([1]), {})).rejects.toThrow(
      /missing item/,
    );
  });
});

describe('formatLocalWallClockISO: the attach flow capture format', () => {
  it('writes the local wall clock with its offset, never the UTC clock', () => {
    // A local constructor pins the wall time whatever the test zone is.
    const epoch = new Date(2027, 3, 3, 10, 30, 15).getTime();
    const iso = formatLocalWallClockISO(epoch);
    const d = new Date(epoch);
    const offsetMin = -d.getTimezoneOffset();
    const sign = offsetMin < 0 ? '-' : '+';
    const abs = Math.abs(offsetMin);
    const expectedOffset =
      sign +
      String(Math.floor(abs / 60)).padStart(2, '0') +
      ':' +
      String(abs % 60).padStart(2, '0');
    expect(iso).toBe('2027-04-03T10:30:15' + expectedOffset);
    expect(iso.endsWith('Z')).toBe(false);
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T10:30:15[+-]\d{2}:\d{2}$/);
  });
});
