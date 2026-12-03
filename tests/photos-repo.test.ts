import { beforeEach, describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import {
  EngineVaultService,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
} from '../src/services/vault';
import { openPhoto } from '../src/services/photos';

// Wiring tests for photos on items through the repo: the app shell
// holds the repo and the vault, and attaches, lists, and removes item
// photos through these methods (the bytes in the vault, the records in
// the store's photos collection).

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

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Alfama walk',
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
    createdBy: 'maya',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function jpeg(bytes: number[]): Blob {
  return new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
}

let repo: Repo;
let vault: EngineVaultService;
let engine: MemoryVaultEngine;

beforeEach(async () => {
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  engine = new MemoryVaultEngine();
  vault = new EngineVaultService({ engine, storage: undefined });
  await repo.saveItem(makeItem());
  await repo.saveItem(makeItem({ id: 'item_2', title: 'Tram 28', sortOrder: 2 }));
});

describe('photos through the repo', () => {
  it('attaches a photo to an item and lists it back with its bytes', async () => {
    const record = await repo.attachPhoto(vault, 'item_1', jpeg([1, 2, 3]), {
      name: 'alfama.jpg',
      takenAtISO: '2027-03-12T10:15:00+01:00',
    });
    expect(record.itemId).toBe('item_1');
    expect(record.tripId).toBe('trip_1');
    expect(record.name).toBe('alfama.jpg');

    const forItem = await repo.listPhotosForItem('item_1');
    expect(forItem.map((p) => p.id)).toEqual([record.id]);
    expect(await repo.listPhotosForItem('item_2')).toEqual([]);
    expect((await repo.listPhotosForTrip('trip_1')).map((p) => p.id)).toEqual([record.id]);

    const blob = await openPhoto(vault, record);
    expect(blob.type).toBe('image/jpeg');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('orders an item photos by capture time', async () => {
    const late = await repo.attachPhoto(vault, 'item_1', jpeg([9]), {
      takenAtISO: '2027-03-12T18:00:00+01:00',
    });
    const early = await repo.attachPhoto(vault, 'item_1', jpeg([8]), {
      takenAtISO: '2027-03-12T09:00:00+01:00',
    });
    const list = await repo.listPhotosForItem('item_1');
    expect(list.map((p) => p.id)).toEqual([early.id, late.id]);
  });

  it('removePhoto deletes the record and the vault bytes', async () => {
    const record = await repo.attachPhoto(vault, 'item_1', jpeg([1]));
    await repo.removePhoto(vault, record.id);
    expect(await repo.listPhotosForItem('item_1')).toEqual([]);
    expect(engine.entries.has(record.vaultDocumentId)).toBe(false);
    // Removing again is not an error.
    await expect(repo.removePhoto(vault, record.id)).resolves.toBeUndefined();
  });

  it('attaching to a missing item fails', async () => {
    await expect(repo.attachPhoto(vault, 'nope', jpeg([1]))).rejects.toThrow('missing item');
  });
});
