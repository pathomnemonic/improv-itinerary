import { describe, it, expect } from 'vitest';
import { citySkylineHtml, texturePatternSvg } from '../src/ui/city-skyline';

describe('city texture', () => {
  it('has a pattern for every drawn texture and none for none', () => {
    for (const t of ['tile', 'cobble', 'grid', 'wave']) expect(texturePatternSvg(t)).toContain('id="city-tex-' + t + '"');
    expect(texturePatternSvg('none')).toBe('');
  });
  it('lays the pattern over the rooftops of a textured city', () => {
    const html = citySkylineHtml('Lisbon');
    expect(html).toContain('city-skyline__tex');
    expect(html).toContain('url(#city-tex-tile)');
    expect(html).toContain('aria-hidden="true"');
  });
  it('draws no texture layer for a city with none', () => {
    expect(citySkylineHtml('Bangkok')).not.toContain('city-skyline__tex');
  });
});
