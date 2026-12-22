// A trip with no cover photo still gets its own face: a colour, a pattern and a monogram, all
// worked out from the trip's id and first destination, so the same trip always looks the same and
// two trips rarely look alike. Nothing is stored; nothing here is a model field.
import type { Trip } from './types';

/** Deep enough that white text on them passes contrast. */
export const IDENTITY_HUES = [8, 24, 42, 96, 150, 182, 205, 232, 268, 312, 340] as const;
export const IDENTITY_PATTERNS = ['stripes', 'dots', 'waves', 'grid', 'rays', 'checks'] as const;
export type IdentityPattern = (typeof IDENTITY_PATTERNS)[number];

export interface TripIdentity {
  hue: number;
  /** A second hue 30 to 50 degrees on, for the gradient. */
  hue2: number;
  pattern: IdentityPattern;
  /** Two or three capitals from the first destination (or the title). */
  monogram: string;
}

/** FNV-1a: small, stable, no dependency. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function monogramFor(name: string): string {
  const words = name.normalize('NFKD').replace(/[^\p{L}\s]/gu, '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '\u2022';
  if (words.length === 1) return words[0]!.slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]!).join('').toUpperCase();
}

export function tripIdentity(trip: Pick<Trip, 'id' | 'title' | 'destinations'>): TripIdentity {
  const h = hash32(trip.id);
  const hue = IDENTITY_HUES[h % IDENTITY_HUES.length]!;
  const shift = 30 + ((h >>> 8) % 21);
  return {
    hue,
    hue2: (hue + shift) % 360,
    pattern: IDENTITY_PATTERNS[(h >>> 16) % IDENTITY_PATTERNS.length]!,
    monogram: monogramFor(trip.destinations[0] ?? trip.title),
  };
}
