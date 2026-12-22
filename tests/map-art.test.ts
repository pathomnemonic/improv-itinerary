import { describe, expect, it } from 'vitest';
import { applyMapArt, MAP_ARTS, normalizeMapArt } from '../src/core/map-art';
import { DEFAULT_PREFS, normalizePrefs } from '../src/core/prefs';

const style = {
  version: 8,
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#fff' } },
    { id: 'water', type: 'fill', paint: { 'fill-color': '#00f', 'fill-pattern': 'x' } },
    { id: 'park', type: 'fill', paint: { 'fill-color': '#0f0' } },
    { id: 'building', type: 'fill', paint: { 'fill-color': '#999' } },
    { id: 'road_primary', type: 'line', paint: { 'line-color': '#f00' } },
    { id: 'railway', type: 'line', paint: {} },
    { id: 'label_city', type: 'symbol', paint: { 'text-color': '#000' } },
    { id: 'hill', type: 'hillshade', paint: { 'hillshade-exaggeration': 1 } },
  ],
};

describe('map art', () => {
  it('standard returns the style untouched', () => {
    expect(applyMapArt(style, 'standard')).toBe(style);
  });
  it('recolours by role without mutating the input', () => {
    const snap = JSON.stringify(style);
    const out = applyMapArt(style, 'blueprint');
    expect(JSON.stringify(style)).toBe(snap);
    const by = (id: string) => out.layers.find((l) => l.id === id)!.paint as Record<string, unknown>;
    expect(by('background')['background-color']).toBe('#12365e');
    expect(by('water')['fill-color']).toBe('#0b2547');
    expect(by('water')['fill-pattern']).toBeUndefined();
    expect(by('park')['fill-color']).not.toBe(by('building')['fill-color']);
    expect(by('railway')['line-color']).not.toBe(by('road_primary')['line-color']);
    expect(by('label_city')['text-color']).toBe('#d6ebfb');
    expect(by('hill')['hillshade-exaggeration']).toBe(1);
  });
  it('every art differs from every other', () => {
    const bg = MAP_ARTS.map((a) => JSON.stringify(applyMapArt(style, a)));
    expect(new Set(bg).size).toBe(MAP_ARTS.length);
  });
  it('pref normalises unknown values to standard', () => {
    expect(normalizeMapArt('neon')).toBe('standard');
    expect(normalizePrefs({ mapArt: 'sketch' }).mapArt).toBe('sketch');
    expect(DEFAULT_PREFS.mapArt).toBe('standard');
  });
});
