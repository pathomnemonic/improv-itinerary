// GTFS: the CSV reader (quoting, escaped quotes, CRLF), the feed
// parse (shapes, times past 24h, unparseable rows skipped), the
// nearest stop, the median headway, and the one ride leg between two
// points, including the null for a pair no route connects. The
// registry resolves only the cities with an openly published feed.
// The unzip round trip runs on a stored entry zip built by hand
// below, and the service serves a parsed, cached feed from it.

import {
  headwayMinForRoute,
  nearestStop,
  parseCsv,
  parseGtfsFiles,
  transitLegBetween,
} from '../src/core/gtfs';
import { GTFS_FEEDS, gtfsFeedForCity } from '../src/data/gtfs-registry';
import { LIVE_FEEDS } from '../src/data/transit-live-registry';
import { GtfsFeedService, unzipGtfs } from '../src/services/gtfs-feed';
import { it as test } from 'vitest';
import assert from 'node:assert/strict';

// ---------- A tiny synthetic feed ----------
// Red Line: Park St then Downtown Crossing, a trip every 8 minutes.
// Blue Line: North End then Harbor Point, one trip only. No route
// serves both a Red stop and a Blue stop.

function hhmmss(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

const STOPS_TXT = [
  'stop_id,stop_name,stop_lat,stop_lon',
  'S1,Park St,42.35640,-71.06200',
  'S2,Downtown Crossing,42.35551,-71.06057',
  'S3,North End,42.36470,-71.05420',
  'S4,Harbor Point,42.36000,-71.04000',
  'S5,"Harbor, North",42.30000,-71.10000',
].join('\n');

const ROUTES_TXT = [
  'route_id,route_short_name,route_long_name',
  'RED,,Red Line',
  'BLUE,Blue,Blue Line',
].join('\n');

const TRIPS_TXT = [
  'route_id,service_id,trip_id,direction_id',
  'RED,WD,T1,0',
  'RED,WD,T2,0',
  'RED,WD,T3,0',
  'RED,WD,T4,0',
  'RED,WD,T5,0',
  'RED,WD,T6,0',
  'RED,WD,T7,0',
  'RED,WD,T9,0',
  'BLUE,WD,TB1,0',
].join('\n');

const stopTimeRows = ['trip_id,arrival_time,departure_time,stop_id,stop_sequence'];
for (let k = 0; k < 6; k += 1) {
  const trip = `T${k + 1}`;
  const dep = 480 + 8 * k; // 08:00, 08:08, ... 08:40 at Park St
  stopTimeRows.push(`${trip},${hhmmss(dep)},${hhmmss(dep)},S1,1`);
  stopTimeRows.push(`${trip},${hhmmss(dep + 2)},${hhmmss(dep + 2)},S2,2`);
}
// A past midnight trip on the previous service day: 25:10:00.
stopTimeRows.push('T7,25:10:00,25:10:00,S1,1');
// A row with an unparseable time: skipped by the parse.
stopTimeRows.push('T9,not-a-time,not-a-time,S1,1');
// The Blue Line's single trip.
stopTimeRows.push('TB1,09:00:00,09:00:00,S3,1');
stopTimeRows.push('TB1,09:06:00,09:06:00,S4,2');
const STOP_TIMES_TXT = stopTimeRows.join('\n');

const FILES = {
  'stops.txt': STOPS_TXT,
  'routes.txt': ROUTES_TXT,
  'trips.txt': TRIPS_TXT,
  'stop_times.txt': STOP_TIMES_TXT,
};

// ---------- CSV ----------

test('csv: quoted fields keep commas and escaped quotes, CRLF ends rows', () => {
  const rows = parseCsv('a,b,c\r\n"one, two","say ""hi""",plain\r\n1,2,3');
  assert.deepEqual(rows, [
    { a: 'one, two', b: 'say "hi"', c: 'plain' },
    { a: '1', b: '2', c: '3' },
  ]);
});

test('csv: empty text and header only both give no records', () => {
  assert.deepEqual(parseCsv(''), []);
  assert.deepEqual(parseCsv('a,b\n'), []);
});

// ---------- Feed parse ----------

test('parse: shapes, a quoted stop name, times past 24h, bad rows skipped', () => {
  const feed = parseGtfsFiles(FILES);
  assert.equal(feed.stops.length, 5);
  assert.equal(feed.stops[4].name, 'Harbor, North');
  assert.deepEqual(feed.routes[0], {
    routeId: 'RED',
    shortName: '',
    longName: 'Red Line',
  });
  assert.equal(feed.trips.length, 9);
  // 6 Red trips x 2 stops + the 25:10 row + 2 Blue rows; the
  // unparseable T9 row is skipped.
  assert.equal(feed.stopTimes.length, 15);
  const pastMidnight = feed.stopTimes.find((st) => st.tripId === 'T7');
  assert.equal(pastMidnight?.arrivalSec, 25 * 3600 + 10 * 60);
  assert.equal(
    feed.stopTimes.some((st) => st.tripId === 'T9'),
    false,
  );
});

test('parse: a missing file means an empty list for that part', () => {
  const feed = parseGtfsFiles({ 'stops.txt': STOPS_TXT });
  assert.equal(feed.stops.length, 5);
  assert.deepEqual(feed.routes, []);
  assert.deepEqual(feed.trips, []);
  assert.deepEqual(feed.stopTimes, []);
});

// ---------- Questions over the feed ----------

test('nearestStop: the closest stop wins, and an empty feed gives null', () => {
  const feed = parseGtfsFiles(FILES);
  const stop = nearestStop(feed, 42.3556, -71.0607);
  assert.equal(stop?.stopId, 'S2');
  assert.equal(nearestStop(parseGtfsFiles({}), 42.35, -71.06), null);
});

test('headway: the median gap on the Red Line at Park St is 8 minutes', () => {
  const feed = parseGtfsFiles(FILES);
  const atSec = 8 * 3600;
  assert.equal(headwayMinForRoute(feed, 'RED', 'S1', atSec, null), 8);
  assert.equal(headwayMinForRoute(feed, 'RED', 'S1', atSec, new Set(['WD'])), 8);
  // No trip runs on an unknown service, and one Blue departure alone
  // in the window cannot make a headway.
  assert.equal(headwayMinForRoute(feed, 'RED', 'S1', atSec, new Set(['XX'])), null);
  assert.equal(headwayMinForRoute(feed, 'BLUE', 'S3', atSec, null), null);
});

test('leg: Park St to Downtown Crossing rides the Red Line', () => {
  const feed = parseGtfsFiles(FILES);
  const leg = transitLegBetween(
    feed,
    { lat: 42.3564, lng: -71.062 },
    { lat: 42.35551, lng: -71.06057 },
    8 * 3600,
  );
  assert.ok(leg);
  assert.equal(leg.fromStopName, 'Park St');
  assert.equal(leg.toStopName, 'Downtown Crossing');
  assert.equal(leg.routeName, 'Red Line');
  assert.equal(leg.headwayMin, 8);
  assert.equal(
    leg.line,
    'Red Line from Park St to Downtown Crossing, about every 8 minutes.',
  );
});

test('leg: stops no single route connects give null, never a guess', () => {
  const feed = parseGtfsFiles(FILES);
  const leg = transitLegBetween(
    feed,
    { lat: 42.3564, lng: -71.062 }, // Park St, Red Line only
    { lat: 42.3647, lng: -71.0542 }, // North End, Blue Line only
    8 * 3600,
  );
  assert.equal(leg, null);
});

// ---------- Registry ----------

test('registry: Boston resolves case insensitively, Lisbon has no feed', () => {
  assert.equal(gtfsFeedForCity('Boston')?.agency, 'MBTA');
  assert.equal(gtfsFeedForCity('boston')?.city, 'Boston');
  assert.equal(gtfsFeedForCity('Lisbon'), null);
  assert.ok(GTFS_FEEDS.length >= 3);
  for (const entry of GTFS_FEEDS) {
    assert.ok(entry.feedUrl.endsWith('.zip'), entry.city);
  }
});

// ---------- Unzip and the service ----------

// A minimal stored (method 0) zip holding one entry, built by hand:
// local header + data, central directory entry, end record. The CRC
// fields are zero; the reader under test does not verify them.
function buildStoredZip(name: string, text: string): Uint8Array {
  const encoder = new TextEncoder();
  const nameBytes = encoder.encode(name);
  const data = encoder.encode(text);
  const localSize = 30 + nameBytes.length + data.length;
  const centralSize = 46 + nameBytes.length;
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  // Local file header.
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(8, 0, true); // method 0, stored
  view.setUint32(18, data.length, true);
  view.setUint32(22, data.length, true);
  view.setUint16(26, nameBytes.length, true);
  out.set(nameBytes, 30);
  out.set(data, 30 + nameBytes.length);
  // Central directory entry.
  const c = localSize;
  view.setUint32(c, 0x02014b50, true);
  view.setUint16(c + 4, 20, true);
  view.setUint16(c + 6, 20, true);
  view.setUint16(c + 10, 0, true);
  view.setUint32(c + 20, data.length, true);
  view.setUint32(c + 24, data.length, true);
  view.setUint16(c + 28, nameBytes.length, true);
  view.setUint32(c + 42, 0, true); // local header offset
  out.set(nameBytes, c + 46);
  // End of central directory.
  const e = c + centralSize;
  view.setUint32(e, 0x06054b50, true);
  view.setUint16(e + 8, 1, true);
  view.setUint16(e + 10, 1, true);
  view.setUint32(e + 12, centralSize, true);
  view.setUint32(e + 16, localSize, true);
  return out;
}

test('unzip: a stored entry round trips to its text', async () => {
  const zip = buildStoredZip('stops.txt', STOPS_TXT);
  const files = await unzipGtfs(new Blob([new Uint8Array(zip)]));
  assert.deepEqual(Object.keys(files), ['stops.txt']);
  assert.equal(files['stops.txt'], STOPS_TXT);
});

test('unzip: an entry whose claimed size runs past the end of the blob is skipped, never truncated into the result', async () => {
  const zip = buildStoredZip('stops.txt', STOPS_TXT);
  // Corrupt the central directory: claim far more compressed bytes
  // than the blob holds. subarray would silently hand back a short
  // view, and a stored entry would decode as quietly truncated
  // text; the reader must refuse the entry instead.
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let central = -1;
  for (let i = 0; i + 4 <= zip.length; i += 1) {
    if (view.getUint32(i, true) === 0x02014b50) {
      central = i;
      break;
    }
  }
  assert.ok(central >= 0);
  view.setUint32(central + 20, zip.length * 4, true);
  const files = await unzipGtfs(new Blob([new Uint8Array(zip)]));
  assert.deepEqual(files, {});
});

test('unzip: an entry carrying the ZIP64 size sentinel is skipped as unsupported', async () => {
  const zip = buildStoredZip('stops.txt', STOPS_TXT);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let central = -1;
  for (let i = 0; i + 4 <= zip.length; i += 1) {
    if (view.getUint32(i, true) === 0x02014b50) {
      central = i;
      break;
    }
  }
  assert.ok(central >= 0);
  view.setUint32(central + 20, 0xffffffff, true);
  const files = await unzipGtfs(new Blob([new Uint8Array(zip)]));
  assert.deepEqual(files, {});
});

test('service: a registered city parses and caches, an unknown city is null', async () => {
  let fetches = 0;
  const service = new GtfsFeedService(async (url: string) => {
    fetches += 1;
    assert.match(url, /MBTA_GTFS\.zip/);
    return { ok: true, blob: async () => new Blob([new Uint8Array(buildStoredZip('stops.txt', STOPS_TXT))]) };
  });
  const first = await service.feedForCity('Boston');
  assert.ok(first);
  assert.equal(first.stops.length, 5);
  const second = await service.feedForCity('Boston');
  assert.equal(second, first);
  assert.equal(fetches, 1);
  assert.equal(await service.feedForCity('Lisbon'), null);
  assert.equal(fetches, 1);
});

test('registry: Amsterdam (GVB) and Oslo (Ruter) resolve; Helsinki (HSL) resolves', () => {
  assert.equal(gtfsFeedForCity('Amsterdam')?.agency, 'GVB');
  assert.equal(gtfsFeedForCity('oslo')?.agency, 'Ruter');
  assert.equal(gtfsFeedForCity('Helsinki')?.agency, 'HSL');
  assert.equal(gtfsFeedForCity('helsinki')?.city, 'Helsinki');
  assert.ok((gtfsFeedForCity('Oslo')?.approxMb ?? 0) >= 40);
  assert.ok((gtfsFeedForCity('Helsinki')?.approxMb ?? 0) >= 80);
});

// ---------- G2: every live city has a static entry, every static feedUrl is https ----------

test('G2: every city in the live registry has a static registry entry with an https feedUrl', () => {
  for (const live of LIVE_FEEDS) {
    const staticEntry = gtfsFeedForCity(live.city);
    assert.ok(staticEntry, 'Live city ' + live.city + ' has no static registry entry');
    assert.ok(
      staticEntry.feedUrl.startsWith('https://'),
      'Static feedUrl for ' + live.city + ' does not start with https://',
    );
  }
  // Helsinki specifically resolves through gtfsFeedForCity by catalog name.
  const helsinki = gtfsFeedForCity('Helsinki');
  assert.ok(helsinki);
  assert.equal(helsinki.agency, 'HSL');
  assert.ok(helsinki.feedUrl.startsWith('https://'));
});
