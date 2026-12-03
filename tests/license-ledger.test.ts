// The shipped album license ledger (src/data/license-ledger.ts). These
// tests pin the ledger's contract, not the network: every entry must
// carry the license and author credit recorded on its Wikimedia
// Commons file page, point at the Commons file page as its source, use
// a stable upload.wikimedia.org image URL, and name a place the
// builder catalog actually covers, so a ledger place can match the
// places the album derives for a trip's days.

import { describe, it, expect } from 'vitest';
import { LICENSE_LEDGER, PLACE_PHOTO_LEDGER } from '../src/data/license-ledger';
import { PLACE_CANDIDATES } from '../src/data/places';

const catalogCities = new Set(PLACE_CANDIDATES.map((c) => c.city));

const OPEN_LICENSE = /^(CC BY( \d\.\d)?|CC BY-SA( \d\.\d)?|CC0|Public domain)$/;

describe('LICENSE_LEDGER', () => {
  it('covers every catalog city exactly once', () => {
    expect(catalogCities.size).toBe(26);
    const places = LICENSE_LEDGER.map((e) => e.place);
    expect(new Set(places).size).toBe(places.length);
    for (const city of catalogCities) {
      expect(places).toContain(city);
    }
  });

  it('records a license, an author credit, and a Commons source page for every entry', () => {
    for (const entry of LICENSE_LEDGER) {
      expect(entry.license.trim()).not.toBe('');
      expect(entry.license).toMatch(OPEN_LICENSE);
      expect(entry.credit.trim()).not.toBe('');
      expect(entry.sourceUrl).toMatch(
        /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/,
      );
    }
  });

  it('uses stable upload.wikimedia.org image URLs', () => {
    for (const entry of LICENSE_LEDGER) {
      expect(entry.imageRef).toMatch(/^https:\/\/upload\.wikimedia\.org\//);
      expect(entry.imageRef).not.toContain('?');
    }
  });

  it('names only places in the builder catalog', () => {
    for (const entry of LICENSE_LEDGER) {
      expect(catalogCities.has(entry.place)).toBe(true);
    }
  });
});

describe('PLACE_PHOTO_LEDGER', () => {
  it('records a license, an author credit, and a Commons source page for every entry', () => {
    for (const entry of PLACE_PHOTO_LEDGER) {
      expect(entry.license.trim()).not.toBe('');
      expect(entry.license).toMatch(OPEN_LICENSE);
      expect(entry.credit.trim()).not.toBe('');
      expect(entry.sourceUrl).toMatch(
        /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/,
      );
    }
  });

  it('uses stable upload.wikimedia.org image URLs', () => {
    for (const entry of PLACE_PHOTO_LEDGER) {
      expect(entry.imageRef).toMatch(/^https:\/\/upload\.wikimedia\.org\//);
      expect(entry.imageRef).not.toContain('?');
    }
  });

  it('gives every entry a distinct place and at least one lowercase title needle', () => {
    const places = PLACE_PHOTO_LEDGER.map((e) => e.place);
    expect(new Set(places).size).toBe(places.length);
    for (const entry of PLACE_PHOTO_LEDGER) {
      expect(entry.match.length).toBeGreaterThan(0);
      for (const needle of entry.match) {
        expect(needle).toBe(needle.toLowerCase());
        expect(needle.trim()).not.toBe('');
      }
    }
  });
});
