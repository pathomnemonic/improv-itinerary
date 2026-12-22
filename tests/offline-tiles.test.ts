import { afterEach, describe, expect, it, vi } from 'vitest';
import { offlineTileBytes, offlineTileCount, offlineTileUrl, setOfflineTilesFromPack } from '../src/ui/offline-tiles';

describe('map tiles served from an offline pack', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('serves the stored tiles while the device reports it is offline', () => {
    vi.stubGlobal('navigator', { onLine: false });
    setOfflineTilesFromPack({ storedTiles: [{ z: 3, x: 1, y: 2, dataBase64: 'QUJD' }] });
    expect(navigator.onLine).toBe(false);
    expect(offlineTileUrl(3, 1, 2)).toBe('pack:3/1/2');
    expect(Array.from(offlineTileBytes(3, 1, 2) ?? [])).toEqual([65, 66, 67]);
    setOfflineTilesFromPack(null);
  });
  it('serves stored tile bytes and nothing else', () => {
    setOfflineTilesFromPack({ storedTiles: [{ z: 14, x: 7, y: 9, dataBase64: 'QUJD' }, { z: 14, x: 8, y: 9, dataBase64: '' }] });
    expect(offlineTileCount()).toBe(1);
    expect(offlineTileUrl(14, 7, 9)).toBe('pack:14/7/9');
    expect(Array.from(offlineTileBytes(14, 7, 9) ?? [])).toEqual([65, 66, 67]);
    expect(offlineTileBytes(14, 8, 9)).toBeNull();
    expect(offlineTileUrl(14, 8, 9)).toBeNull();
    expect(offlineTileUrl(15, 7, 9)).toBeNull();
    setOfflineTilesFromPack(null);
    expect(offlineTileCount()).toBe(0);
  });
});
