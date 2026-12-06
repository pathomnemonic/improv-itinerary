// GTFS static feed parsing and the small questions the app asks of a
// feed: the nearest stop to a point, how often a route leaves a stop,
// and whether one route ride connects two points. Pure functions over
// already unzipped feed text (services/gtfs-feed.ts does the fetch and
// the unzip). A city with no feed, or a pair of points no single route
// serves, yields null: no transit leg is shown rather than an invented
// one.

// ---------- CSV ----------

/**
 * Parse CSV text with a header row into one record per data row.
 * Handles quoted fields containing commas, escaped quotes ("" inside
 * a quoted field), and CRLF or LF line endings. A trailing empty line
 * is ignored. Short rows leave the missing fields absent; extra fields
 * beyond the header are dropped.
 */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;
  const endField = () => {
    row.push(field);
    field = '';
    fieldStarted = false;
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
    } else if (ch === ',') {
      endField();
    } else if (ch === '\n') {
      endRow();
    } else if (ch === '\r') {
      // Part of a CRLF pair (or a lone CR): the LF, when present,
      // ends the row; a lone CR ends it here.
      if (text[i + 1] !== '\n') endRow();
    } else {
      field += ch;
      fieldStarted = true;
    }
  }
  // Flush the last row when the text does not end with a newline.
  if (fieldStarted || field !== '' || row.length > 0) endRow();
  // Drop fully empty rows (a trailing blank line, blank separators).
  const data = rows.filter((r) => !(r.length === 1 && r[0] === ''));
  if (data.length === 0) return [];
  const header = data[0];
  const records: Record<string, string>[] = [];
  for (const r of data.slice(1)) {
    const record: Record<string, string> = {};
    for (let c = 0; c < header.length && c < r.length; c += 1) {
      record[header[c]] = r[c];
    }
    records.push(record);
  }
  return records;
}

// ---------- Feed shapes ----------

export interface GtfsStop {
  stopId: string;
  name: string;
  lat: number;
  lng: number;
}

export interface GtfsRoute {
  routeId: string;
  shortName: string;
  longName: string;
}

export interface GtfsTrip {
  tripId: string;
  routeId: string;
  serviceId: string;
  directionId: number;
}

export interface GtfsStopTime {
  tripId: string;
  stopId: string;
  arrivalSec: number;
  departureSec: number;
  stopSequence: number;
}

export interface GtfsFeed {
  stops: GtfsStop[];
  routes: GtfsRoute[];
  trips: GtfsTrip[];
  stopTimes: GtfsStopTime[];
}

// GTFS times are "HH:MM:SS" counted from the start of the service
// day, so the hour may exceed 24 (a 1 AM trip on the previous service
// day reads 25:00:00). Returns seconds, or null when unparseable.
function parseGtfsTimeSec(value: string | undefined): number | null {
  if (value === undefined) return null;
  const match = /^(\d+):(\d{1,2}):(\d{1,2})$/.exec(value.trim());
  if (!match) return null;
  const sec = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  return Number.isFinite(sec) ? sec : null;
}

/**
 * Build a feed from unzipped file texts keyed by file name. A missing
 * file means an empty list for that part. Stop rows without a usable
 * id or coordinates, and stop time rows with unparseable times, are
 * skipped: a partial feed still answers what it can.
 */
export function parseGtfsFiles(files: { [name: string]: string }): GtfsFeed {
  const stops: GtfsStop[] = [];
  for (const row of parseCsv(files['stops.txt'] ?? '')) {
    const lat = Number(row['stop_lat']);
    const lng = Number(row['stop_lon']);
    if (!row['stop_id'] || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    stops.push({
      stopId: row['stop_id'],
      name: row['stop_name'] ?? '',
      lat,
      lng,
    });
  }
  const routes: GtfsRoute[] = [];
  for (const row of parseCsv(files['routes.txt'] ?? '')) {
    if (!row['route_id']) continue;
    routes.push({
      routeId: row['route_id'],
      shortName: row['route_short_name'] ?? '',
      longName: row['route_long_name'] ?? '',
    });
  }
  const trips: GtfsTrip[] = [];
  for (const row of parseCsv(files['trips.txt'] ?? '')) {
    if (!row['trip_id'] || !row['route_id']) continue;
    const direction = Number(row['direction_id']);
    trips.push({
      tripId: row['trip_id'],
      routeId: row['route_id'],
      serviceId: row['service_id'] ?? '',
      directionId: Number.isFinite(direction) ? direction : 0,
    });
  }
  const stopTimes: GtfsStopTime[] = [];
  for (const row of parseCsv(files['stop_times.txt'] ?? '')) {
    const arrivalSec = parseGtfsTimeSec(row['arrival_time']);
    const departureSec = parseGtfsTimeSec(row['departure_time']);
    const stopSequence = Number(row['stop_sequence']);
    if (!row['trip_id'] || !row['stop_id']) continue;
    if (arrivalSec === null || departureSec === null) continue;
    if (!Number.isFinite(stopSequence)) continue;
    stopTimes.push({
      tripId: row['trip_id'],
      stopId: row['stop_id'],
      arrivalSec,
      departureSec,
      stopSequence,
    });
  }
  return { stops, routes, trips, stopTimes };
}

// ---------- Questions over a feed ----------

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The closest stop in the feed to a point, or null when the feed has no stops. */
export function nearestStop(
  feed: GtfsFeed,
  lat: number,
  lng: number,
): GtfsStop | null {
  let best: GtfsStop | null = null;
  let bestMeters = Infinity;
  for (const stop of feed.stops) {
    const meters = haversineMeters({ lat, lng }, stop);
    if (meters < bestMeters) {
      bestMeters = meters;
      best = stop;
    }
  }
  return best;
}

/**
 * The typical gap, in whole minutes, between departures of one route
 * at one stop around a moment: departures from half an hour before to
 * two hours after atSec, the median gap between consecutive ones.
 * Trips are filtered to serviceIds when a set is given (the caller
 * resolves which services run on the day in question). Null when
 * fewer than two departures fall in the window: a headway computed
 * from one departure would be a guess.
 */
export function headwayMinForRoute(
  feed: GtfsFeed,
  routeId: string,
  stopId: string,
  atSec: number,
  serviceIds: ReadonlySet<string> | null,
): number | null {
  const tripIds = new Set<string>();
  for (const trip of feed.trips) {
    if (trip.routeId !== routeId) continue;
    if (serviceIds !== null && !serviceIds.has(trip.serviceId)) continue;
    tripIds.add(trip.tripId);
  }
  const departures: number[] = [];
  for (const st of feed.stopTimes) {
    if (st.stopId !== stopId || !tripIds.has(st.tripId)) continue;
    if (st.departureSec < atSec - 1800 || st.departureSec > atSec + 7200) continue;
    departures.push(st.departureSec);
  }
  departures.sort((a, b) => a - b);
  if (departures.length < 2) return null;
  const gaps: number[] = [];
  for (let i = 1; i < departures.length; i += 1) {
    const gap = departures[i] - departures[i - 1];
    if (gap > 0) gaps.push(gap);
  }
  if (gaps.length === 0) return null;
  gaps.sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  const median =
    gaps.length % 2 === 1 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  return Math.round(median / 60);
}

export interface TransitLeg {
  fromStopName: string;
  toStopName: string;
  routeName: string;
  headwayMin: number | null;
  line: string;
  /** Ids a live feed is matched on; absent on legs built before they existed. */
  routeId?: string;
  fromStopId?: string;
}

/**
 * A one ride transit leg between two points, or null when no single
 * trip in the feed serves the nearest stop to each point in the right
 * order. Among the routes that do connect them, one with a computable
 * headway at the boarding stop is preferred. The line is one plain
 * sentence, with the headway clause only when a headway was computed.
 */
export function transitLegBetween(
  feed: GtfsFeed,
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  atSec: number,
): TransitLeg | null {
  const fromStop = nearestStop(feed, from.lat, from.lng);
  const toStop = nearestStop(feed, to.lat, to.lng);
  if (fromStop === null || toStop === null) return null;
  if (fromStop.stopId === toStop.stopId) return null;

  // Stop sequences per trip at each end: a trip connects the points
  // when it stops at the from stop before the to stop.
  const seqAt = (stopId: string): Map<string, number> => {
    const map = new Map<string, number>();
    for (const st of feed.stopTimes) {
      if (st.stopId === stopId) map.set(st.tripId, st.stopSequence);
    }
    return map;
  };
  const fromSeq = seqAt(fromStop.stopId);
  const toSeq = seqAt(toStop.stopId);
  const tripById = new Map(feed.trips.map((t) => [t.tripId, t]));
  const routeIds: string[] = [];
  for (const [tripId, seq] of fromSeq) {
    const other = toSeq.get(tripId);
    if (other === undefined || seq >= other) continue;
    const trip = tripById.get(tripId);
    if (trip && !routeIds.includes(trip.routeId)) routeIds.push(trip.routeId);
  }
  if (routeIds.length === 0) return null;

  let chosenRouteId = routeIds[0];
  let chosenHeadway: number | null = null;
  for (const routeId of routeIds) {
    const headway = headwayMinForRoute(feed, routeId, fromStop.stopId, atSec, null);
    if (headway !== null) {
      chosenRouteId = routeId;
      chosenHeadway = headway;
      break;
    }
  }
  if (chosenHeadway === null) {
    chosenHeadway = headwayMinForRoute(
      feed,
      chosenRouteId,
      fromStop.stopId,
      atSec,
      null,
    );
  }

  const route = feed.routes.find((r) => r.routeId === chosenRouteId);
  const routeName = route?.shortName || route?.longName || chosenRouteId;
  const base = `${routeName} from ${fromStop.name} to ${toStop.name}`;
  const line =
    chosenHeadway !== null
      ? `${base}, about every ${chosenHeadway} minutes.`
      : `${base}.`;
  return {
    fromStopName: fromStop.name,
    toStopName: toStop.name,
    routeName,
    headwayMin: chosenHeadway,
    line,
    routeId: chosenRouteId,
    fromStopId: fromStop.stopId,
  };
}
