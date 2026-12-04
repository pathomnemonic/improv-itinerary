import { describe, expect, it } from 'vitest';
import { offlineTileCount, offlineTileUrl, setOfflineTilesFromPack } from '../src/ui/offline-tiles';

describe('map tiles served from an offline pack', () => {
  it('serves stored tiles as data URLs and nothing else', () => {
    setOfflineTilesFromPack({ storedTiles: [{ z: 14, x: 7, y: 9, dataBase64: 'QUJD' }, { z: 14, x: 8, y: 9, dataBase64: '' }] });
    expect(offlineTileCount()).toBe(1);
    expect(offlineTileUrl(14, 7, 9)).toBe('data:image/png;base64,QUJD');
    expect(offlineTileUrl(14, 8, 9)).toBeNull();
    expect(offlineTileUrl(15, 7, 9)).toBeNull();
    setOfflineTilesFromPack(null);
    expect(offlineTileCount()).toBe(0);
  });
});
