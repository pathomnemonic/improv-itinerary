import { describe, expect, it } from 'vitest';
import { escapeIconHtmlText, legLabelHtml, pinIconHtml, type DayMapPin } from '../src/ui/day-map';

// The Leaflet adapter hands its icon markup to Leaflet as an html
// string, which Leaflet sets as innerHTML: the one string markup
// seam in the UI. Every value interpolated into it is escaped at
// the seam (pass 3, slice 11), whatever its source, so a value that
// ever carries user text cannot become markup.

function pin(overrides: Partial<DayMapPin> = {}): DayMapPin {
  return {
    itemId: 'item_1',
    number: 3,
    title: 'A fictional stop',
    coords: { lat: 38.7, lng: -9.2 },
    fixed: false,
    selected: false,
    ...overrides,
  };
}

describe('day map icon html escaping (pass 3, slice 11)', () => {
  it('escapes markup characters in a leg label', () => {
    const html = legLabelHtml('1.2 km · <img src=x onerror=alert(1)>');
    expect(html).toBe(
      '<span class="day-map-leg-label">1.2 km · &lt;img src=x onerror=alert(1)&gt;</span>',
    );
    expect(html).not.toContain('<img');
  });

  it('leaves an ordinary formatted label untouched', () => {
    expect(legLabelHtml('850 m · 12 min')).toBe(
      '<span class="day-map-leg-label">850 m · 12 min</span>',
    );
  });

  it('escapes ampersands and quotes too', () => {
    expect(escapeIconHtmlText('a & "b"')).toBe('a &amp; &quot;b&quot;');
  });

  it('renders the pin number and state classes as before', () => {
    expect(pinIconHtml(pin())).toBe('<span class="day-map-pin">3</span>');
    expect(pinIconHtml(pin({ fixed: true, selected: true }))).toBe(
      '<span class="day-map-pin day-map-pin--fixed day-map-pin--selected">3</span>',
    );
  });
});
