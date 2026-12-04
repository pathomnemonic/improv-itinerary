// "Find a photo": candidate parsing, the licence gate, and saving the one
// the traveler picks. A fake fetch stands in for the network. Fictional.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { listPhotosForTrip, browserPhotoCache, type PhotoCache } from '../src/services/photos';
import type { FetchLike } from '../src/services/commons-photos';
import { addOpenversePhoto, licenseLabel, parseOpenverse, searchOpenversePhotos } from '../src/services/openverse-photos';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'x1', title: 'Old tram', creator: 'Sample Author', license: 'by', license_version: '2.0',
  thumbnail: 'https://live.staticflickr.test/a.jpg', url: 'https://live.staticflickr.test/full.jpg',
  foreign_landing_url: 'https://www.flickr.com/photos/x/1', source: 'flickr', ...over,
});

describe('reading Openverse results', () => {
  it('maps licence codes and drops anything not open', () => {
    expect(licenseLabel('by', '2.0')).toBe('CC BY 2.0');
    expect(licenseLabel('by-sa', '4.0')).toBe('CC BY-SA 4.0');
    expect(licenseLabel('cc0', '1.0')).toBe('CC0');
    expect(licenseLabel('by-nc', '2.0')).toBe('');
    const list = parseOpenverse({ results: [row(), row({ id: 'n', license: 'by-nc' }), row({ id: 'h', thumbnail: 'http://x/a.jpg', url: 'http://x/a.jpg' }), row({ id: 'nl', foreign_landing_url: '' })] });
    expect(list.map((c) => c.id)).toEqual(['x1']);
    expect(list[0]).toMatchObject({ license: 'CC BY 2.0', credit: 'Sample Author', sourceUrl: 'https://www.flickr.com/photos/x/1' });
    expect(parseOpenverse(null)).toEqual([]);
  });
  it('asks only for open licences, and reports a failed network', async () => {
    let asked = '';
    const ok: FetchLike = async (u) => { asked = u; return { ok: true, status: 200, json: async () => ({ results: [row()] }), blob: async () => new Blob([]) }; };
    expect(await searchOpenversePhotos('Tram 28 Lisbon', ok)).toHaveLength(1);
    expect(asked.startsWith('https://api.openverse.org/')).toBe(true);
    expect(asked).toContain('license=cc0%2Cpdm%2Cby%2Cby-sa');
    expect(await searchOpenversePhotos('  ', ok)).toEqual([]);
    expect(await searchOpenversePhotos('x', async () => { throw new Error('offline'); })).toBe('network');
  });
});

describe('saving the picked photo', () => {
  let store: MemoryStore;
  let cache: PhotoCache;
  const it1 = { id: 'a', tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Tram', notes: '', createdBy: 'x' } as unknown as Item;
  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    const bodies = new Map<string, Blob>();
    (globalThis as { caches?: unknown }).caches = {
      open: async () => ({
        put: async (k: string, res: Response) => void bodies.set(k, await res.blob()),
        match: async (k: string) => (bodies.has(k) ? new Response(bodies.get(k)) : undefined),
        delete: async (k: string) => bodies.delete(k),
      }),
    };
    cache = browserPhotoCache()!;
    await store.put('items', it1);
  });
  const cand = parseOpenverse({ results: [row()] })[0];
  const img = (size = 3): FetchLike => async () => ({ ok: true, status: 200, json: async () => ({}), blob: async () => new Blob([new Uint8Array(size)], { type: 'image/jpeg' }) });

  it('stores bytes, credit, licence and the source page', async () => {
    expect(await addOpenversePhoto({ store, cache, fetchFn: img() }, it1, cand)).toBe('added');
    const [p] = await listPhotosForTrip(store, 't1');
    expect(p).toMatchObject({ itemId: 'a', credit: 'Sample Author', license: 'CC BY 2.0', sourceUrl: 'https://www.flickr.com/photos/x/1', vaultDocumentId: '' });
  });
  it('refuses oversize files and failed downloads without throwing', async () => {
    expect(await addOpenversePhoto({ store, cache, fetchFn: async () => ({ ok: true, status: 200, json: async () => ({}), blob: async () => ({ size: 9_000_000, type: 'image/jpeg' } as Blob) }) }, it1, cand)).toBe('too-large');
    expect(await addOpenversePhoto({ store, cache, fetchFn: async () => { throw new Error('x'); } }, it1, cand)).toBe('network');
    expect(await listPhotosForTrip(store, 't1')).toHaveLength(0);
  });
});
