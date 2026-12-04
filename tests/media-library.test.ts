import { describe, expect, it } from 'vitest';
import { PluginMediaLibrary, tripScanWindow, galleryScannedAt, markGalleryScanned } from '../src/services/media-library';

describe('the phone photo library seam', () => {
  it('scans the trip dates plus a day either side', () => {
    expect(tripScanWindow('2027-05-14', '2027-05-17')).toEqual({ from: '2027-05-13T00:00:00', to: '2027-05-18T23:59:59' });
    expect(tripScanWindow('2027-01-01', '2027-12-31').from).toBe('2026-12-31T00:00:00');
  });
  it('is unsupported without a plugin and returns nothing', async () => {
    const lib = new PluginMediaLibrary();
    expect(lib.isSupported()).toBe(false);
    expect(await lib.requestAccess()).toBe(false);
    expect(await lib.listBetween('a', 'b')).toEqual([]);
  });
  it('maps plugin assets and reads bytes only on request', async () => {
    let reads = 0;
    const lib = new PluginMediaLibrary({
      requestPermission: async () => ({ granted: true }),
      list: async () => ({ assets: [{ id: 'a1', name: 'IMG_1.jpg', takenAt: '2027-05-15T11:00:00', lat: 38.69, lng: -9.2 }] }),
      read: async () => (reads++, { base64: btoa('abc'), mimeType: 'image/jpeg' }),
    });
    expect(await lib.requestAccess()).toBe(true);
    const [a] = await lib.listBetween('x', 'y');
    expect(a).toMatchObject({ id: 'a1', name: 'IMG_1.jpg', lat: 38.69 });
    expect(reads).toBe(0);
    const f = await a.getFile();
    expect(reads).toBe(1);
    expect(f.size).toBe(3);
    expect(f.type).toBe('image/jpeg');
  });
  it('a denied permission or a throwing plugin is just false', async () => {
    const lib = new PluginMediaLibrary({ requestPermission: async () => { throw new Error('x'); }, list: async () => ({ assets: [] }), read: async () => ({ base64: '', mimeType: '' }) });
    expect(await lib.requestAccess()).toBe(false);
  });
  it('remembers the scan per trip', () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(galleryScannedAt('t1')).toBeNull();
    markGalleryScanned('t1', '2027-05-20T00:00:00Z');
    expect(galleryScannedAt('t1')).toBe('2027-05-20T00:00:00Z');
    expect(galleryScannedAt('t2')).toBeNull();
  });
});
