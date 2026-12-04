// Photos for places from Wikimedia Commons: parsing, licence gate, and the
// download into the vault. A fake fetch stands in for the network. Fictional.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { EngineVaultService, type StoredBlob, type VaultDocument, type VaultEngine } from '../src/services/vault';
import { listPhotosForTrip, openPhoto, removePhoto, type PhotoCache, browserPhotoCache } from '../src/services/photos';
import {
  addCommonsPhotos,
  commonsTitleFromUrl,
  commonsTitlesInText,
  isOpenLicense,
  parseCommonsInfo,
  pendingCommonsPhotos,
  type FetchLike,
} from '../src/services/commons-photos';

class MemEngine implements VaultEngine {
  entries = new Map<string, { doc: VaultDocument; data: StoredBlob }>();
  async put(doc: VaultDocument, data: StoredBlob) { this.entries.set(doc.id, { doc: { ...doc }, data: { bytes: data.bytes.slice(0), type: data.type } }); }
  async get(id: string) { const e = this.entries.get(id); return e ? { doc: { ...e.doc }, data: { bytes: e.data.bytes.slice(0), type: e.data.type } } : null; }
  async listByTrip(t: string) { return [...this.entries.values()].filter((e) => e.doc.tripId === t).map((e) => ({ ...e.doc })); }
  async remove(id: string) { this.entries.delete(id); }
}

function item(id: string, notes: string): Item {
  return {
    id, tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Place ' + id, notes, startMin: null, endMin: null, durationMin: null,
    leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 1,
    costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'shared', createdAtISO: '2027-01-01T00:00:00Z',
  } as Item;
}

function apiFor(license: string, mime = 'image/jpeg') {
  return {
    query: { pages: { '1': { imageinfo: [{ mime, thumburl: 'https://upload.wikimedia.org/thumb/a.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:A.jpg',
      extmetadata: { LicenseShortName: { value: license }, Artist: { value: '<a href="x">Sample &amp; Author</a>' } } }] } } },
  };
}

describe('reading Commons links out of notes', () => {
  it('takes only commons file pages and strips punctuation', () => {
    expect(commonsTitleFromUrl('https://commons.wikimedia.org/wiki/File:Torre_de_Bel%C3%A9m.jpg')).toBe('File:Torre de Belém.jpg');
    expect(commonsTitleFromUrl('https://example.test/File:A.jpg')).toBeNull();
    expect(commonsTitlesInText('Photo: https://commons.wikimedia.org/wiki/File:A.jpg. Tickets: https://example.test/x\nPhoto: https://commons.wikimedia.org/wiki/File:A.jpg')).toEqual(['File:A.jpg']);
  });
});

describe('the licence gate', () => {
  it('accepts open licences and refuses the rest', () => {
    for (const ok of ['CC0', 'Public domain', 'CC BY 2.0', 'CC BY-SA 4.0', 'CC BY-SA 3.0']) expect(isOpenLicense(ok), ok).toBe(true);
    for (const no of ['', 'CC BY-NC 4.0', 'CC BY-ND 2.0', 'CC BY-NC-SA 3.0', 'All rights reserved', 'Fair use']) expect(isOpenLicense(no), no).toBe(false);
  });
  it('reads credit and licence from Commons, not from the AI', () => {
    const info = parseCommonsInfo(apiFor('CC BY-SA 4.0'), 'File:A.jpg');
    expect(info).toMatchObject({ license: 'CC BY-SA 4.0', credit: 'Sample & Author', sourceUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' });
    expect(parseCommonsInfo(apiFor('CC BY-NC 4.0'), 'File:A.jpg')).toBe('licence');
    expect(parseCommonsInfo(apiFor('CC0', 'application/pdf'), 'File:A.jpg')).toBe('not-an-image');
    expect(parseCommonsInfo({ query: { pages: { '-1': { missing: '' } } } }, 'File:A.jpg')).toBe('not-found');
  });
});

describe('adding the photos', () => {
  let store: MemoryStore;
  let cache: PhotoCache;
  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    // A tiny Cache Storage shim so the real browser cache path runs.
    const bodies = new Map<string, Blob>();
    (globalThis as { caches?: unknown }).caches = {
      open: async () => ({
        put: async (k: string, res: Response) => void bodies.set(k, await res.blob()),
        match: async (k: string) => (bodies.has(k) ? new Response(bodies.get(k)) : undefined),
        delete: async (k: string) => bodies.delete(k),
      }),
    };
    cache = browserPhotoCache()!;
  });

  it('downloads into the vault with credit, skips bad licences, and does not repeat', async () => {
    const a = item('a', 'Photo: https://commons.wikimedia.org/wiki/File:A.jpg');
    const b = item('b', 'Photo: https://commons.wikimedia.org/wiki/File:B.jpg');
    await store.put('items', a);
    await store.put('items', b);
    const asked: string[] = [];
    const fetchFn: FetchLike = async (url) => {
      asked.push(url);
      if (url.includes('api.php')) {
        return { ok: true, status: 200, json: async () => apiFor(url.includes('File%3AB.jpg') ? 'CC BY-NC 4.0' : 'CC BY 2.0'), blob: async () => new Blob([]) };
      }
      return { ok: true, status: 200, json: async () => ({}), blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }) };
    };
    const res = await addCommonsPhotos({ store, fetchFn, cache }, 't1', [a, b]);
    expect(res.added).toBe(1);
    expect(res.skipped).toEqual([{ title: 'File:B.jpg', reason: 'licence' }]);
    const photos = await listPhotosForTrip(store, 't1');
    expect(photos).toHaveLength(1);
    expect(photos[0]).toMatchObject({ itemId: 'a', credit: 'Sample & Author', license: 'CC BY 2.0', vaultDocumentId: '' });
    // Readable without the vault, and removable again.
    const vault = new EngineVaultService({ engine: new MemEngine(), storage: undefined });
    expect((await openPhoto(vault, photos[0])).size).toBe(3);
    expect(asked.every((u) => u.startsWith('https://commons.wikimedia.org/') || u.startsWith('https://upload.wikimedia.org/'))).toBe(true);
    // The added one is no longer pending; the refused one still is (a later run may retry).
    const pending = await pendingCommonsPhotos(store, 't1', [a, b]);
    expect(pending.map((p) => p.title)).toEqual(['File:B.jpg']);
    await removePhoto(store, new EngineVaultService({ engine: new MemEngine(), storage: undefined }), photos[0].id);
    expect(await listPhotosForTrip(store, 't1')).toHaveLength(0);
  });

  it('skips an oversize file and a failed download without throwing', async () => {
    const a = item('a', 'Photo: https://commons.wikimedia.org/wiki/File:A.jpg');
    await store.put('items', a);
    const big: FetchLike = async (url) =>
      url.includes('api.php')
        ? { ok: true, status: 200, json: async () => apiFor('CC0'), blob: async () => new Blob([]) }
        : { ok: true, status: 200, json: async () => ({}), blob: async () => ({ size: 9_000_000, type: 'image/jpeg' } as Blob) };
    expect((await addCommonsPhotos({ store, cache, fetchFn: big }, 't1', [a])).skipped[0].reason).toBe('too-large');
    const down: FetchLike = async () => { throw new Error('offline'); };
    expect((await addCommonsPhotos({ store, cache, fetchFn: down }, 't1', [a])).skipped[0].reason).toBe('network');
  });
});

import { setItemPhotos, itemPhotoFor } from '../src/data/item-photos';
import { placePhotoFor } from '../src/ui/journey';
describe('the day views use a downloaded photo before the catalog', () => {
  it('returns the item\'s own downloaded photo with its credit', () => {
    const it = item('zz', '');
    expect(placePhotoFor(it)).toBeNull();
    setItemPhotos(new Map([['zz', { imageRef: 'blob:x', license: 'CC BY 2.0', credit: 'Sample Author', sourceUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg', place: 'A' }]]));
    expect(itemPhotoFor('zz')?.credit).toBe('Sample Author');
    expect(placePhotoFor(it)?.imageRef).toBe('blob:x');
    setItemPhotos(new Map());
    expect(placePhotoFor(it)).toBeNull();
  });
});

import { withoutPhotoLines } from '../src/core/photo-lines';
describe('the photo line is not shown as a note', () => {
  it('drops the Commons photo line and keeps the rest', () => {
    expect(withoutPhotoLines('Timed ticket.\nPhoto: https://commons.wikimedia.org/wiki/File:A.jpg\nTickets: https://example.test/t')).toBe('Timed ticket.\nTickets: https://example.test/t');
    expect(withoutPhotoLines('Photo: https://commons.wikimedia.org/wiki/File:A.jpg')).toBe('');
    expect(withoutPhotoLines('Nothing to strip.')).toBe('Nothing to strip.');
  });
});
