import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  dominantHue,
  fitAccent,
  hashString,
  hslToRgb,
  hueFromTripId,
  parseHex,
  rgbToHex,
  rgbToHsl,
  tintCssVars,
  tripTint,
  type Rgb,
} from '../src/core/trip-tint';

const DARK = ['#0e323d', '#123a46', '#0b2831'];
const LIGHT = ['#faeed9', '#f7e9d0', '#f2e1c2'];
const rgb = (h: string): Rgb => parseHex(h) as Rgb;

function sample(color: Rgb, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(color.r, color.g, color.b, 255);
  return out;
}

describe('hashing', () => {
  it('is deterministic and in range', () => {
    expect(hueFromTripId('trip-alpha')).toBe(hueFromTripId('trip-alpha'));
    for (const id of ['a', 'b', 'trip-1', 'zzzz', '']) {
      const h = hueFromTripId(id);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(360);
    }
    expect(hashString('a')).not.toBe(hashString('b'));
  });
});

describe('color math', () => {
  it('round trips hsl and rgb closely', () => {
    const c = { r: 200, g: 80, b: 40 };
    const { h, s, l } = rgbToHsl(c);
    const back = hslToRgb(h, s, l);
    expect(Math.abs(back.r - c.r)).toBeLessThanOrEqual(1);
    expect(Math.abs(back.g - c.g)).toBeLessThanOrEqual(1);
    expect(Math.abs(back.b - c.b)).toBeLessThanOrEqual(1);
  });
  it('parses short and long hex, rejects junk', () => {
    expect(parseHex('#fff')).toEqual({ r: 255, g: 255, b: 255 });
    expect(rgbToHex(rgb('#0e323d'))).toBe('#0e323d');
    expect(parseHex('teal')).toBeNull();
  });
  it('contrast of black on white is 21', () => {
    expect(contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 })).toBeCloseTo(21, 0);
  });
});

describe('dominantHue', () => {
  it('finds green in a green sample with gray noise', () => {
    const px = [...sample({ r: 60, g: 160, b: 70 }, 40), ...sample({ r: 128, g: 128, b: 128 }, 200)];
    const d = dominantHue(px);
    expect(d).not.toBeNull();
    expect(d!.hue).toBeGreaterThan(100);
    expect(d!.hue).toBeLessThan(140);
  });
  it('returns null for a gray or empty sample', () => {
    expect(dominantHue(sample({ r: 120, g: 120, b: 120 }, 50))).toBeNull();
    expect(dominantHue([])).toBeNull();
  });
  it('ignores transparent pixels', () => {
    expect(dominantHue([200, 40, 40, 0, 200, 40, 40, 0])).toBeNull();
  });
});

describe('fitAccent', () => {
  it('clears 4.5 against every dark ground for every hue', () => {
    for (let h = 0; h < 360; h += 10) {
      const a = rgb(fitAccent(h, 0.7, DARK.map(rgb)));
      for (const g of DARK) expect(contrastRatio(a, rgb(g))).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('clears 4.5 against every light ground for every hue', () => {
    for (let h = 0; h < 360; h += 10) {
      const a = rgb(fitAccent(h, 0.7, LIGHT.map(rgb)));
      for (const g of LIGHT) expect(contrastRatio(a, rgb(g))).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('goes lighter on dark grounds and darker on light grounds', () => {
    const onDark = rgbToHsl(rgb(fitAccent(210, 0.7, DARK.map(rgb)))).l;
    const onLight = rgbToHsl(rgb(fitAccent(210, 0.7, LIGHT.map(rgb)))).l;
    expect(onDark).toBeGreaterThan(onLight);
  });
  it('clamps wild saturation', () => {
    const a = rgbToHsl(rgb(fitAccent(30, 1, DARK.map(rgb))));
    expect(a.s).toBeLessThanOrEqual(0.95);
  });
});

describe('tripTint', () => {
  it('is deterministic per trip id and differs between trips', () => {
    const a = tripTint({ tripId: 'trip-a', grounds: DARK });
    expect(tripTint({ tripId: 'trip-a', grounds: DARK })).toEqual(a);
    const hues = new Set(
      ['t1', 't2', 't3', 't4', 't5'].map((id) => tripTint({ tripId: id, grounds: DARK }).hue),
    );
    expect(hues.size).toBeGreaterThan(2);
  });
  it('prefers the cover photo over the id', () => {
    const t = tripTint({
      tripId: 'trip-a',
      grounds: DARK,
      coverPixels: sample({ r: 40, g: 90, b: 200 }, 60),
    });
    expect(t.hue).toBeGreaterThan(205);
    expect(t.hue).toBeLessThan(235);
  });
  it('falls back to the id when the photo has no color', () => {
    const plain = tripTint({ tripId: 'trip-a', grounds: DARK });
    const gray = tripTint({
      tripId: 'trip-a',
      grounds: DARK,
      coverPixels: sample({ r: 100, g: 100, b: 100 }, 30),
    });
    expect(gray).toEqual(plain);
  });
  it('soft tint is a quiet wash close to the ground', () => {
    const t = tripTint({ tripId: 'trip-a', grounds: DARK });
    expect(contrastRatio(rgb(t.accentSoft), rgb(DARK[0]))).toBeLessThan(1.6);
  });
  it('survives bad grounds', () => {
    const t = tripTint({ tripId: 'x', grounds: ['nope'] });
    expect(t.accent).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('exposes the two custom properties', () => {
    expect(Object.keys(tintCssVars(tripTint({ tripId: 'x', grounds: DARK }))).sort()).toEqual([
      '--trip-accent',
      '--trip-accent-soft',
    ]);
  });
});
