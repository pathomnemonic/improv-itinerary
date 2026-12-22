import { describe, expect, it } from 'vitest';
import type { PhotoLibraryPort, PickedPhoto } from '../src/services/media-library';
import { PluginPhotoLibrary, MEDIA_SCAN_LIMIT } from '../src/services/media-library';

// A fake plugin port for testing. Simulates the TripMediaLibrary native plugin
// with a pick method and a list method, using fictional data.
function fakePicker(library: { id: string; name?: string; takenAt?: string; lat?: number; lng?: number }[]) {
  let listCalls: { from: string; to: string; limit: number }[] = [];
  return {
    port: {
      requestPermission: async () => ({ granted: true }),
      list: async (opts: { from: string; to: string; limit: number }) => {
        listCalls.push(opts);
        return { assets: library.slice(0, opts.limit) };
      },
      read: async (opts: { id: string }) => {
        const a = library.find((x) => x.id === opts.id);
        return { base64: btoa(a?.name ?? 'photo'), mimeType: 'image/jpeg' };
      },
      pick: async (opts: { multiple: boolean }) => {
        if (opts.multiple) return { assets: library };
        return { assets: library.slice(0, 1) };
      },
    },
    getListCalls: () => listCalls,
  };
}

function cancellingPicker() {
  return {
    requestPermission: async () => ({ granted: true }),
    list: async () => ({ assets: [] }),
    read: async () => ({ base64: '', mimeType: 'image/jpeg' }),
    pick: async () => ({ assets: [] }),
  };
}

// ---------------------------------------------------------------------------
// G1 (PhotoLibraryPort shape). Negative control: at head 061d759f none of
// PhotoLibraryPort or PickedPhoto exists anywhere in the tree.
// ---------------------------------------------------------------------------

describe('G1: PhotoLibraryPort interface shape', () => {
  it('PluginPhotoLibrary satisfies PhotoLibraryPort', () => {
    const svc: PhotoLibraryPort = new PluginPhotoLibrary(cancellingPicker());
    expect(svc.pick).toBeTypeOf('function');
    expect(svc.recent).toBeTypeOf('function');
  });
});

// ---------------------------------------------------------------------------
// G6. PhotoLibraryPort pick: against a fake picker, multiple false returns
// at most one photo and multiple true returns the chosen set; cancelling
// returns an empty array; getBlob returns the picked bytes.
// ---------------------------------------------------------------------------

describe('G6: PhotoLibraryPort pick', () => {
  const library = [
    { id: 'p1', name: 'IMG_0001.jpg', takenAt: '2027-06-10T09:00:00', lat: 48.86, lng: 2.35 },
    { id: 'p2', name: 'IMG_0002.jpg', takenAt: '2027-06-10T10:00:00', lat: 48.87, lng: 2.36 },
    { id: 'p3', name: 'IMG_0003.jpg', takenAt: '2027-06-10T11:00:00' },
  ];

  it('multiple false returns at most one photo', async () => {
    const { port } = fakePicker(library);
    const svc = new PluginPhotoLibrary(port);
    const result = await svc.pick({ multiple: false });
    expect(result.length).toBeLessThanOrEqual(1);
    expect(result.length).toBe(1);
    expect(result[0].id).toBe('p1');
  });

  it('multiple true returns the chosen set', async () => {
    const { port } = fakePicker(library);
    const svc = new PluginPhotoLibrary(port);
    const result = await svc.pick({ multiple: true });
    expect(result.length).toBe(3);
    expect(result.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
  });

  it('cancelling returns an empty array', async () => {
    const svc = new PluginPhotoLibrary(cancellingPicker());
    const result = await svc.pick({ multiple: true });
    expect(result).toEqual([]);
  });

  it('getBlob returns the picked bytes', async () => {
    const { port } = fakePicker(library);
    const svc = new PluginPhotoLibrary(port);
    const [photo] = await svc.pick({ multiple: false });
    const blob = await photo.getBlob();
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(0);
  });

  it('PickedPhoto carries takenAtISO, lat, and lon from the plugin', async () => {
    const { port } = fakePicker(library);
    const svc = new PluginPhotoLibrary(port);
    const [photo] = await svc.pick({ multiple: false });
    expect(photo.takenAtISO).toBe('2027-06-10T09:00:00');
    expect(photo.lat).toBe(48.86);
    // The plugin uses lng; PickedPhoto exposes lon.
    expect(photo.lon).toBe(2.35);
  });
});

// ---------------------------------------------------------------------------
// G7. PhotoLibraryPort recent: the plugin list call receives the sinceISO
// bound and a limit no larger than the caller's limit and never above
// MEDIA_SCAN_LIMIT; a caller limit of 5 over a fake library of 400 returns
// exactly 5; no list call is ever made without a lower bound.
// ---------------------------------------------------------------------------

describe('G7: PhotoLibraryPort recent', () => {
  // Build a fake library of 400 photos.
  const bigLibrary = Array.from({ length: 400 }, (_, i) => ({
    id: `photo-${i}`,
    name: `IMG_${String(i).padStart(4, '0')}.jpg`,
    takenAt: `2027-06-${String(10 + Math.floor(i / 50)).padStart(2, '0')}T${String(8 + (i % 12)).padStart(2, '0')}:00:00`,
  }));

  it('passes sinceISO as the from bound', async () => {
    const { port, getListCalls } = fakePicker(bigLibrary);
    const svc = new PluginPhotoLibrary(port);
    await svc.recent({ sinceISO: '2027-06-10T00:00:00', limit: 10 });
    const calls = getListCalls();
    expect(calls.length).toBe(1);
    expect(calls[0].from).toBe('2027-06-10T00:00:00');
  });

  it('limit passed to plugin is no larger than the caller limit and never above MEDIA_SCAN_LIMIT', async () => {
    const { port, getListCalls } = fakePicker(bigLibrary);
    const svc = new PluginPhotoLibrary(port);
    await svc.recent({ sinceISO: '2027-06-10T00:00:00', limit: 5 });
    const calls = getListCalls();
    expect(calls[0].limit).toBeLessThanOrEqual(5);
    expect(calls[0].limit).toBeLessThanOrEqual(MEDIA_SCAN_LIMIT);
  });

  it('a caller limit of 5 over a fake library of 400 returns exactly 5', async () => {
    const { port } = fakePicker(bigLibrary);
    const svc = new PluginPhotoLibrary(port);
    const result = await svc.recent({ sinceISO: '2027-06-10T00:00:00', limit: 5 });
    expect(result.length).toBe(5);
  });

  it('no list call is ever made without a lower bound', async () => {
    const { port, getListCalls } = fakePicker(bigLibrary);
    const svc = new PluginPhotoLibrary(port);
    // The interface requires sinceISO, so every call has a lower bound.
    await svc.recent({ sinceISO: '2027-01-01T00:00:00', limit: 3 });
    const calls = getListCalls();
    for (const call of calls) {
      expect(call.from).toBeTruthy();
      expect(call.from.length).toBeGreaterThan(0);
    }
  });

  it('recent returns newest first', async () => {
    const smallLibrary = [
      { id: 'old', takenAt: '2027-06-10T08:00:00' },
      { id: 'mid', takenAt: '2027-06-10T12:00:00' },
      { id: 'new', takenAt: '2027-06-10T18:00:00' },
    ];
    const { port } = fakePicker(smallLibrary);
    const svc = new PluginPhotoLibrary(port);
    const result = await svc.recent({ sinceISO: '2027-06-10T00:00:00', limit: 10 });
    // The plugin returns ascending (oldest first); recent() reverses.
    expect(result[0].id).toBe('new');
    expect(result[result.length - 1].id).toBe('old');
  });

  it('without a plugin, recent returns an empty array', async () => {
    const svc = new PluginPhotoLibrary();
    const result = await svc.recent({ sinceISO: '2027-01-01T00:00:00', limit: 5 });
    expect(result).toEqual([]);
  });
});
