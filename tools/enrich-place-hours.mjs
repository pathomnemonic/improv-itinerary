// Enrich the builder catalog with OpenStreetMap opening_hours.
//
// Run: node tools/enrich-place-hours.mjs
//
// For every candidate in src/data/places.ts that carries coordinates,
// this asks the Nominatim search service for the place by name plus
// city plus country and resolves the answer to one OSM element
// through the identity gate in tools/place-identity.mjs: an element
// is accepted as the candidate only when its name genuinely agrees
// with the catalog name (exact, strong, or a weak single token match
// close in) AND it lands within 1500 m of the stored coordinates.
// Distance alone is not identity: the earlier nearest result rule
// let Basilica di San Pietro in Vincoli, a different church across
// Rome, supply St Peter's Basilica's hours, and a radius test cannot
// catch a same city wrong place (code pass slice 19b, defect 6).
// Every rejected result is logged with the ground of its rejection,
// and the rejections ride in the cache entry so a later reader can
// audit why a place got nothing. When the accepted element carries
// an opening_hours tag, the raw tag value and the element's OSM
// reference are written to src/data/place-hours.ts. A place with no
// accepted element, or an accepted element with no opening_hours
// tag, gets nothing: hours are never invented, and no hours are
// recorded without their OSM source reference beside them. A
// bare state only tag value ("closed", "off", "open": a value
// with no time range in it) is not a schedule either: it never
// ages out of the dataset the way a dated closure would, so it
// is skipped the same way and the place gets no record, rather
// than rendering as closed on every day with the same
// confidence as an evaluated schedule.
//
// Data © OpenStreetMap contributors, ODbL 1.0. Nominatim usage
// policy: at most one request per second, a real user agent; this
// script waits 1100 ms between requests and caches every answer in
// tools/.place-hours-cache.json so a rerun resumes instead of
// re-asking.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { distanceM, evaluateIdentity } from './place-identity.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const placesPath = join(root, 'src/data/places.ts');
const outPath = join(root, 'src/data/place-hours.ts');
const cachePath = join(root, 'tools/.place-hours-cache.json');

const MAX_MATCH_DISTANCE_M = 1500;
const REQUEST_GAP_MS = 1100;
const USER_AGENT = 'ImprovItineraryCatalogEnrichment/1.0 (offline data build)';

const BARE_STATE_ONLY = new Set(['closed', 'off', 'open']);

// A bare state only opening_hours value carries no time range:
// it is not usable as a schedule, so it never becomes a record.
function isBareStateOnly(value) {
  return BARE_STATE_ONLY.has(value.trim().toLowerCase());
}

function parseCandidates() {
  const text = readFileSync(placesPath, 'utf8');
  const re =
    /\{ id: '([^']+)', city: '([^']+)', country: '([^']+)', name: '([^']+)'(?:, shortName: '([^']+)')?[^}]*?lat: (-?[\d.]+|null), lng: (-?[\d.]+|null) \}/g;
  const out = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    out.push({
      id: m[1],
      city: m[2],
      country: m[3],
      name: m[4],
      shortName: m[5] ?? null,
      lat: m[6] === 'null' ? null : Number(m[6]),
      lng: m[7] === 'null' ? null : Number(m[7]),
    });
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function search(candidate) {
  const q = encodeURIComponent(`${candidate.name}, ${candidate.city}, ${candidate.country}`);
  const url = `https://nominatim.openstreetmap.org/search?q=${q}&format=jsonv2&limit=5&extratags=1&namedetails=1`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status} for ${candidate.id}`);
  return res.json();
}

async function main() {
  const candidates = parseCandidates();
  const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
  let asked = 0;
  for (const c of candidates) {
    if (c.lat === null || c.lng === null) {
      cache[c.id] = { matched: null, reason: 'no-coordinates' };
      continue;
    }
    if (cache[c.id]) continue;
    const results = await search(c);
    asked += 1;
    let best = null;
    const rejections = [];
    for (const r of results) {
      const d = distanceM(c.lat, c.lng, Number(r.lat), Number(r.lon));
      const names = [r.name, ...Object.values(r.namedetails ?? {})];
      const verdict = evaluateIdentity(c, { names, distanceM: d }, MAX_MATCH_DISTANCE_M);
      if (!verdict.accepted) {
        const ref = `${r.osm_type}/${r.osm_id}`;
        rejections.push({
          osm: ref,
          name: r.name ?? null,
          distanceM: Math.round(d),
          reason: verdict.reason,
        });
        console.log(`reject ${c.id}: ${ref} "${r.name ?? ''}" at ${Math.round(d)} m: ${verdict.reason}`);
        continue;
      }
      const rec = {
        r,
        distanceM: d,
        match: verdict.match,
        similarity: verdict.similarity,
      };
      if (best === null || rec.distanceM < best.distanceM) best = rec;
    }
    if (best === null) {
      cache[c.id] = {
        matched: null,
        reason: results.length === 0 ? 'no-result' : 'no-identity-match',
        rejections,
      };
    } else {
      cache[c.id] = {
        matched: `${best.r.osm_type}/${best.r.osm_id}`,
        matchedName: best.r.name ?? null,
        match: best.match,
        similarity: Number(best.similarity.toFixed(3)),
        distanceM: Math.round(best.distanceM),
        openingHours: best.r.extratags?.opening_hours ?? null,
        rejections,
      };
    }
    writeFileSync(cachePath, JSON.stringify(cache, null, 1));
    if (asked % 25 === 0) console.log(`asked ${asked}, at ${c.id}`);
    await sleep(REQUEST_GAP_MS);
  }

  for (const c of candidates) {
    const v = cache[c.id]?.openingHours;
    if (v != null && isBareStateOnly(v)) {
      console.log(
        `skip ${c.id}: bare state only opening_hours ${JSON.stringify(v)} is not a schedule`,
      );
    }
  }
  const withHours = candidates.filter((c) => {
    const v = cache[c.id]?.openingHours;
    return v != null && !isBareStateOnly(v);
  });
  const withHoursIds = new Set(withHours.map((c) => c.id));
  const matchedNoHours = candidates.filter(
    (c) => cache[c.id]?.matched && !withHoursIds.has(c.id),
  );
  const unmatched = candidates.filter((c) => !cache[c.id]?.matched);
  console.log(
    `total ${candidates.length}; with hours ${withHours.length}; matched, no usable hours ${matchedNoHours.length}; no confident match ${unmatched.length}`,
  );

  const lines = [
    '// Place hours for builder catalog candidates, from OpenStreetMap.',
    '//',
    '// Generated by tools/enrich-place-hours.mjs; do not edit by hand.',
    '// Each record pairs the raw opening_hours tag value with the OSM',
    '// element it came from (type/id), so no hours exist in the app',
    '// without their source reference recorded beside them. Places',
    '// with no confident OSM match, or whose matched element carries',
    '// no opening_hours tag, have no record here and show no hours',
    '// anywhere in the app: hours are never invented.',
    '//',
    '// Data © OpenStreetMap contributors, available under the Open',
    '// Database License (ODbL) 1.0: https://www.openstreetmap.org/copyright',
    '',
    'export interface PlaceHoursRecord {',
    '  /** The raw OpenStreetMap opening_hours tag value. */',
    '  openingHours: string;',
    '  /** The OSM element the value came from, as type/id. */',
    '  osm: string;',
    '}',
    '',
    'export const PLACE_HOURS: Readonly<Record<string, PlaceHoursRecord>> = {',
  ];
  for (const c of withHours) {
    const rec = cache[c.id];
    lines.push(
      `  ${JSON.stringify(c.id)}: { openingHours: ${JSON.stringify(rec.openingHours)}, osm: ${JSON.stringify(rec.matched)} },`,
    );
  }
  lines.push('};', '');
  writeFileSync(outPath, lines.join('\n'));
  console.log(`wrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
