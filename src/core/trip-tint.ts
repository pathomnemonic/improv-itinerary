// Trip identity tint: one accent hue per trip, so each trip feels like
// its own place without touching the palette.
//
// Pure color math only (no DOM). The hue comes from the trip's cover
// photo when there is one (dominant color of a small canvas sample), and
// from the trip id otherwise (a deterministic hash, so the same trip is
// the same color on every device). The hue is then fitted to the active
// palette: lightness is searched until the accent clears 4.5:1 against
// every ground it can sit on, so it is safe as text and as a fine line,
// not only as a fill. Light and dark palettes pull opposite ways, which
// is why the grounds are passed in rather than assumed.

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface TripTint {
  /** Accent as a hex string, at least 4.5:1 against every ground. */
  accent: string;
  /** A quiet wash of the accent over the first ground, as a solid hex. */
  accentSoft: string;
  hue: number;
}

export const MIN_TEXT_CONTRAST = 4.5;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** FNV-1a 32 bit hash, stable across devices and runs. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Deterministic hue (0 to 359) for a trip id. */
export function hueFromTripId(tripId: string): number {
  return hashString(tripId) % 360;
}

export function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l };
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
  const hh = (((h % 360) + 360) % 360) / 60;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 1) [r, g, b] = [c, x, 0];
  else if (hh < 2) [r, g, b] = [x, c, 0];
  else if (hh < 3) [r, g, b] = [0, c, x];
  else if (hh < 4) [r, g, b] = [0, x, c];
  else if (hh < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const part = (n: number): string => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return '#' + part(r) + part(g) + part(b);
}

/** Parses #rgb or #rrggbb. Returns null for anything else. */
export function parseHex(hex: string): Rgb | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let v = m[1];
  if (v.length === 3) v = v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
  return {
    r: parseInt(v.slice(0, 2), 16),
    g: parseInt(v.slice(2, 4), 16),
    b: parseInt(v.slice(4, 6), 16),
  };
}

export function relativeLuminance({ r, g, b }: Rgb): number {
  const lin = (c: number): number => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** True when a ground reads as dark (white text would beat black on it). */
export function isDarkGround(ground: Rgb): boolean {
  return relativeLuminance(ground) < 0.179;
}

/**
 * Dominant hue from RGBA pixel data (a small canvas sample, say 24 by
 * 24). Pixels vote into 24 hue buckets weighted by how colorful and how
 * mid toned they are, so a gray road or a white sky never wins over a
 * green hillside. Returns null when the sample has no real color, and
 * the caller falls back to the trip id.
 */
export function dominantHue(
  pixels: ArrayLike<number>,
): { hue: number; saturation: number } | null {
  const BUCKETS = 24;
  const weight = new Array<number>(BUCKETS).fill(0);
  const hueSum = new Array<number>(BUCKETS).fill(0);
  const satSum = new Array<number>(BUCKETS).fill(0);
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const { h, s, l } = rgbToHsl({ r: pixels[i], g: pixels[i + 1], b: pixels[i + 2] });
    if (s < 0.18 || l < 0.12 || l > 0.9) continue;
    const w = s * (1 - Math.abs(2 * l - 1));
    const b = Math.floor(h / (360 / BUCKETS)) % BUCKETS;
    weight[b] += w;
    hueSum[b] += h * w;
    satSum[b] += s * w;
  }
  let best = -1;
  let bestW = 0;
  for (let b = 0; b < BUCKETS; b++) {
    if (weight[b] > bestW) {
      bestW = weight[b];
      best = b;
    }
  }
  if (best < 0 || bestW < 0.05) return null;
  return { hue: hueSum[best] / weight[best], saturation: satSum[best] / weight[best] };
}

/**
 * Fit a hue to a set of grounds. Saturation is clamped so the accent is
 * lively but never neon, then lightness is searched (up on dark grounds,
 * down on light ones) to the first step that clears minContrast against
 * every ground. Falls back to the extreme if none clears.
 */
export function fitAccent(
  hue: number,
  saturation: number,
  grounds: Rgb[],
  minContrast: number = MIN_TEXT_CONTRAST,
): string {
  const sat = clamp(saturation, 0.45, 0.85);
  if (grounds.length === 0) return rgbToHex(hslToRgb(hue, sat, 0.65));
  const dark = grounds.every(isDarkGround);
  const worst = (l: number): number => {
    const c = hslToRgb(hue, sat, l);
    return Math.min(...grounds.map((g) => contrastRatio(c, g)));
  };
  if (dark) {
    for (let l = 0.55; l <= 0.92; l += 0.01) {
      if (worst(l) >= minContrast) return rgbToHex(hslToRgb(hue, sat, l));
    }
    return rgbToHex(hslToRgb(hue, sat, 0.92));
  }
  for (let l = 0.45; l >= 0.12; l -= 0.01) {
    if (worst(l) >= minContrast) return rgbToHex(hslToRgb(hue, sat, l));
  }
  return rgbToHex(hslToRgb(hue, sat, 0.12));
}

/** Blend a over b at the given opacity of a. */
export function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  return {
    r: Math.round(a.r * amount + b.r * (1 - amount)),
    g: Math.round(a.g * amount + b.g * (1 - amount)),
    b: Math.round(a.b * amount + b.b * (1 - amount)),
  };
}

export interface TintInput {
  tripId: string;
  /** RGBA pixels from a cover photo sample, when there is one. */
  coverPixels?: ArrayLike<number> | null;
  /** The active palette's ground colors (paper, surface, deep), as hex. */
  grounds: string[];
}

/**
 * The trip's tint for the active palette: cover photo first, trip id
 * second. Unparseable grounds are ignored; with none left the accent
 * is fitted without a contrast search.
 */
export function tripTint(input: TintInput): TripTint {
  const grounds = input.grounds.map(parseHex).filter((g): g is Rgb => g !== null);
  const fromPhoto = input.coverPixels ? dominantHue(input.coverPixels) : null;
  const hue = fromPhoto ? fromPhoto.hue : hueFromTripId(input.tripId);
  const sat = fromPhoto ? fromPhoto.saturation : 0.62;
  const accent = fitAccent(hue, sat, grounds);
  const base = grounds[0] ?? { r: 14, g: 50, b: 61 };
  const accentSoft = rgbToHex(mix(parseHex(accent) as Rgb, base, 0.16));
  return { accent, accentSoft, hue: Math.round(hue) % 360 };
}

/** CSS custom properties for the tint, ready for style.setProperty. */
export function tintCssVars(tint: TripTint): Record<string, string> {
  return { '--trip-accent': tint.accent, '--trip-accent-soft': tint.accentSoft };
}
