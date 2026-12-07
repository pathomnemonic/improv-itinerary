// Place enrichment service: the lazy, cached fetch behind the
// place detail's enriched facts (see core/place-enrichment.ts for
// the sources, terms, and parsers).
//
// Laziness is the rule: a fetch happens only when a traveler opens
// a place, for that place alone, never as a bulk scrape and never
// on a timer. The record is cached on device through the cache seam
// (the Repo's device local settings records, which never sync), so
// a place is fetched once and read from the cache thereafter, with
// a long TTL as the only refresh. Failures are honest: a failed
// lookup returns whatever the cache holds (or an empty record),
// persists nothing, and leaves the place exactly as usable as it
// was unenriched, so a later open can try again.
//
// Requests identify the app the way each source asks: Wikidata
// reads the Api-User-Agent header, and every URL is the source's
// public read endpoint. No keys, no accounts, no cost.

import {
  emptyEnrichment,
  mergeEnrichment,
  carryForward,
  hasEnrichmentContent,
  osmElementUrl,
  parseOsmElement,
  parseWikidataEntity,
  parseWikidataSearch,
  wikidataEntityUrl,
  wikidataSearchUrl,
  type PlaceEnrichment,
} from '../core/place-enrichment';
import { foldForMatch, type PlaceCandidate } from '../data/places';

/** How long a cached record is served before one refresh fetch. */
// Opening hours and websites change, so a record is trusted for two weeks,
// not three months.
export const ENRICHMENT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const FETCH_TIMEOUT_MS = 8000;

const API_USER_AGENT = 'ImprovItinerary/1.0 (place enrichment; OpenStreetMap and Wikidata)';

/** The slice of fetch this service uses; injected so tests fake it. */
export type EnrichmentFetchLike = (
  url: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** The persistent cache seam: the Repo's device local records. */
export interface EnrichmentCache {
  get(candidateId: string): Promise<PlaceEnrichment | null>;
  save(record: PlaceEnrichment): Promise<void>;
}

export class PlaceEnrichmentService {
  private readonly fetchFn: EnrichmentFetchLike;
  private readonly cache: EnrichmentCache;
  private readonly now: () => number;
  /** In flight lookups, by candidate id, so two opens of the same
   *  place at once share one fetch. */
  private readonly inFlight = new Map<string, Promise<PlaceEnrichment>>();

  constructor(options: {
    fetchFn?: EnrichmentFetchLike;
    cache: EnrichmentCache;
    now?: () => number;
  }) {
    this.fetchFn =
      options.fetchFn ?? ((url, init) => fetch(url, init as RequestInit));
    this.cache = options.cache;
    this.now = options.now ?? (() => Date.now());
  }

  /** The cached record for a place, or null when none is cached.
   *  Never fetches: surfaces that must not trigger network work
   *  read through this. */
  async cached(candidateId: string): Promise<PlaceEnrichment | null> {
    try {
      return await this.cache.get(candidateId);
    } catch {
      // A cache that cannot be read is an empty cache.
      return null;
    }
  }

  /**
   * The enrichment for a place, fetching lazily when the cache is
   * empty or stale. Never rejects: every failure path resolves to
   * the cached record when one exists, else an empty record, and a
   * failed lookup persists nothing.
   */
  async enrich(candidate: PlaceCandidate): Promise<PlaceEnrichment> {
    // Registered before anything is awaited, so two opens at once share one
    // cache read and one fetch.
    const running = this.inFlight.get(candidate.id);
    if (running) return running;
    const work = (async (): Promise<PlaceEnrichment> => {
      const existing = await this.cached(candidate.id);
      if (existing) {
        const age = this.now() - Date.parse(existing.fetchedAtISO);
        // A record stamped in the future (a bad clock then) is stale, not eternally fresh.
        if (Number.isFinite(age) && age >= 0 && age < ENRICHMENT_TTL_MS) return existing;
      }
      return this.lookup(candidate, existing);
    })().finally(() => {
      this.inFlight.delete(candidate.id);
    });
    this.inFlight.set(candidate.id, work);
    return work;
  }

  private async lookup(
    candidate: PlaceCandidate,
    stale: PlaceEnrichment | null,
  ): Promise<PlaceEnrichment> {
    // Whether any source actually answered. A lookup where every
    // fetch failed is a failure, not an empty result: it persists
    // nothing, so the next open can try again instead of reading a
    // cached absence that was really an outage.
    let answered = false;
    try {
      // OSM first: the catalog's own element for this place, where
      // it has one, carries hours, website, and the Wikidata link.
      let osmTags = parseOsmElement(null);
      // A source that was asked and did not answer: its fields keep
      // their last good value instead of being wiped by the outage.
      let partial = false;
      if (candidate.osmRef) {
        const url = osmElementUrl(candidate.osmRef);
        if (url) {
          const json = await this.fetchJson(url);
          if (json !== null) {
            answered = true;
            osmTags = parseOsmElement(json);
          } else {
            partial = true;
          }
        }
      }

      // Wikidata: through the OSM element's own link when it has
      // one; otherwise one search by name and city, accepted only
      // when the hit's label is plainly this place's name, so a
      // same named stranger never enriches the wrong place.
      let qid = osmTags.wikidataId;
      if (!qid) {
        const searchJson = await this.fetchJson(
          wikidataSearchUrl(candidate.name, candidate.city),
        );
        if (searchJson !== null) answered = true;
        else partial = true;
        const hit = searchJson !== null ? parseWikidataSearch(searchJson) : null;
        if (hit && hit.label !== undefined) {
          const label = foldForMatch(hit.label);
          if (
            label === foldForMatch(candidate.name) ||
            (candidate.shortName !== undefined &&
              label === foldForMatch(candidate.shortName))
          ) {
            qid = hit.id;
          }
        }
      }

      let wikidataFacts = parseWikidataEntity(null, '');
      if (qid) {
        const entityJson = await this.fetchJson(wikidataEntityUrl(qid));
        if (entityJson !== null) {
          answered = true;
          wikidataFacts = parseWikidataEntity(entityJson, qid);
        } else {
          partial = true;
        }
      }

      if (!answered) {
        return stale ?? emptyEnrichment(candidate.id, new Date(this.now()).toISOString());
      }

      let record = mergeEnrichment(
        candidate.id,
        new Date(this.now()).toISOString(),
        osmTags,
        wikidataFacts,
        qid,
      );
      if (partial) record = carryForward(record, stale);
      // A lookup that found nothing is not cached: it is retried on the
      // next visit rather than served as an absence for weeks.
      if (!hasEnrichmentContent(record)) return record;
      // A save that fails still returns the fresh record.
      try {
        await this.cache.save(record);
      } catch {
        // Nothing persisted; the next open looks again.
      }
      return record;
    } catch {
      // Any failure (offline, a source down, a cache write error)
      // leaves the place unenriched and fully usable, and persists
      // nothing, so the next open may try again.
      return stale ?? emptyEnrichment(candidate.id, new Date(this.now()).toISOString());
    }
  }

  /** One bounded JSON fetch. Null on any failure: a non OK status,
   *  a timeout, a malformed body. The AbortController is guarded
   *  the way the sibling services guard theirs: an environment
   *  without one (older runtimes, some test runners) degrades to
   *  a call carrying no abort signal, never a ReferenceError that
   *  takes the whole enrichment down. */
  private async fetchJson(url: string): Promise<unknown> {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
      : undefined;
    try {
      const response = await this.fetchFn(url, {
        ...(controller ? { signal: controller.signal } : {}),
        headers: { 'Api-User-Agent': API_USER_AGENT },
      });
      if (!response.ok) return null;
      // A body that stalls after the headers is cut off too.
      let stallTimer: ReturnType<typeof setTimeout> | undefined;
      const stall = new Promise<null>((resolve) => {
        stallTimer = setTimeout(() => resolve(null), FETCH_TIMEOUT_MS);
      });
      try {
        return await Promise.race([response.json(), stall]);
      } finally {
        if (stallTimer !== undefined) clearTimeout(stallTimer);
      }
    } catch {
      return null;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
}
