import { describe, it, expect } from 'vitest';
import { CITY_MARKS, cityMarkFor, type CityTexture } from '../src/data/city-marks';
import { cityKey } from '../src/core/trails';

// At head ed4b49e5 neither src/data/city-marks.ts nor tests/city-marks.test.ts exists,
// so every test here fails by absence on the code at that head.

const VALID_TEXTURES: readonly CityTexture[] = ['tile', 'waves', 'grid', 'brick', 'dunes', 'none'];

// Path charset: only the absolute commands M L C Q Z, digits, minus, dot and space.
// No commas are used in the authored paths.
const PATH_CHARSET = /^[MLCQZ0-9\-. ]+$/;

// Parse all numeric coordinates out of a path string for viewBox validation.
// The authored paths glue each command letter to its first number ("M2 38 L14 28"),
// so tokenise by scanning for command letters and numbers rather than splitting on
// spaces. (Settlement repair: as delivered this parser split on whitespace, found no
// standalone command tokens, and returned zero coordinates for every path.)
function parseCoordinates(path: string): { x: number; y: number }[] {
  const coords: { x: number; y: number }[] = [];
  const tokens = path.match(/[MLCQZ]|-?\d+(?:\.\d+)?/g) ?? [];
  const PARAMS: Record<string, number> = { M: 2, L: 2, C: 6, Q: 4, Z: 0 };
  let i = 0;
  while (i < tokens.length) {
    const n = PARAMS[tokens[i]];
    if (n === undefined) throw new Error(`unexpected token ${tokens[i]} in path`);
    for (let p = 0; p < n; p += 2) {
      coords.push({ x: Number(tokens[i + 1 + p]), y: Number(tokens[i + 2 + p]) });
    }
    i += 1 + n;
  }
  return coords;
}

describe('city-marks', () => {
  it('has at least 27 entries (the airport cities)', () => {
    expect(CITY_MARKS.length).toBeGreaterThanOrEqual(27);
  });

  it('every key is unique', () => {
    const keys = CITY_MARKS.map((m) => m.key);
    const unique = new Set(keys);
    expect(unique.size).toBe(keys.length);
  });

  it('every key resolves through cityKey', () => {
    for (const mark of CITY_MARKS) {
      // The stored key, when passed through cityKey and accent stripped, equals itself.
      const folded = cityKey(mark.key)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      expect(folded).toBe(mark.key);
    }
  });

  it('every path uses only the allowed charset', () => {
    for (const mark of CITY_MARKS) {
      expect(mark.path).toMatch(PATH_CHARSET);
    }
  });

  it('every path is under 600 characters', () => {
    for (const mark of CITY_MARKS) {
      expect(mark.path.length).toBeLessThan(600);
    }
  });

  it('every coordinate in every path lies inside the 0 0 120 40 viewBox', () => {
    for (const mark of CITY_MARKS) {
      const coords = parseCoordinates(mark.path);
      expect(coords.length).toBeGreaterThan(0);
      for (const { x, y } of coords) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(120);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(40);
      }
    }
  });

  it('every hue is an integer from 0 to 359', () => {
    for (const mark of CITY_MARKS) {
      for (const hue of mark.hues) {
        expect(Number.isInteger(hue)).toBe(true);
        expect(hue).toBeGreaterThanOrEqual(0);
        expect(hue).toBeLessThanOrEqual(359);
      }
    }
  });

  it('every texture is in the allowed list', () => {
    for (const mark of CITY_MARKS) {
      expect(VALID_TEXTURES).toContain(mark.texture);
    }
  });

  describe('cityMarkFor', () => {
    it('finds a city by its plain name', () => {
      const lisbon = cityMarkFor('Lisbon');
      expect(lisbon).not.toBeNull();
      expect(lisbon!.key).toBe('lisbon');
    });

    it('finds a city with different casing', () => {
      const london = cityMarkFor('LONDON');
      expect(london).not.toBeNull();
      expect(london!.key).toBe('london');
    });

    it('finds a city with accent folding (Bogotá to bogota)', () => {
      const bogota = cityMarkFor('Bogotá');
      expect(bogota).not.toBeNull();
      expect(bogota!.key).toBe('bogota');
    });

    it('returns null for an unknown city', () => {
      expect(cityMarkFor('Xanadu')).toBeNull();
      expect(cityMarkFor('')).toBeNull();
    });

    it('handles leading and trailing whitespace', () => {
      const paris = cityMarkFor('  Paris  ');
      expect(paris).not.toBeNull();
      expect(paris!.key).toBe('paris');
    });
  });

  // Additional coverage beyond the spec floor.

  it('every note is non empty', () => {
    for (const mark of CITY_MARKS) {
      expect(mark.note.length).toBeGreaterThan(0);
    }
  });

  it('the 27 airport cities are all present', () => {
    const airportCities = [
      'Lisbon', 'Porto', 'London', 'Paris', 'Amsterdam', 'Frankfurt', 'Munich',
      'Rome', 'Barcelona', 'Madrid', 'Tokyo', 'Osaka', 'Seoul', 'Bangkok',
      'Singapore', 'New York', 'Chicago', 'Istanbul', 'Dubai', 'Sydney',
      'Stockholm', 'Oslo', 'Copenhagen', 'Dublin', 'Athens', 'Vienna', 'Zurich',
    ];
    for (const city of airportCities) {
      expect(cityMarkFor(city)).not.toBeNull();
    }
  });

  it('sample trip cities are present', () => {
    const sampleCities = [
      'Seville', 'Mexico City', 'Bogotá', 'Kyoto', 'Sintra',
      'Lima', 'Cusco', 'Arequipa', 'Puno', 'La Paz', 'Sucre',
      'Cuenca', 'Quito', 'Guayaquil', 'Panama City', 'Denver', 'Trujillo', 'Potosi',
    ];
    for (const city of sampleCities) {
      expect(cityMarkFor(city)).not.toBeNull();
    }
  });
});
