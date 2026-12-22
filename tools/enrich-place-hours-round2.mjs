// Round 2 enrichment for builder catalog place hours, OpenStreetMap.
//
// Run: node tools/enrich-place-hours-round2.mjs
//
// Round 1 (tools/enrich-place-hours.mjs) resolves each catalog place
// to a Nominatim result through the identity gate in
// tools/place-identity.mjs (name agreement plus distance) and records
// its opening_hours when present. That left most of the catalog
// without hours. This second pass retries only the places round 1
// left empty, with two widenings that keep the same rule (a confident
// match to the same OSM element through the same shared gate, near
// the stored coordinates, carrying an opening_hours tag):
//
//   A. Nominatim again, but considering every result within 1500 m
//      (not only the nearest) and trying the shortName and the name
//      without its parenthetical as extra queries. A result counts
//      only when its name (or a namedetails variant) genuinely
//      matches the catalog name and it carries opening_hours.
//   B. An Overpass "around" query for elements carrying
//      opening_hours within 400 m of the stored coordinates, with
//      the same name gate. This finds the element whose tag round
//      1's nearest result (often a neighbouring element without the
//      tag) hid.
//
// A place that still has no confident, hours carrying match gets
// nothing: hours are never invented. A bare state only tag value
// ("closed", "off", "open": a value with no time range in it) does
// not count as hours carrying, exactly as in round 1: it is not a
// schedule, so such a result is passed over. Every accepted record
// keeps the OSM element reference beside the hours, exactly as
// round 1 did.
//
// Data © OpenStreetMap contributors, ODbL 1.0. Nominatim policy: at
// most one request per second; this script waits 1100 ms between
// requests and caches every answer in
// tools/.place-hours-round2-cache.json so a rerun resumes.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { distanceM, evaluateIdentity } from './place-identity.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const placesPath = join(root, 'src/data/places.ts');
const hoursPath = join(root, 'src/data/place-hours.ts');
const cachePath = join(root, 'tools/.place-hours-round2-cache.json');

const MAX_NOMINATIM_DISTANCE_M = 1500;
const MAX_OVERPASS_DISTANCE_M = 400;
const REQUEST_GAP_MS = 1100;
const USER_AGENT = 'ImprovItineraryCatalogEnrichment/1.0 (offline data build)';
const OVERPASS_HOSTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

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
      id: m[1], city: m[2], country: m[3], name: m[4],
      shortName: m[5] ?? null,
      lat: m[6] === 'null' ? null : Number(m[6]),
      lng: m[7] === 'null' ? null : Number(m[7]),
    });
  }
  return out;
}

function parseExistingHours() {
  const text = readFileSync(hoursPath, 'utf8');
  const re = /"([^"]+)": \{ openingHours: ("(?:[^"\\]|\\.)*"), osm: "([^"]+)" \}/g;
  const out = new Map();
  let m;
  while ((m = re.exec(text)) !== null) {
    out.set(m[1], { openingHours: JSON.parse(m[2]), osm: m[3] });
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function nominatimSearch(query) {
  const q = encodeURIComponent(query);
  const url = `https://nominatim.openstreetmap.org/search?q=${q}&format=jsonv2&limit=10&extratags=1&namedetails=1`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status} for ${query}`);
  return res.json();
}

let overpassDown = false;

async function overpassAround(candidate) {
  if (overpassDown) return [];
  const query =
    `[out:json][timeout:25];(` +
    `node(around:${MAX_OVERPASS_DISTANCE_M},${candidate.lat},${candidate.lng})[opening_hours];` +
    `way(around:${MAX_OVERPASS_DISTANCE_M},${candidate.lat},${candidate.lng})[opening_hours];` +
    `relation(around:${MAX_OVERPASS_DISTANCE_M},${candidate.lat},${candidate.lng})[opening_hours];` +
    `);out center tags;`;
  let lastError = null;
  for (const host of OVERPASS_HOSTS) {
    try {
      const res = await fetch(host, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`Overpass HTTP ${res.status} at ${host}`);
      const json = await res.json();
      return json.elements ?? [];
    } catch (err) {
      lastError = err;
    }
  }
  // Every host failed: treat Overpass as unavailable for the rest of
  // the run instead of paying the timeout cost per candidate. The
  // candidate simply gets no Overpass pass this run.
  overpassDown = true;
  console.log(`Overpass unavailable (${lastError?.message}); continuing with Nominatim only`);
  return [];
}

// The acceptance rule itself lives in tools/place-identity.mjs
// (evaluateIdentity), shared with round 1: exact or strong name
// agreement within the cap, a weak single token match only close in,
// no agreement never. Rejections are logged with their ground.

async function tryNominatim(candidate) {
  const queries = new Set([
    `${candidate.name}, ${candidate.city}, ${candidate.country}`,
  ]);
  if (candidate.shortName) {
    queries.add(`${candidate.shortName}, ${candidate.city}, ${candidate.country}`);
  }
  const bare = candidate.name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (bare !== candidate.name) {
    queries.add(`${bare}, ${candidate.city}, ${candidate.country}`);
  }
  let best = null;
  for (const q of queries) {
    const results = await nominatimSearch(q);
    await sleep(REQUEST_GAP_MS);
    for (const r of results) {
      const hours = r.extratags?.opening_hours;
      if (!hours || isBareStateOnly(hours)) continue;
      const d = distanceM(candidate.lat, candidate.lng, Number(r.lat), Number(r.lon));
      if (d > MAX_NOMINATIM_DISTANCE_M) continue;
      const names = [r.name, ...Object.values(r.namedetails ?? {})];
      const verdict = evaluateIdentity(candidate, { names, distanceM: d }, MAX_NOMINATIM_DISTANCE_M);
      if (!verdict.accepted) {
        console.log(
          `reject ${candidate.id}: ${r.osm_type}/${r.osm_id} "${r.name ?? ''}" at ${Math.round(d)} m: ${verdict.reason}`,
        );
        continue;
      }
      const rec = {
        openingHours: hours,
        osm: `${r.osm_type}/${r.osm_id}`,
        distanceM: Math.round(d),
        matchedName: r.name ?? null,
        match: verdict.match,
        via: 'nominatim',
      };
      if (best === null || rec.distanceM < best.distanceM) best = rec;
    }
  }
  return best;
}

async function tryOverpass(candidate) {
  const elements = await overpassAround(candidate);
  let best = null;
  for (const el of elements) {
    const hours = el.tags?.opening_hours;
    if (!hours || isBareStateOnly(hours)) continue;
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) continue;
    const d = distanceM(candidate.lat, candidate.lng, Number(lat), Number(lon));
    if (d > MAX_OVERPASS_DISTANCE_M) continue;
    const names = [el.tags.name, el.tags['name:en'], el.tags['official_name']];
    const verdict = evaluateIdentity(candidate, { names, distanceM: d }, MAX_OVERPASS_DISTANCE_M);
    if (!verdict.accepted) {
      console.log(
        `reject ${candidate.id}: ${el.type}/${el.id} "${el.tags.name ?? ''}" at ${Math.round(d)} m: ${verdict.reason}`,
      );
      continue;
    }
    const rec = {
      openingHours: hours,
      osm: `${el.type}/${el.id}`,
      distanceM: Math.round(d),
      matchedName: el.tags.name ?? null,
      match: verdict.match,
      via: 'overpass',
    };
    if (best === null || rec.distanceM < best.distanceM) best = rec;
  }
  return best;
}

async function main() {
  const candidates = parseCandidates();
  const existing = parseExistingHours();
  const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
  const missing = candidates.filter((c) => !existing.has(c.id));
  console.log(`total ${candidates.length}; existing hours ${existing.size}; retrying ${missing.length}`);
  let done = 0;
  for (const c of missing) {
    done += 1;
    if (cache[c.id]) continue;
    if (c.lat === null || c.lng === null) {
      cache[c.id] = { matched: null, reason: 'no-coordinates' };
      continue;
    }
    try {
      let rec = await tryNominatim(c);
      if (!rec) {
        rec = await tryOverpass(c);
        await sleep(REQUEST_GAP_MS);
      }
      cache[c.id] = rec
        ? { matched: rec.osm, ...rec }
        : { matched: null, reason: 'no-confident-hours-match' };
    } catch (err) {
      cache[c.id] = { matched: null, reason: `error: ${err.message}` };
    }
    writeFileSync(cachePath, JSON.stringify(cache, null, 1));
    if (done % 20 === 0) console.log(`done ${done} of ${missing.length}, at ${c.id}`);
  }

  const additions = missing.filter((c) => cache[c.id]?.openingHours);
  console.log(`round 2 additions: ${additions.length}`);
  for (const c of additions) {
    const rec = cache[c.id];
    existing.set(c.id, { openingHours: rec.openingHours, osm: rec.matched });
    console.log(`  + ${c.id}: ${rec.matched} (${rec.via}, ${rec.distanceM} m, ${rec.match}) ${rec.openingHours}`);
  }

  const header = readFileSync(hoursPath, 'utf8').split('export const PLACE_HOURS')[0];
  const lines = [
    header.trimEnd(),
    '',
    'export const PLACE_HOURS: Readonly<Record<string, PlaceHoursRecord>> = {',
  ];
  for (const c of candidates) {
    const rec = existing.get(c.id);
    if (!rec) continue;
    lines.push(
      `  ${JSON.stringify(c.id)}: { openingHours: ${JSON.stringify(rec.openingHours)}, osm: ${JSON.stringify(rec.osm)} },`,
    );
  }
  lines.push('};', '');
  writeFileSync(hoursPath, lines.join('\n'));
  console.log(`wrote ${hoursPath}: ${existing.size} records of ${candidates.length} places`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
