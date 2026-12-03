import { describe, expect, it } from 'vitest';
import {
  EngineVaultService,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
} from '../src/services/vault';

// Fake in memory engine behind the same VaultEngine interface.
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

function makeService(): EngineVaultService {
  let tick = 0;
  return new EngineVaultService({
    engine: new MemoryVaultEngine(),
    storage: undefined,
    now: () => '2026-11-01T00:00:' + String(tick++).padStart(2, '0') + 'Z',
  });
}

const blob = () => new Blob(['pass-bytes'], { type: 'image/png' });

describe('document linking', () => {
  it('documentForItem returns the document linked with linkDocumentToItem', async () => {
    const vault = makeService();
    const doc = await vault.attach(blob(), {
      tripId: 'trip_1',
      name: 'Boarding pass.png',
      createdBy: 'user_1',
    });
    expect(doc.linkedItemId).toBeNull();
    expect(await vault.documentForItem('trip_1', 'item_1')).toBeNull();

    const linked = await vault.linkDocumentToItem(doc.id, 'item_1');
    expect(linked.linkedItemId).toBe('item_1');

    const found = await vault.documentForItem('trip_1', 'item_1');
    expect(found?.id).toBe(doc.id);
    // The bytes survive the metadata update.
    const opened = await vault.open(doc.id);
    expect(await opened.text()).toBe('pass-bytes');
  });

  it('honours a linkedItemId supplied at attach time', async () => {
    const vault = makeService();
    const doc = await vault.attach(blob(), {
      tripId: 'trip_1',
      name: 'Ticket.png',
      createdBy: 'user_1',
      linkedItemId: 'item_9',
    });
    expect(doc.linkedItemId).toBe('item_9');
    expect((await vault.documentForItem('trip_1', 'item_9'))?.id).toBe(doc.id);
  });

  it('falls back to itemId for documents stored before linkedItemId existed', async () => {
    const vault = makeService();
    const doc = await vault.attach(blob(), {
      tripId: 'trip_1',
      itemId: 'item_2',
      name: 'Old pass.png',
      createdBy: 'user_1',
    });
    expect((await vault.documentForItem('trip_1', 'item_2'))?.id).toBe(doc.id);
  });

  it('an explicit link wins over an itemId fallback', async () => {
    const vault = makeService();
    const fallback = await vault.attach(blob(), {
      tripId: 'trip_1',
      itemId: 'item_3',
      name: 'Attached early.png',
      createdBy: 'user_1',
    });
    const explicit = await vault.attach(blob(), {
      tripId: 'trip_1',
      name: 'The real ticket.png',
      createdBy: 'user_1',
    });
    await vault.linkDocumentToItem(explicit.id, 'item_3');
    const found = await vault.documentForItem('trip_1', 'item_3');
    expect(found?.id).toBe(explicit.id);
    expect(found?.id).not.toBe(fallback.id);
  });

  it('clearing a link with null removes the association', async () => {
    const vault = makeService();
    const doc = await vault.attach(blob(), {
      tripId: 'trip_1',
      name: 'Pass.png',
      createdBy: 'user_1',
      linkedItemId: 'item_4',
    });
    await vault.linkDocumentToItem(doc.id, null);
    expect(await vault.documentForItem('trip_1', 'item_4')).toBeNull();
  });

  it('linkDocumentToItem rejects for a missing document', async () => {
    const vault = makeService();
    await expect(vault.linkDocumentToItem('doc_missing', 'item_1')).rejects.toThrow(
      'Vault document not found',
    );
  });
});
