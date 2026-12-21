import { describe, expect, it } from 'vitest';
import { hash32, IDENTITY_HUES, IDENTITY_PATTERNS, monogramFor, tripIdentity } from '../src/core/trip-identity';

const trip = (id: string, dest: string[] = ['Lisbon'], title = 'T') => ({ id, title, destinations: dest });

describe('trip identity', () => {
  it('is the same every time for the same trip', () => {
    expect(tripIdentity(trip('trip-1'))).toEqual(tripIdentity(trip('trip-1')));
  });
  it('spreads trips over the colours and patterns', () => {
    const ids = Array.from({ length: 200 }, (_, i) => tripIdentity(trip('t-' + i * 7919)));
    expect(new Set(ids.map((i) => i.hue)).size).toBeGreaterThanOrEqual(IDENTITY_HUES.length - 2);
    expect(new Set(ids.map((i) => i.pattern)).size).toBe(IDENTITY_PATTERNS.length);
  });
  it('always keeps a second hue apart from the first', () => {
    for (let i = 0; i < 100; i++) {
      const id = tripIdentity(trip('x' + i));
      const d = Math.abs(id.hue2 - id.hue);
      expect(Math.min(d, 360 - d)).toBeGreaterThanOrEqual(29);
    }
  });
  it('makes a monogram from the first destination', () => {
    expect(monogramFor('Lisbon')).toBe('LIS');
    expect(monogramFor('New York')).toBe('NY');
    expect(monogramFor('Rio de Janeiro')).toBe('RDJ');
    expect(monogramFor('Zürich')).toBe('ZUR');
    expect(monogramFor('  ')).toBe('\u2022');
    expect(tripIdentity(trip('a', [], 'Spring break')).monogram).toBe('SB');
  });
  it('hashes deterministically', () => {
    expect(hash32('abc')).toBe(hash32('abc'));
    expect(hash32('abc')).not.toBe(hash32('abd'));
  });
});
