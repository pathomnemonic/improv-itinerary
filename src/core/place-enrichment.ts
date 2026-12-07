// Place enrichment: what OpenStreetMap and Wikidata offer free for
// a catalog place, parsed here as pure functions over their JSON.
//
// Sources and terms: OpenStreetMap data is ODbL (attribution rides
// in the UI beside any hours it supplies, the standing place hours
// rule); Wikidata descriptions are CC0; Wikimedia Commons images
// are openly licensed per file, and the record keeps the file page
// URL so the surface can link the license. No API keys, no paid
// data, nothing scraped in bulk: the service layer fetches lazily,
// one place at a time, only when a traveler opens that place, and
// caches the record on device (see services/place-enrichment.ts).
//
// Absence is invisible by design: every field is optional, an
// enrichment with no fields is a valid record (it is the cache's
// way of saying "looked, nothing offered"), and no surface renders
// a placeholder for a missing field.

export interface PlaceEnrichment {
  candidateId: string;
  /** One or two plain sentences: the Wikidata English description
   *  or the OSM description tag, whichever the sources offered. */
  description?: string;
  /** An openly licensed Commons image, sized for display. */
  imageUrl?: string;
  /** The Commons file page for the image: where its license lives. */
  imagePageUrl?: string;
  /** The raw OSM opening_hours tag, where the element carries one.
   *  Evaluated locally at render time, exactly like the catalog's
   *  own hours overlay. */
  openingHours?: string;
  /** The place's own website, where a source states one. */
  website?: string;
  wikidataId?: string;
  wikipediaUrl?: string;
  /** Which sources contributed at least one field. */
  sources: Array<'osm' | 'wikidata'>;
  fetchedAtISO: string;
}

export function emptyEnrichment(candidateId: string, fetchedAtISO: string): PlaceEnrichment {
  return { candidateId, sources: [], fetchedAtISO };
}

/** True when the record carries anything a surface could show. */
export function hasEnrichmentContent(record: PlaceEnrichment): boolean {
  return (
    record.description !== undefined ||
    record.imageUrl !== undefined ||
    record.openingHours !== undefined ||
    record.website !== undefined ||
    record.wikipediaUrl !== undefined
  );
}

// ---------- OpenStreetMap element ----------

/** "way/24341353" (the catalog's osmRef shape) to the OSM API URL
 *  for that element, or null for a ref that is not one. */
export function osmElementUrl(osmRef: string): string | null {
  const match = /^(node|way|relation)\/(\d+)$/.exec(osmRef.trim());
  if (!match) return null;
  return 'https://api.openstreetmap.org/api/0.6/' + match[1] + '/' + match[2] + '.json';
}

export interface OsmPlaceTags {
  description?: string;
  website?: string;
  openingHours?: string;
  wikidataId?: string;
  wikipediaTitle?: string;
  /** The language code of the wikipedia tag ("en", "de"); en when absent. */
  wikipediaLang?: string;
}

/** An http(s) URL as the platform parses it, or undefined: a javascript: link or
 *  plain text from a source never reaches a surface as a link. */
function safeHttpUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function cleanTag(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** The place bearing tags of one OSM element document. Defensive
 *  throughout: any shape surprise yields what could be read, never
 *  a throw, because a malformed reply must leave the place exactly
 *  as usable as it was unenriched. */
export function parseOsmElement(json: unknown): OsmPlaceTags {
  const out: OsmPlaceTags = {};
  if (typeof json !== 'object' || json === null) return out;
  const elements = (json as { elements?: unknown }).elements;
  if (!Array.isArray(elements) || elements.length === 0) return out;
  const first = elements[0];
  if (typeof first !== 'object' || first === null) return out;
  const tags = (first as { tags?: unknown }).tags;
  if (typeof tags !== 'object' || tags === null) return out;
  const t = tags as Record<string, unknown>;
  out.description = cleanTag(t['description']);
  out.website = safeHttpUrl(cleanTag(t['website'])) ?? safeHttpUrl(cleanTag(t['contact:website']));
  out.openingHours = cleanTag(t['opening_hours']);
  const wikidata = cleanTag(t['wikidata']);
  if (wikidata && /^Q\d+$/.test(wikidata)) out.wikidataId = wikidata;
  const wikipedia = cleanTag(t['wikipedia']);
  if (wikipedia) {
    const split = wikipedia.indexOf(':');
    const lang = wikipedia.slice(0, split);
    if (split > 0 && /^[a-z]{2,3}(-[a-z]+)?$/i.test(lang) && wikipedia.slice(split + 1).trim() !== '') {
      out.wikipediaTitle = wikipedia.slice(split + 1);
      out.wikipediaLang = lang.toLowerCase();
    }
  }
  return out;
}

// ---------- Wikidata ----------

export function wikidataEntityUrl(qid: string): string {
  return 'https://www.wikidata.org/wiki/Special:EntityData/' + qid + '.json';
}

export function wikidataSearchUrl(name: string, city: string): string {
  const params: Array<[string, string]> = [
    ['action', 'wbsearchentities'],
    ['search', name + ' ' + city],
    ['language', 'en'],
    ['format', 'json'],
    ['type', 'item'],
    ['limit', '1'],
    ['origin', '*'],
  ];
  // Every key and value is percent encoded on its own, so a reserved
  // character in a place name can never end the query early.
  return (
    'https://www.wikidata.org/w/api.php?' +
    params.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&')
  );
}

/** A Commons image URL at the width a display needs, so a small card
 *  never downloads the 1280 pixel original. Other URLs pass through. */
export function imageUrlAtWidth(url: string, width: number): string {
  if (!Number.isFinite(width) || width < 1) return url;
  const w = String(Math.min(2000, Math.max(64, Math.round(width))));
  return url.includes('Special:FilePath/') ? url.replace(/([?&])width=\d+/, '$1width=' + w) : url;
}

/** Fields a failed source could not refresh keep their last good value. */
export function carryForward(fresh: PlaceEnrichment, stale: PlaceEnrichment | null): PlaceEnrichment {
  if (!stale) return fresh;
  const out: PlaceEnrichment = { ...fresh, sources: [...fresh.sources] };
  for (const key of ['description', 'imageUrl', 'imagePageUrl', 'openingHours', 'website', 'wikidataId', 'wikipediaUrl'] as const) {
    if (!out[key] && stale[key]) out[key] = stale[key];
  }
  for (const s of stale.sources) if (!out.sources.includes(s)) out.sources.push(s);
  return out;
}

export interface WikidataSearchHit {
  id: string;
  label?: string;
}

/** The first hit a Wikidata search document offers, or null. The
 *  label rides along so the caller can refuse a hit that is plainly
 *  a different place wearing a similar name. */
export function parseWikidataSearch(json: unknown): WikidataSearchHit | null {
  if (typeof json !== 'object' || json === null) return null;
  const search = (json as { search?: unknown }).search;
  if (!Array.isArray(search) || search.length === 0) return null;
  const first = search[0];
  if (typeof first !== 'object' || first === null) return null;
  const id = (first as { id?: unknown }).id;
  if (typeof id !== 'string' || !/^Q\d+$/.test(id)) return null;
  const label = (first as { label?: unknown }).label;
  return { id, label: typeof label === 'string' ? label : undefined };
}

export interface WikidataPlaceFacts {
  description?: string;
  imageUrl?: string;
  imagePageUrl?: string;
  website?: string;
  wikipediaUrl?: string;
}

function claimString(entity: Record<string, unknown>, property: string): string | undefined {
  const claims = entity['claims'];
  if (typeof claims !== 'object' || claims === null) return undefined;
  const list = (claims as Record<string, unknown>)[property];
  if (!Array.isArray(list) || list.length === 0) return undefined;
  // The first usable string wins, preferring a preferred rank, then normal,
  // and never a deprecated claim unless it is all there is.
  const rankOrder = (c: unknown): number => {
    const rank = (c as { rank?: unknown } | null)?.rank;
    return rank === 'preferred' ? 0 : rank === 'deprecated' ? 2 : 1;
  };
  const ordered = [...list].sort((a, b) => rankOrder(a) - rankOrder(b));
  for (const claim of ordered) {
    if (typeof claim !== 'object' || claim === null) continue;
    const snak = (claim as { mainsnak?: unknown }).mainsnak;
    if (typeof snak !== 'object' || snak === null) continue;
    const datavalue = (snak as { datavalue?: unknown }).datavalue;
    if (typeof datavalue !== 'object' || datavalue === null) continue;
    const value = (datavalue as { value?: unknown }).value;
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return undefined;
}

/** The facts one Wikidata entity document offers: the English
 *  description (CC0), the P18 Commons image, the P856 website, and
 *  the English Wikipedia sitelink. Defensive like the OSM parser:
 *  a shape surprise yields what could be read, never a throw. */
export function parseWikidataEntity(json: unknown, qid: string): WikidataPlaceFacts {
  const out: WikidataPlaceFacts = {};
  if (typeof json !== 'object' || json === null) return out;
  const entities = (json as { entities?: unknown }).entities;
  if (typeof entities !== 'object' || entities === null) return out;
  const entity = (entities as Record<string, unknown>)[qid];
  if (typeof entity !== 'object' || entity === null) return out;
  const e = entity as Record<string, unknown>;

  const descriptions = e['descriptions'];
  if (typeof descriptions === 'object' && descriptions !== null) {
    const en = (descriptions as Record<string, unknown>)['en'];
    if (typeof en === 'object' && en !== null) {
      const value = (en as { value?: unknown }).value;
      if (typeof value === 'string' && value.trim() !== '') {
        // Wikidata descriptions are short noun phrases; present
        // them as a sentence fragment made whole, capitalized and
        // terminated, never dressed up as more than they are.
        const text = value.trim();
        // Unicode aware: the first code point, not the first UTF-16 unit.
        const [head = ''] = text;
        out.description = head.toUpperCase() + text.slice(head.length) + (/[.!?…]$/.test(text) ? '' : '.');
      }
    }
  }

  const image = claimString(e, 'P18');
  if (image) {
    const file = image.replace(/ /g, '_');
    out.imageUrl =
      'https://commons.wikimedia.org/wiki/Special:FilePath/' +
      encodeURIComponent(file) +
      '?width=1280';
    out.imagePageUrl = 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file);
  }

  out.website = safeHttpUrl(claimString(e, 'P856'));

  const sitelinks = e['sitelinks'];
  if (typeof sitelinks === 'object' && sitelinks !== null) {
    const enwiki = (sitelinks as Record<string, unknown>)['enwiki'];
    if (typeof enwiki === 'object' && enwiki !== null) {
      const url = (enwiki as { url?: unknown }).url;
      if (typeof url === 'string') out.wikipediaUrl = safeHttpUrl(url);
    }
  }
  return out;
}

export function wikipediaArticleUrl(title: string, lang = 'en'): string {
  return 'https://' + lang + '.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_'));
}

/** Merge the two sources' offerings into one record. OSM wins for
 *  opening hours (it is the only source that carries them) and the
 *  website it states; Wikidata wins for the description and image
 *  (CC0 and Commons licensing are cleaner there). Nothing is ever
 *  overwritten with an absence. */
export function mergeEnrichment(
  candidateId: string,
  fetchedAtISO: string,
  osm: OsmPlaceTags,
  wikidata: WikidataPlaceFacts,
  wikidataId?: string,
): PlaceEnrichment {
  const record = emptyEnrichment(candidateId, fetchedAtISO);
  const description = wikidata.description ?? osm.description;
  if (description) record.description = description;
  if (wikidata.imageUrl) record.imageUrl = wikidata.imageUrl;
  if (wikidata.imagePageUrl) record.imagePageUrl = wikidata.imagePageUrl;
  if (osm.openingHours) record.openingHours = osm.openingHours;
  const website = osm.website ?? wikidata.website;
  if (website) record.website = website;
  const qid = wikidataId ?? osm.wikidataId;
  if (qid) record.wikidataId = qid;
  if (wikidata.wikipediaUrl) record.wikipediaUrl = wikidata.wikipediaUrl;
  else if (osm.wikipediaTitle) record.wikipediaUrl = wikipediaArticleUrl(osm.wikipediaTitle, osm.wikipediaLang ?? 'en');
  // A source is credited only for a field that actually won into the
  // record and shows: not for an id that displays nothing, and not for
  // a field the other source overruled.
  const osmWon =
    (!!osm.description && record.description === osm.description) ||
    (!!osm.openingHours && record.openingHours === osm.openingHours) ||
    (!!osm.website && record.website === osm.website) ||
    (!wikidata.wikipediaUrl && !!osm.wikipediaTitle && !!record.wikipediaUrl);
  const wikidataWon =
    (!!wikidata.description && record.description === wikidata.description) ||
    !!wikidata.imageUrl ||
    !!wikidata.imagePageUrl ||
    (!!wikidata.website && record.website === wikidata.website) ||
    !!wikidata.wikipediaUrl;
  if (osmWon) record.sources.push('osm');
  if (wikidataWon) record.sources.push('wikidata');
  return record;
}
