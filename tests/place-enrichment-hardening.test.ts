import { describe, expect, it } from 'vitest';
import { parseOsmElement, parseWikidataEntity, mergeEnrichment } from '../src/core/place-enrichment';
import { PlaceEnrichmentService } from '../src/services/place-enrichment';

const claim = (value: string, rank = 'normal') => ({ rank, mainsnak: { datavalue: { value } } });

describe('place enrichment parsers', () => {
  it('scans claims for the first usable, non-deprecated string and rejects non http links', () => {
    const json = {
      entities: {
        Q1: {
          descriptions: { en: { value: 'état historique?' } },
          claims: {
            P18: [claim('Old.jpg', 'deprecated'), { mainsnak: {} }, claim('New.jpg')],
            P856: [claim('javascript:alert(1)')],
          },
        },
      },
    };
    const facts = parseWikidataEntity(json, 'Q1');
    expect(facts.imageUrl).toContain('New.jpg');
    expect(facts.website).toBeUndefined();
    expect(facts.description).toBe('État historique?');
  });
  it('accepts any wikipedia language prefix', () => {
    const tags = parseOsmElement({ elements: [{ tags: { wikipedia: 'de:Brandenburger Tor' } }] });
    const rec = mergeEnrichment('p', '2027-01-01T00:00:00Z', tags, {});
    expect(rec.wikipediaUrl).toBe('https://de.wikipedia.org/wiki/Brandenburger_Tor');
  });
});

describe('place enrichment service', () => {
  const candidate = { id: 'c1', name: 'Nowhere', city: 'Oslo' } as never;
  it('survives a throwing cache read and a failing save, and a future stamp refreshes', async () => {
    let fetches = 0;
    const svc = new PlaceEnrichmentService({
      fetchFn: async () => {
        fetches += 1;
        return { ok: true, json: async () => ({ search: [] }) };
      },
      cache: {
        get: async () => {
          throw new Error('read failed');
        },
        save: async () => {
          throw new Error('write failed');
        },
      },
    });
    const rec = await svc.enrich(candidate);
    expect(rec.candidateId).toBe('c1');
    expect(fetches).toBeGreaterThan(0);

    const future = { candidateId: 'c1', sources: [], fetchedAtISO: new Date(Date.now() + 86400_000).toISOString() };
    let looked = 0;
    const svc2 = new PlaceEnrichmentService({
      fetchFn: async () => {
        looked += 1;
        return { ok: true, json: async () => ({ search: [] }) };
      },
      cache: { get: async () => future, save: async () => undefined },
    });
    await svc2.enrich(candidate);
    expect(looked).toBeGreaterThan(0);
  });
  it('shares one lookup between concurrent opens', async () => {
    let gets = 0;
    const svc = new PlaceEnrichmentService({
      fetchFn: async () => ({ ok: true, json: async () => ({ search: [] }) }),
      cache: { get: async () => (gets += 1, null), save: async () => undefined },
    });
    await Promise.all([svc.enrich(candidate), svc.enrich(candidate)]);
    expect(gets).toBe(1);
  });
});
