import { describe, it, expect, beforeEach } from 'vitest';
import type { Item } from '../src/core/types';
import { MemoryStore, type CollectionName } from '../src/services/store';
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
  movePhoto,
  openPhoto,
  removePhoto,
} from '../src/services/photos';

// Fault injection for the two store writes behind every photo
// operation (slice 17b record): a store whose photo record put can
// be made to fail, and a vault whose delete can be made to fail the
// way a locked vault fails.

class FaultyStore extends MemoryStore {
  failPhotoPut = false;

  override async put<T extends { id: string }>(
    collection: CollectionName,
    record: T,
  ): Promise<void> {
    if (this.failPhotoPut && collection === 'photos') {
      throw new Error('photo record write failed');
    }
    return super.put(collection, record);
  }
}

class FaultyVault extends EngineVaultService {
  failDelete = false;

  override async delete(id: string): Promise<void> {
    if (this.failDelete) throw new Error('Vault is locked');
    return super.delete(id);
  }
}

// Fake in memory vault engine, the same pattern as tests/photos.test.ts.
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

describe('photo writes across the store and the vault', () => {
  let store: FaultyStore;
  let engine: MemoryVaultEngine;
  let vault: FaultyVault;
  let item: Item;
  let otherItem: Item;

  beforeEach(async () => {
    store = new FaultyStore();
    await store.init();
    engine = new MemoryVaultEngine();
    vault = new FaultyVault({ engine, storage: undefined });
    item = makeItem({ id: 'item_a', title: 'Sunset viewpoint' });
    otherItem = makeItem({ id: 'item_b', title: 'Fado dinner', dayId: 'day_2' });
    await store.put('items', item);
    await store.put('items', otherItem);
  });

  it('attach rolls the vault document back when the record put fails', async () => {
    store.failPhotoPut = true;
    await expect(attachPhoto(store, vault, item.id, jpeg([1, 2, 3]), {})).rejects.toThrow(
      'photo record write failed',
    );
    // No orphan document in the vault, no record in the index.
    expect(engine.entries.size).toBe(0);
    expect(await vault.list({ tripId: 'trip_1' })).toEqual([]);
    expect(await listPhotosForItem(store, item.id)).toEqual([]);
  });

  it('remove deletes the bytes first: a failed delete keeps the record and can be retried', async () => {
    const record = await attachPhoto(store, vault, item.id, jpeg([4, 5]), {});
    vault.failDelete = true;
    await expect(removePhoto(store, vault, record.id)).rejects.toThrow('Vault is locked');
    // The record still names the document and the bytes still open,
    // so the removal is resumable instead of stranded.
    expect((await listPhotosForItem(store, item.id)).map((p) => p.id)).toEqual([record.id]);
    const blob = await openPhoto(vault, record);
    expect(Array.from(new Uint8Array(await blob.arrayBuffer()))).toEqual([4, 5]);

    vault.failDelete = false;
    await removePhoto(store, vault, record.id);
    expect(await listPhotosForItem(store, item.id)).toEqual([]);
    expect(await vault.list({ tripId: 'trip_1' })).toEqual([]);
  });

  it('remove still drops the record when the vault bytes are already gone', async () => {
    const record = await attachPhoto(store, vault, item.id, jpeg([6]), {});
    engine.entries.delete(record.vaultDocumentId);
    await removePhoto(store, vault, record.id);
    expect(await listPhotosForItem(store, item.id)).toEqual([]);
  });

  it('move restores the vault link when the record put fails', async () => {
    const record = await attachPhoto(store, vault, item.id, jpeg([7, 8]), {});
    store.failPhotoPut = true;
    await expect(
      movePhoto(store, vault, record.id, otherItem.id, { confirmed: true }),
    ).rejects.toThrow('photo record write failed');

    // The record never moved, and the vault filing agrees with it:
    // the document is back on the original item with its original
    // (null) explicit link, exactly as attach left it.
    expect((await listPhotosForItem(store, item.id)).map((p) => p.id)).toEqual([record.id]);
    expect(await listPhotosForItem(store, otherItem.id)).toEqual([]);
    const docs = await vault.list({ tripId: 'trip_1' });
    expect(docs).toHaveLength(1);
    expect(docs[0].itemId).toBe(item.id);
    expect(docs[0].dayId).toBe(item.dayId);
    expect(docs[0].linkedItemId).toBeNull();

    // With the store healthy again the same move lands on both sides.
    store.failPhotoPut = false;
    const moved = await movePhoto(store, vault, record.id, otherItem.id, {
      confirmed: true,
    });
    expect(moved.itemId).toBe(otherItem.id);
    const after = await vault.list({ tripId: 'trip_1' });
    expect(after[0].itemId).toBe(otherItem.id);
    expect(after[0].linkedItemId).toBe(otherItem.id);
  });

  it('orders capture times by instant across offsets, not by string', async () => {
    // 10:00 at +02:00 is 08:00 UTC; 09:30 at +00:00 is 09:30 UTC.
    // String order would list the 09:30 photo first.
    const earlierInstant = await attachPhoto(store, vault, item.id, jpeg([1]), {
      takenAtISO: '2027-03-12T10:00:00+02:00',
    });
    const laterInstant = await attachPhoto(store, vault, item.id, jpeg([2]), {
      takenAtISO: '2027-03-12T09:30:00+00:00',
    });
    const listed = await listPhotosForTrip(store, 'trip_1');
    expect(listed.map((p) => p.id)).toEqual([earlierInstant.id, laterInstant.id]);
  });

  it('falls back to string order when a capture time does not parse', async () => {
    const unparseable = await attachPhoto(store, vault, item.id, jpeg([3]), {
      takenAtISO: 'not-a-timestamp',
    });
    const parseable = await attachPhoto(store, vault, item.id, jpeg([4]), {
      takenAtISO: '2027-03-12T08:00:00+00:00',
    });
    const listed = await listPhotosForTrip(store, 'trip_1');
    expect(listed.map((p) => p.id)).toEqual([parseable.id, unparseable.id]);
  });
});
