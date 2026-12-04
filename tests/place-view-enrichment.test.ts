// Place view enrichment (feat/discovery-enrichment): the enriched
// facts and the similar places row on the place detail. Absence is
// invisible: with no enrichment the view data is exactly what it
// was before enrichment existed, which the first test pins.

import { describe, expect, it } from 'vitest';
import { buildPlaceViewData, mount } from '../src/ui/place-view';
import { similarPlaces } from '../src/core/discover';
import { candidatesForCity } from '../src/data/places';
import type { PlaceEnrichment } from '../src/core/place-enrichment';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

const belem = candidatesForCity('Lisbon').find((c) => c.id === 'lis-belem-tower');
if (!belem) throw new Error('catalog fixture missing');

const ENRICHMENT: PlaceEnrichment = {
  candidateId: 'lis-belem-tower',
  description: 'Fortified tower in Lisbon, a UNESCO World Heritage Site.',
  imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Belem_Tower.jpg?width=1280',
  imagePageUrl: 'https://commons.wikimedia.org/wiki/File:Belem_Tower.jpg',
  website: 'https://example.test/belem',
  wikipediaUrl: 'https://en.wikipedia.org/wiki/Bel%C3%A9m_Tower',
  wikidataId: 'Q000001',
  sources: ['osm', 'wikidata'],
  fetchedAtISO: '2026-12-02T00:00:00Z',
};

describe('buildPlaceViewData with enrichment', () => {
  it('without enrichment, every new field is empty (absence is invisible)', () => {
    const data = buildPlaceViewData({ name: 'Belém Tower', address: 'Av. Brasília, Lisbon' });
    expect(data.description).toBeNull();
    expect(data.website).toBeNull();
    expect(data.wikipediaUrl).toBeNull();
    expect(data.imagePageUrl).toBeNull();
    expect(data.similarNames).toEqual([]);
    expect(data.photoUrl).toBeNull();
  });

  it('carries the description, links, Commons photo, and similar names', () => {
    const data = buildPlaceViewData({
      name: 'Belém Tower',
      address: 'Av. Brasília, Lisbon',
      enrichment: ENRICHMENT,
      similar: similarPlaces(belem),
    });
    expect(data.description).toContain('UNESCO');
    expect(data.website).toBe('https://example.test/belem');
    expect(data.wikipediaUrl).toContain('en.wikipedia.org');
    expect(data.photoUrl).toContain('Special:FilePath');
    expect(data.imagePageUrl).toContain('File:Belem_Tower.jpg');
    expect(data.similarNames.length).toBeGreaterThan(0);
    expect(data.similarNames).not.toContain('Belém Tower');
  });

  it('never lets enrichment facts ride an untrusted weak match', () => {
    // The item carries its own gloss and its title only weakly
    // contains a catalog name, with no city to corroborate: the
    // same gate that withholds popularity withholds enrichment.
    const data = buildPlaceViewData({
      name: 'Lunch near the tower place',
      address: '',
      gloss: 'My own words about lunch.',
      enrichment: ENRICHMENT,
    });
    expect(data.description).toBeNull();
    expect(data.website).toBeNull();
    expect(data.photoUrl).toBeNull();
  });

  it('uses enrichment hours where the catalog has none, behind the same gate', () => {
    const today = new Date();
    const iso =
      today.getFullYear() +
      '-' +
      String(today.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(today.getDate()).padStart(2, '0');
    const candidate = candidatesForCity('Lisbon').find((c) => !c.openingHours);
    if (!candidate) throw new Error('expected a Lisbon candidate without catalog hours');
    const data = buildPlaceViewData({
      name: candidate.name,
      address: '',
      dateIso: iso,
      city: 'Lisbon',
      enrichment: {
        candidateId: candidate.id,
        openingHours: 'Mo-Su 00:00-24:00',
        sources: ['osm'],
        fetchedAtISO: '2026-12-02T00:00:00Z',
      },
      now: today,
    });
    expect(data.hours).not.toBeNull();
  });
});

describe('place view rendering with enrichment', () => {
  it('renders the description, the links, and the similar row', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const data = buildPlaceViewData({
      name: 'Belém Tower',
      address: 'Av. Brasília, Lisbon',
      enrichment: ENRICHMENT,
      similar: similarPlaces(belem),
    });
    const handle = mount(container as unknown as HTMLElement, { data });
    const description = findAll(container, 'p').find(
      (p) => p.className === 'place-view__description',
    );
    expect(description?.textContent).toContain('UNESCO');
    const similar = findAll(container, 'p').find((p) => p.className === 'place-view__similar');
    expect(similar?.textContent).toContain('Similar places');
    const hrefs = findAll(container, 'a').map(
      (a) => (a as unknown as { href?: string }).href,
    );
    expect(hrefs).toContain('https://example.test/belem');
    expect(hrefs.some((h) => h?.includes('File:Belem_Tower.jpg'))).toBe(true);
    handle.destroy();
  });
});
