// Shared identity gate for the place hours enrichment tools.
//
// Both enrichment passes (tools/enrich-place-hours.mjs and
// tools/enrich-place-hours-round2.mjs) resolve a catalog place to an
// OpenStreetMap element through this module, and an element is only
// accepted as that place, for its geometry or its opening_hours,
// when it passes here. Distance alone is not identity: the original
// round 1 rule (nearest Nominatim result within a radius) let one
// wrong church supply both a catalog pin and its hours, because
// Basilica di San Pietro in Vincoli sits in the same city as
// St Peter's Basilica and a radius test cannot tell them apart
// (code pass slice 19b, defect 6). The gate therefore requires name
// agreement AND distance:
//
//   'exact'  a name variant equals the catalog name or shortName
//            after folding (accents folded, punctuation spaced,
//            "St" read as "Saint").
//   'strong' one name contains the other, or the two names share
//            two or more distinctive tokens.
//   'weak'   exactly one shared distinctive token: trusted only
//            within WEAK_MATCH_MAX_DISTANCE_M.
//   null     no genuine agreement: never accepted, at any distance.
//
// Distinctive tokens exclude place type words (church, basilica,
// museum, tower, and friends). That exclusion is what kills the
// St Peter's class: "Basilica di San Pietro in Vincoli" and
// "St Peter's Basilica" share only the type word "basilica", so
// they agree on nothing distinctive and the element is rejected
// even at distance zero.

export const WEAK_MATCH_MAX_DISTANCE_M = 250;

const GENERIC_TOKENS = new Set([
  'the', 'of', 'and', 'de', 'da', 'do', 'dos', 'das', 'la', 'le', 'el',
  'monastery', 'museum', 'temple', 'shrine', 'castle', 'palace', 'park',
  'market', 'garden', 'gardens', 'church', 'cathedral', 'tower', 'bridge',
  'beach', 'island', 'station', 'square', 'hall', 'house', 'centre',
  'center', 'national', 'royal', 'old', 'new', 'city', 'town', 'grand',
  // Place type words beyond the round 2 tool's original set. A shared
  // type word says the two names are the same kind of place, not the
  // same place.
  'basilica', 'chapel', 'mosque', 'synagogue', 'abbey', 'convent',
  'mission', 'fortress', 'fort', 'lighthouse', 'waterfall', 'falls',
  'lake', 'river', 'mountain', 'mount', 'cave', 'ruins', 'theatre',
  'theater', 'opera', 'library', 'university', 'college', 'zoo',
  'aquarium', 'observatory', 'stadium', 'cemetery', 'memorial',
  'monument', 'plaza', 'piazza', 'pier', 'harbour', 'harbor', 'airport',
  'gallery', 'pavilion', 'villa', 'fountain', 'gate', 'arch', 'dome',
  'bay', 'cove', 'point', 'head', 'cape', 'valley', 'canyon', 'gorge',
  'volcano', 'glacier', 'spring', 'springs', 'onsen', 'bath', 'baths',
  'hamam', 'sauna', 'pool', 'beachfront',
]);

// Whole token saint abbreviations expand so "St Peter's" and
// "Saint Peter's" fold to the same string.
const TOKEN_EXPANSIONS = new Map([
  ['st', 'saint'],
  ['ste', 'sainte'],
]);

export function normalizeName(s) {
  const folded = s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    // The Turkish dotless ı has no NFD decomposition; without this
    // it would fall out of [a-z] below and split the token.
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (folded === '') return '';
  return folded
    .split(' ')
    .map((t) => TOKEN_EXPANSIONS.get(t) ?? t)
    .join(' ');
}

export function distinctiveTokens(s) {
  return new Set(
    normalizeName(s)
      .split(' ')
      .filter((t) => t.length >= 4 && !GENERIC_TOKENS.has(t)),
  );
}

// How strongly an OSM element's names match the catalog name.
// candidate: { name, shortName? }. osmNames: every name variant the
// element carries (name, name:en, official_name, namedetails, ...).
// Returns 'exact' | 'strong' | 'weak' | null.
export function nameMatchLevel(candidate, osmNames) {
  const targets = [candidate.name, candidate.shortName].filter(Boolean);
  const targetNorms = targets.map(normalizeName);
  const targetTokens = targets.map(distinctiveTokens);
  let best = null;
  for (const osmName of osmNames) {
    if (!osmName) continue;
    const n = normalizeName(osmName);
    if (n === '') continue;
    if (targetNorms.includes(n)) return 'exact';
    for (let i = 0; i < targets.length; i += 1) {
      if (n.includes(targetNorms[i]) || targetNorms[i].includes(n)) best = 'strong';
      const shared = [...distinctiveTokens(osmName)].filter((t) => targetTokens[i].has(t));
      if (shared.length >= 2) best = 'strong';
      else if (shared.length === 1 && best === null) best = 'weak';
    }
  }
  return best;
}

// Jaccard similarity over the distinctive tokens of the catalog name
// and the closest element name variant. Reported in logs and cache
// entries so a match decision can be audited after the run.
export function nameSimilarity(candidate, osmNames) {
  const target = distinctiveTokens(candidate.name);
  let best = 0;
  for (const osmName of osmNames) {
    if (!osmName) continue;
    const other = distinctiveTokens(osmName);
    const shared = [...other].filter((t) => target.has(t)).length;
    const union = new Set([...target, ...other]).size;
    if (union > 0) best = Math.max(best, shared / union);
  }
  return best;
}

export function distanceM(aLat, aLng, bLat, bLng) {
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r;
  const dLng = (bLng - aLng) * r;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// The gate itself. element: { names: string[], distanceM: number }.
// capM: the caller's distance cap (1500 m for a Nominatim search
// pass, 400 m for an Overpass around pass). Returns
// { accepted, match, similarity, distanceM, reason } where reason
// names the exact ground of a rejection, for the run's rejection log.
export function evaluateIdentity(candidate, element, capM) {
  const match = nameMatchLevel(candidate, element.names);
  const similarity = nameSimilarity(candidate, element.names);
  const d = element.distanceM;
  const base = { match, similarity, distanceM: d };
  const shown = element.names.find(Boolean) ?? '';
  if (match === null) {
    return {
      ...base,
      accepted: false,
      reason:
        `name mismatch: element name "${shown}" shares no distinctive ` +
        `token with catalog name "${candidate.name}"`,
    };
  }
  if (d > capM) {
    return {
      ...base,
      accepted: false,
      reason: `too far: ${Math.round(d)} m from the catalog point, over the ${capM} m cap`,
    };
  }
  if (match === 'weak' && d > WEAK_MATCH_MAX_DISTANCE_M) {
    return {
      ...base,
      accepted: false,
      reason:
        `weak name match: element name "${shown}" shares one distinctive ` +
        `token with catalog name "${candidate.name}" and sits ${Math.round(d)} m ` +
        `away, over the ${WEAK_MATCH_MAX_DISTANCE_M} m weak match limit`,
    };
  }
  return { ...base, accepted: true, reason: `name ${match}, ${Math.round(d)} m` };
}
