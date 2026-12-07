import { describe, expect, it } from 'vitest';
import { assetUrl, fontStacks, makeProtocol, parseTileUrl, rewriteStyle } from '../src/services/ofm';

describe('OpenFreeMap protocol', () => {
  it('rewrites the style to ofm:// and keeps the credit', () => {
    const s = rewriteStyle({
      sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',
    });
    expect(s.sources!.openmaptiles.tiles).toEqual(['ofm://t/{z}/{x}/{y}']);
    expect(s.sources!.openmaptiles.attribution).toContain('OpenFreeMap');
    expect(s.glyphs).toBe('ofm://a/fonts/{fontstack}/{range}.pbf');
    expect(s.sprite).toBe('ofm://a/sprites/ofm_f384/ofm');
  });
  it('parses tile and asset urls, refusing anything else', () => {
    expect(parseTileUrl('ofm://t/14/7/9')).toEqual({ z: 14, x: 7, y: 9 });
    expect(parseTileUrl('ofm://t/x')).toBeNull();
    expect(assetUrl('ofm://a/fonts/A/0-255.pbf')).toBe('https://tiles.openfreemap.org/fonts/A/0-255.pbf');
    expect(assetUrl('ofm://a/../evil')).toBeNull();
  });
  it('reads font stacks from the layers', () => {
    expect(fontStacks({ layers: [{ layout: { 'text-font': ['Noto Sans Bold'] } }] })).toEqual(['Noto Sans Bold']);
  });
  it('offline serves only the pack and never the network', async () => {
    let fetched = 0;
    const p = makeProtocol({
      offline: () => true,
      packTile: (z) => (z === 14 ? new Uint8Array([1, 2]) : null),
      fetchFn: async () => {
        fetched++;
        return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) };
      },
    });
    const r = await p({ url: 'ofm://t/14/1/1' });
    expect(new Uint8Array(r.data as ArrayBuffer)).toEqual(new Uint8Array([1, 2]));
    await expect(p({ url: 'ofm://t/13/1/1' })).rejects.toThrow();
    expect(fetched).toBe(0);
  });
});
