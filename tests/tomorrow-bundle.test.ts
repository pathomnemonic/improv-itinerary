import { beforeEach, describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { buildTomorrowPack, packSummary } from '../src/core/tomorrow-pack';
import {
  EngineVaultService,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
  type VaultService,
} from '../src/services/vault';
import {
  LockingVaultService,
  type BiometricGate,
  type BiometricStatus,
} from '../src/services/vault-lock';
import type { PhotoRecord } from '../src/services/photos';
import { prepareTomorrowBundle } from '../src/services/tomorrow-bundle';
import { mount as mountTomorrowPack } from '../src/ui/tomorrow-pack';
import { FakeElement, installFakeDocument } from './fake-dom';

// The bundle step behind the tomorrow pack: ticket documents and item
// photos are assembled from the vault (where their bytes already live
// on device) into one record, each blob verified present, and the
// manifest line claims only what verified.

class MemoryVaultEngine implements VaultEngine {
  entries = new Map<string, { doc: VaultDocument; data: StoredBlob }>();
  // Ids whose metadata survives but whose blob is gone: the honest
  // "referenced blob is missing" case.
  blobMissing = new Set<string>();
  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    this.entries.set(doc.id, { doc: { ...doc }, data: { bytes: data.bytes.slice(0), type: data.type } });
  }
  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    if (this.blobMissing.has(id)) return null;
    const e = this.entries.get(id);
    return e ? { doc: { ...e.doc }, data: { bytes: e.data.bytes.slice(0), type: e.data.type } } : null;
  }
  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    return [...this.entries.values()].filter((e) => e.doc.tripId === tripId).map((e) => ({ ...e.doc }));
  }
  async remove(id: string): Promise<void> {
    this.entries.delete(id);
  }
}

const day: Day = { id: 'day_2', tripId: 'trip_1', date: '2027-03-13', title: 'Porto', note: '' };

function booking(over: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...over };
}

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_2',
    kind: 'anchor',
    title: 'Item ' + over.id,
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
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00.000Z',
    ...over,
  };
}

const flight = item({
  id: 'item_flight',
  kind: 'booking',
  title: 'Flight to Porto',
  sortOrder: 1,
  booking: booking({ subtype: 'flight', provider: 'Sample Air', reference: 'FAKE1' }),
});
const train = item({
  id: 'item_train',
  kind: 'booking',
  title: 'Train to Coimbra',
  sortOrder: 2,
  booking: booking({ subtype: 'transport', provider: 'Sample Rail', reference: 'FAKE2' }),
});
const museum = item({ id: 'item_museum', title: 'Tile museum', sortOrder: 3 });

function pdf(): Blob {
  return new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3])], { type: 'application/pdf' });
}
function jpeg(): Blob {
  return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 4, 5, 6])], { type: 'image/jpeg' });
}

let engine: MemoryVaultEngine;
let vault: EngineVaultService;

beforeEach(() => {
  engine = new MemoryVaultEngine();
  vault = new EngineVaultService({ engine, storage: undefined });
});

async function ticketDoc(itemId: string): Promise<VaultDocument> {
  return vault.attach(pdf(), { tripId: 'trip_1', dayId: 'day_2', itemId, linkedItemId: itemId, createdBy: 'user_1' });
}

async function photoRecord(id: string, itemId: string): Promise<PhotoRecord> {
  const doc = await vault.attach(jpeg(), { tripId: 'trip_1', dayId: 'day_2', itemId, createdBy: 'user_1' });
  return {
    id,
    tripId: 'trip_1',
    dayId: 'day_2',
    itemId,
    vaultDocumentId: doc.id,
    name: 'photo ' + id,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    takenAtISO: null,
    lat: null,
    lng: null,
    createdBy: 'user_1',
    createdAtISO: doc.createdAtISO,
  };
}

function packFor(items: Item[]) {
  return buildTomorrowPack({ day, items, checks: [], documentIds: [] });
}

describe('prepareTomorrowBundle', () => {
  it('assembles and verifies tickets and photos, with honest counts', async () => {
    const flightDoc = await ticketDoc('item_flight');
    const trainDoc = await ticketDoc('item_train');
    const photos = [
      await photoRecord('photo_1', 'item_museum'),
      await photoRecord('photo_2', 'item_museum'),
      await photoRecord('photo_3', 'item_flight'),
    ];
    const otherDayPhoto = { ...(await photoRecord('photo_other', 'item_museum')), dayId: 'day_9' };

    const bundle = await prepareTomorrowBundle({
      pack: packFor([flight, train, museum]),
      tripId: 'trip_1',
      vault,
      photos: [...photos, otherDayPhoto],
    });

    expect(bundle.ticketDocumentIds).toEqual([flightDoc.id, trainDoc.id]);
    expect(bundle.savedTicketDocumentIds).toEqual([flightDoc.id, trainDoc.id]);
    expect(bundle.photoIds).toEqual(['photo_1', 'photo_2', 'photo_3']);
    expect(bundle.photoDocumentIds).toEqual(photos.map((p) => p.vaultDocumentId));
    expect(bundle.savedPhotoDocumentIds).toEqual(photos.map((p) => p.vaultDocumentId));
    expect(bundle.ticketsSaved).toBe(2);
    expect(bundle.ticketsTotal).toBe(2);
    expect(bundle.photosSaved).toBe(3);
    expect(bundle.photosTotal).toBe(3);
    expect(bundle.missing).toEqual([]);
    expect(bundle.complete).toBe(true);
    expect(bundle.manifestLine).toBe('2 tickets, 3 photos saved for offline.');
  });

  it('says so honestly when a referenced blob is missing, and when a ticket has no document', async () => {
    const flightDoc = await ticketDoc('item_flight');
    // The train gets no document at all.
    const goodPhoto = await photoRecord('photo_1', 'item_museum');
    const lostPhoto = await photoRecord('photo_2', 'item_museum');
    engine.blobMissing.add(lostPhoto.vaultDocumentId);
    expect(flightDoc.id).toBeTruthy();

    const bundle = await prepareTomorrowBundle({
      pack: packFor([flight, train, museum]),
      tripId: 'trip_1',
      vault,
      photos: [goodPhoto, lostPhoto],
    });

    // Referenced lists keep the failed ids; saved lists are verified only.
    expect(bundle.photoDocumentIds).toEqual([goodPhoto.vaultDocumentId, lostPhoto.vaultDocumentId]);
    expect(bundle.savedPhotoDocumentIds).toEqual([goodPhoto.vaultDocumentId]);
    expect(bundle.savedTicketDocumentIds).toEqual([flightDoc.id]);
    expect(bundle.ticketsSaved).toBe(1);
    expect(bundle.ticketsTotal).toBe(2);
    expect(bundle.photosSaved).toBe(1);
    expect(bundle.photosTotal).toBe(2);
    expect(bundle.complete).toBe(false);
    expect(bundle.missing).toEqual([
      expect.objectContaining({ kind: 'ticket', refId: 'item_train', documentId: null, reason: 'no-document' }),
      expect.objectContaining({ kind: 'photo', refId: 'photo_2', documentId: lostPhoto.vaultDocumentId, reason: 'blob-missing' }),
    ]);
    expect(bundle.manifestLine).toBe(
      '1 ticket, 1 photo saved for offline; 1 ticket not saved, 1 photo not saved.',
    );
    expect(bundle.manifestLine).not.toContain('2 tickets, 2 photos saved');
  });

  it('reports a missing ticket blob, not coverage, when the vault lost the bytes', async () => {
    const flightDoc = await ticketDoc('item_flight');
    engine.blobMissing.add(flightDoc.id);
    const bundle = await prepareTomorrowBundle({
      pack: packFor([flight]),
      tripId: 'trip_1',
      vault,
      photos: [],
    });
    expect(bundle.ticketsSaved).toBe(0);
    expect(bundle.ticketDocumentIds).toEqual([flightDoc.id]);
    expect(bundle.savedTicketDocumentIds).toEqual([]);
    expect(bundle.missing).toEqual([
      expect.objectContaining({ kind: 'ticket', refId: 'item_flight', documentId: flightDoc.id, reason: 'blob-missing' }),
    ]);
    expect(bundle.manifestLine).toContain('0 tickets, 0 photos saved for offline; 1 ticket not saved.');
  });

  it('packs a day with no tickets and no photos without claiming any', async () => {
    const bundle = await prepareTomorrowBundle({
      pack: packFor([museum]),
      tripId: 'trip_1',
      vault,
      photos: [],
    });
    expect(bundle.ticketsTotal).toBe(0);
    expect(bundle.photosTotal).toBe(0);
    expect(bundle.ticketDocumentIds).toEqual([]);
    expect(bundle.photoIds).toEqual([]);
    expect(bundle.complete).toBe(true);
    expect(bundle.manifestLine).toBe('No tickets or photos to save for tomorrow.');
  });

  it('resolves against a LOCKED vault, reporting references as unchecked, never lost', async () => {
    // Regression: the vault starts locked at app start, and the Today
    // render calls prepareTomorrowBundle unguarded. A VaultLockedError
    // escaping from here aborted the whole render.
    const gate: BiometricGate = {
      isAvailable: async () => true,
      biometricStatus: async (): Promise<BiometricStatus> => ({ state: 'available', biometryType: 'fingerprint', reason: '', code: '' }),
      unlock: async () => ({ method: 'biometric' }),
    };
    const locking = new LockingVaultService(vault, { gate, idleLockMs: 0 });
    await locking.unlock();
    const doc = await locking.attach(pdf(), {
      tripId: 'trip_1',
      dayId: 'day_2',
      itemId: 'item_flight',
      linkedItemId: 'item_flight',
      createdBy: 'user_1',
    });
    const photoDoc = await locking.attach(jpeg(), {
      tripId: 'trip_1',
      dayId: 'day_2',
      itemId: 'item_museum',
      createdBy: 'user_1',
    });
    const photo: PhotoRecord = {
      id: 'photo_1',
      tripId: 'trip_1',
      dayId: 'day_2',
      itemId: 'item_museum',
      vaultDocumentId: photoDoc.id,
      name: 'photo photo_1',
      mimeType: photoDoc.mimeType,
      sizeBytes: photoDoc.sizeBytes,
      takenAtISO: null,
      lat: null,
      lng: null,
      createdBy: 'user_1',
      createdAtISO: photoDoc.createdAtISO,
    };
    expect(doc.id).toBeTruthy();
    locking.lock();

    const bundle = await prepareTomorrowBundle({
      pack: packFor([flight, museum]),
      tripId: 'trip_1',
      vault: locking,
      photos: [photo],
    });

    // The bundle resolves, without the ticket document.
    expect(bundle.ticketDocumentIds).toEqual([]);
    expect(bundle.savedTicketDocumentIds).toEqual([]);
    expect(bundle.ticketsSaved).toBe(0);
    expect(bundle.ticketsTotal).toBe(1);
    expect(bundle.photosSaved).toBe(0);
    expect(bundle.photosTotal).toBe(1);
    expect(bundle.complete).toBe(false);
    // Locked references are "not checked", distinct from a missing
    // document or a lost blob: both documents exist in the vault.
    expect(bundle.missing).toEqual([
      expect.objectContaining({ kind: 'ticket', refId: 'item_flight', documentId: null, reason: 'vault-locked' }),
      expect.objectContaining({ kind: 'photo', refId: 'photo_1', documentId: photoDoc.id, reason: 'vault-locked' }),
    ]);
    expect(bundle.manifestLine).toBe(
      '0 tickets, 0 photos saved for offline; 1 ticket, 1 photo in the locked vault, not checked.',
    );
    expect(bundle.manifestLine).not.toContain('not saved');
  });

  it('reports a blob whose check fails as unreadable, never as missing', async () => {
    // An open failure that is neither a locked vault nor the vault's
    // "not found" answer (here: a decryption failure) says nothing
    // about whether the bytes exist, so the bundle reports its own
    // state instead of claiming the documents are gone.
    const doc: VaultDocument = {
      id: 'doc_1',
      tripId: 'trip_1',
      dayId: 'day_2',
      itemId: 'item_flight',
      linkedItemId: 'item_flight',
      name: 'ticket.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 7,
      createdBy: 'user_1',
      createdAtISO: '2027-03-01T00:00:00.000Z',
    };
    const unreadable: VaultService = {
      attach: async () => {
        throw new Error('unused');
      },
      list: async () => [doc],
      open: async () => {
        throw new Error('decrypt failed: bad tag');
      },
      delete: async () => {},
      linkDocumentToItem: async () => doc,
      documentForItem: async () => doc,
      storageStatus: async () => {
        throw new Error('unused');
      },
    };
    const photo: PhotoRecord = {
      id: 'photo_1',
      tripId: 'trip_1',
      dayId: 'day_2',
      itemId: 'item_museum',
      vaultDocumentId: doc.id,
      name: 'photo photo_1',
      mimeType: 'image/jpeg',
      sizeBytes: 6,
      takenAtISO: null,
      lat: null,
      lng: null,
      createdBy: 'user_1',
      createdAtISO: doc.createdAtISO,
    };

    const bundle = await prepareTomorrowBundle({
      pack: packFor([flight, museum]),
      tripId: 'trip_1',
      vault: unreadable,
      photos: [photo],
    });

    expect(bundle.ticketsSaved).toBe(0);
    expect(bundle.photosSaved).toBe(0);
    expect(bundle.complete).toBe(false);
    expect(bundle.missing).toEqual([
      expect.objectContaining({ kind: 'ticket', refId: 'item_flight', documentId: doc.id, reason: 'blob-unreadable' }),
      expect.objectContaining({ kind: 'photo', refId: 'photo_1', documentId: doc.id, reason: 'blob-unreadable' }),
    ]);
    expect(bundle.manifestLine).toBe(
      '0 tickets, 0 photos saved for offline; 1 ticket, 1 photo could not be read.',
    );
    expect(bundle.manifestLine).not.toContain('not saved');
  });

  it('still propagates non-locked errors from documentForItem', async () => {
    const broken: VaultService = {
      attach: async () => {
        throw new Error('unused');
      },
      list: async () => [],
      open: async () => {
        throw new Error('unused');
      },
      delete: async () => {},
      linkDocumentToItem: async () => {
        throw new Error('unused');
      },
      documentForItem: async () => {
        throw new Error('db gone');
      },
      storageStatus: async () => {
        throw new Error('unused');
      },
    };
    await expect(
      prepareTomorrowBundle({ pack: packFor([flight]), tripId: 'trip_1', vault: broken, photos: [] }),
    ).rejects.toThrow('db gone');
  });

  it('the pack card shows the bundle manifest line', async () => {
    await ticketDoc('item_flight');
    const pack = packFor([flight, museum]);
    const bundle = await prepareTomorrowBundle({ pack, tripId: 'trip_1', vault, photos: [] });
    installFakeDocument();
    const container = new FakeElement('div');
    const handle = mountTomorrowPack(container as unknown as HTMLElement, {
      pack,
      summary: packSummary(pack),
      bundle,
    });
    expect(container.textContent).toContain('1 ticket, 0 photos saved for offline.');
    handle.destroy();
  });
});
