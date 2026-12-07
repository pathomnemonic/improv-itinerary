// Place enrichment (feat/discovery-enrichment): the OSM and
// Wikidata parsers, the merge, and the lazy cached service.
// Negative controls pinned here: a failed lookup leaves the place
// with an empty record and persists nothing; a same named stranger
// from search never enriches a place; a lookup that finds nothing
// is not cached, so it is retried on the next visit.

import { describe, expect, it, vi } from 'vitest';
import {
  carryForward,
  emptyEnrichment,
  imageUrlAtWidth,
  wikidataSearchUrl,
  hasEnrichmentContent,
  mergeEnrichment,
  osmElementUrl,
  parseOsmElement,
  parseWikidataEntity,
  parseWikidataSearch,
} from '../src/core/place-enrichment';
import {
  PlaceEnrichmentService,
  type EnrichmentCache,
  type EnrichmentFetchLike,
} from '../src/services/place-enrichment';
import { candidatesForCity, type PlaceCandidate } from '../src/data/places';
import type { PlaceEnrichment } from '../src/core/place-enrichment';

const belem = candidatesForCity('Lisbon').find((c) => c.id === 'lis-belem-tower');
if (!belem) throw new Error('catalog fixture missing');

const OSM_DOC = {
  elements: [
    {
      type: 'way',
      id: 24341353,
      tags: {
        name: 'Belém Tower',
        opening_hours: 'Tu-Su 10:00-17:30',
        website: 'https://example.test/belem',
        wikidata: 'Q000001',
        wikipedia: 'en:Belém Tower',
      },
    },
  ],
};

const WIKIDATA_DOC = {
  entities: {
    Q000001: {
      descriptions: { en: { value: 'fortified tower in Lisbon' } },
      claims: {
        P18: [{ mainsnak: { datavalue: { value: 'Belem Tower.jpg' } } }],
        P856: [{ mainsnak: { datavalue: { value: 'https://example.test/belem-wd' } } }],
      },
      sitelinks: { enwiki: { url: 'https://en.wikipedia.org/wiki/Bel%C3%A9m_Tower' } },
    },
  },
};

describe('osmElementUrl and parseOsmElement', () => {
  it('builds element URLs and refuses non refs', () => {
    expect(osmElementUrl('way/24341353')).toBe(
      'https://api.openstreetmap.org/api/0.6/way/24341353.json',
    );
    expect(osmElementUrl('nonsense')).toBeNull();
  });

  it('reads the bearing tags and validates the wikidata id', () => {
    const tags = parseOsmElement(OSM_DOC);
    expect(tags.openingHours).toBe('Tu-Su 10:00-17:30');
    expect(tags.website).toBe('https://example.test/belem');
    expect(tags.wikidataId).toBe('Q000001');
    expect(tags.wikipediaTitle).toBe('Belém Tower');
  });

  it('yields nothing, and never throws, on malformed shapes', () => {
    expect(parseOsmElement(null)).toEqual({});
    expect(parseOsmElement({ elements: 'no' })).toEqual({});
    expect(parseOsmElement({ elements: [{ tags: { wikidata: 'not-a-qid' } }] }).wikidataId).toBeUndefined();
  });
});

describe('parseWikidataEntity and parseWikidataSearch', () => {
  it('reads the description, Commons image, website, and sitelink', () => {
    const facts = parseWikidataEntity(WIKIDATA_DOC, 'Q000001');
    expect(facts.description).toBe('Fortified tower in Lisbon.');
    expect(facts.imageUrl).toContain('commons.wikimedia.org/wiki/Special:FilePath/Belem_Tower.jpg');
    expect(facts.imagePageUrl).toContain('commons.wikimedia.org/wiki/File:Belem_Tower.jpg');
    expect(facts.website).toBe('https://example.test/belem-wd');
    expect(facts.wikipediaUrl).toContain('en.wikipedia.org');
  });

  it('reads search hits with their labels', () => {
    expect(parseWikidataSearch({ search: [{ id: 'Q42', label: 'Somewhere' }] })).toEqual({
      id: 'Q42',
      label: 'Somewhere',
    });
    expect(parseWikidataSearch({ search: [] })).toBeNull();
    expect(parseWikidataSearch(null)).toBeNull();
  });
});

describe('mergeEnrichment', () => {
  it('prefers Wikidata for description and image, OSM for hours and website', () => {
    const record = mergeEnrichment(
      'lis-belem-tower',
      '2026-12-02T00:00:00Z',
      parseOsmElement(OSM_DOC),
      parseWikidataEntity(WIKIDATA_DOC, 'Q000001'),
      'Q000001',
    );
    expect(record.description).toBe('Fortified tower in Lisbon.');
    expect(record.openingHours).toBe('Tu-Su 10:00-17:30');
    expect(record.website).toBe('https://example.test/belem');
    expect(record.sources).toEqual(['osm', 'wikidata']);
    expect(hasEnrichmentContent(record)).toBe(true);
  });

  it('an empty merge is a valid record with no content', () => {
    const record = mergeEnrichment('x', '2026-12-02T00:00:00Z', {}, {});
    expect(hasEnrichmentContent(record)).toBe(false);
    expect(record.sources).toEqual([]);
  });
});

function fakeCache(): EnrichmentCache & { store: Map<string, PlaceEnrichment> } {
  const store = new Map<string, PlaceEnrichment>();
  return {
    store,
    get: async (id) => store.get(id) ?? null,
    save: async (record) => {
      store.set(record.candidateId, record);
    },
  };
}

function fetchReturning(handler: (url: string) => unknown): EnrichmentFetchLike {
  return async (url: string) => ({
    ok: true,
    json: async () => handler(url),
  });
}

const WITH_OSM_REF: PlaceCandidate = { ...belem, osmRef: 'way/24341353' };

describe('PlaceEnrichmentService', () => {
  it('fetches lazily through the OSM link to Wikidata and caches the record', async () => {
    const cache = fakeCache();
    const fetchFn = vi.fn(
      fetchReturning((url) => {
        if (url.includes('openstreetmap.org')) return OSM_DOC;
        if (url.includes('Special:EntityData')) return WIKIDATA_DOC;
        throw new Error('unexpected fetch ' + url);
      }),
    );
    const service = new PlaceEnrichmentService({ cache, fetchFn });
    const record = await service.enrich(WITH_OSM_REF);
    expect(record.description).toBe('Fortified tower in Lisbon.');
    expect(record.openingHours).toBe('Tu-Su 10:00-17:30');
    expect(cache.store.get('lis-belem-tower')?.wikidataId).toBe('Q000001');
    const callsAfterFirst = fetchFn.mock.calls.length;
    const again = await service.enrich(WITH_OSM_REF);
    expect(again).toBe(record);
    expect(fetchFn.mock.calls.length).toBe(callsAfterFirst);
  });

  it('enriches in an environment with no AbortController', async () => {
    const cache = fakeCache();
    const fetchFn = vi.fn(
      fetchReturning((url) => {
        if (url.includes('openstreetmap.org')) return OSM_DOC;
        if (url.includes('Special:EntityData')) return WIKIDATA_DOC;
        throw new Error('unexpected fetch ' + url);
      }),
    );
    const service = new PlaceEnrichmentService({ cache, fetchFn });
    // Without the guard in fetchJson, the ReferenceError from
    // `new AbortController()` lands in enrich's catch and the
    // place silently stays unenriched: this is the negative
    // control for the sibling services' guarded pattern.
    vi.stubGlobal('AbortController', undefined);
    try {
      const record = await service.enrich(WITH_OSM_REF);
      expect(record.description).toBe('Fortified tower in Lisbon.');
      expect(cache.store.get('lis-belem-tower')?.wikidataId).toBe('Q000001');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('identifies the app on requests', async () => {
    const cache = fakeCache();
    let seenHeaders: Record<string, string> | undefined;
    const fetchFn: EnrichmentFetchLike = async (_url, init) => {
      seenHeaders = init?.headers;
      return { ok: false, json: async () => ({}) };
    };
    const service = new PlaceEnrichmentService({ cache, fetchFn });
    await service.enrich(WITH_OSM_REF);
    expect(seenHeaders?.['Api-User-Agent']).toContain('ImprovItinerary');
  });

  it('negative control: a failed lookup leaves an empty record and persists nothing', async () => {
    const cache = fakeCache();
    const fetchFn: EnrichmentFetchLike = async () => {
      throw new Error('offline');
    };
    const service = new PlaceEnrichmentService({ cache, fetchFn });
    const record = await service.enrich(WITH_OSM_REF);
    expect(hasEnrichmentContent(record)).toBe(false);
    expect(cache.store.size).toBe(0);
    // And the place is still fully usable: a later open retries.
    const retry = await service.enrich(WITH_OSM_REF);
    expect(hasEnrichmentContent(retry)).toBe(false);
    expect(cache.store.size).toBe(0);
  });

  it('does not cache a lookup that found nothing, so the next visit looks again', async () => {
    const cache = fakeCache();
    const fetchFn = vi.fn(async () => ({ ok: true, json: async () => ({ search: [] }) }));
    const service = new PlaceEnrichmentService({ cache, fetchFn });
    const record = await service.enrich(belem);
    expect(hasEnrichmentContent(record)).toBe(false);
    expect(cache.store.get('lis-belem-tower')).toBeUndefined();
    const calls = fetchFn.mock.calls.length;
    await service.enrich(belem);
    expect(fetchFn.mock.calls.length).toBeGreaterThan(calls);
  });

  it('a partial outage keeps the last good fields, and credits only winning sources', () => {
    const stale: PlaceEnrichment = {
      ...emptyEnrichment('x', '2020-01-01T00:00:00Z'),
      description: 'Old description.',
      openingHours: 'Mo-Su 09:00-17:00',
      sources: ['osm'],
    };
    const fresh = mergeEnrichment(
      'x',
      '2020-02-01T00:00:00Z',
      parseOsmElement(null),
      { ...parseWikidataEntity(null, ''), imagePageUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' },
    );
    expect(fresh.sources).toEqual(['wikidata']);
    const kept = carryForward(fresh, stale);
    expect(kept.openingHours).toBe('Mo-Su 09:00-17:00');
    expect(kept.description).toBe('Old description.');
    expect(kept.sources.sort()).toEqual(['osm', 'wikidata']);
    // An OSM element that only links a Wikidata id displays nothing, so it earns no credit.
    const idOnly = mergeEnrichment('y', '2020-02-01T00:00:00Z', { ...parseOsmElement(null), wikidataId: 'Q1' }, parseWikidataEntity(null, ''));
    expect(idOnly.sources).toEqual([]);
  });

  it('encodes search terms and sizes Commons images for the display', () => {
    const url = wikidataSearchUrl('Café & Bar #1', 'São Paulo');
    expect(url).toContain('search=Caf%C3%A9%20%26%20Bar%20%231%20S%C3%A3o%20Paulo');
    const img = 'https://commons.wikimedia.org/wiki/Special:FilePath/A.jpg?width=1280';
    expect(imageUrlAtWidth(img, 320)).toBe('https://commons.wikimedia.org/wiki/Special:FilePath/A.jpg?width=320');
    expect(imageUrlAtWidth('https://example.org/a.jpg', 320)).toBe('https://example.org/a.jpg');
  });

  it('refuses a search hit whose label is a different place', async () => {
    const cache = fakeCache();
    const fetchFn = fetchReturning((url) => {
      if (url.includes('wbsearchentities')) {
        return { search: [{ id: 'Q999999', label: 'Tower of London' }] };
      }
      if (url.includes('Special:EntityData')) return WIKIDATA_DOC;
      return { elements: [] };
    });
    const service = new PlaceEnrichmentService({ cache, fetchFn });
    const record = await service.enrich(belem);
    expect(record.wikidataId).toBeUndefined();
    expect(record.description).toBeUndefined();
  });

  it('serves a stale cached record when a refresh fails', async () => {
    const cache = fakeCache();
    const stale: PlaceEnrichment = {
      ...emptyEnrichment('lis-belem-tower', '2020-01-01T00:00:00Z'),
      description: 'An older description.',
      sources: ['wikidata'],
    };
    cache.store.set('lis-belem-tower', stale);
    const fetchFn: EnrichmentFetchLike = async () => {
      throw new Error('offline');
    };
    const service = new PlaceEnrichmentService({ cache, fetchFn });
    const record = await service.enrich(WITH_OSM_REF);
    expect(record.description).toBe('An older description.');
  });
});
