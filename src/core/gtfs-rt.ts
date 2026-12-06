// GTFS Realtime reader: a small protobuf decoder for the parts of a feed
// the app uses (trip updates and service alerts), plus pure helpers that
// answer "when is the next one" and "is this line disrupted". Pure: bytes
// in, plain objects out. A malformed or truncated feed never throws; it
// yields whatever decoded cleanly before the damage, and nothing at all
// for bytes that are not a feed. Field numbers follow the open GTFS
// Realtime specification.

export interface RtStopTime {
  stopId: string;
  /** Delay in seconds against the schedule, when the agency gives one. */
  delaySec: number | null;
  /** Predicted time as seconds since the Unix epoch, when given. */
  timeSec: number | null;
  skipped: boolean;
}

export interface RtTripUpdate {
  tripId: string;
  routeId: string;
  canceled: boolean;
  /** Whole trip delay in seconds, when the feed states one. */
  delaySec: number | null;
  stops: RtStopTime[];
}

export interface RtAlert {
  header: string;
  description: string;
  routeIds: string[];
  stopIds: string[];
  /** Raw GTFS-RT effect code (1 no service, 2 reduced, 3 significant delays ...). */
  effect: number;
}

export interface RtFeed {
  /** Feed time as seconds since the epoch, or 0 when absent. */
  timestampSec: number;
  trips: RtTripUpdate[];
  alerts: RtAlert[];
}

interface Field {
  num: number;
  wire: number;
  /** Varint value (wire 0), or null. */
  v: number | null;
  /** Length-delimited bytes (wire 2), or null. */
  b: Uint8Array | null;
}

class Reader {
  pos = 0;
  constructor(private readonly buf: Uint8Array) {}
  get done(): boolean {
    return this.pos >= this.buf.length;
  }
  /** Varint up to 2^53; a truncated or overlong one throws, caught by callers. */
  varint(): number {
    let result = 0;
    let mul = 1;
    for (let i = 0; i < 10; i++) {
      if (this.pos >= this.buf.length) throw new Error('truncated');
      const byte = this.buf[this.pos++];
      result += (byte & 0x7f) * mul;
      if ((byte & 0x80) === 0) return result;
      mul *= 128;
    }
    throw new Error('overlong varint');
  }
  field(): Field {
    const tag = this.varint();
    const num = Math.floor(tag / 8);
    const wire = tag % 8;
    if (wire === 0) return { num, wire, v: this.varint(), b: null };
    if (wire === 2) {
      const len = this.varint();
      if (this.pos + len > this.buf.length) throw new Error('truncated');
      const b = this.buf.subarray(this.pos, this.pos + len);
      this.pos += len;
      return { num, wire, v: null, b };
    }
    if (wire === 1) {
      this.pos += 8;
      if (this.pos > this.buf.length) throw new Error('truncated');
      return { num, wire, v: null, b: null };
    }
    if (wire === 5) {
      this.pos += 4;
      if (this.pos > this.buf.length) throw new Error('truncated');
      return { num, wire, v: null, b: null };
    }
    throw new Error('unsupported wire type');
  }
}

/** Every field of a message that decodes cleanly, stopping at damage. */
function fields(buf: Uint8Array): Field[] {
  const out: Field[] = [];
  const r = new Reader(buf);
  try {
    while (!r.done) out.push(r.field());
  } catch {
    // Keep what decoded before the damage.
  }
  return out;
}

const utf8 = new TextDecoder('utf-8');
const text = (f: Field): string => (f.b ? utf8.decode(f.b) : '');
/** protobuf int32/int64 as a signed number (negative values arrive as huge varints). */
const signed = (n: number): number => (n >= 2 ** 63 ? n - 2 ** 64 : n);

function stopTimeEvent(b: Uint8Array): { delaySec: number | null; timeSec: number | null } {
  let delaySec: number | null = null;
  let timeSec: number | null = null;
  for (const f of fields(b)) {
    if (f.num === 1 && f.v !== null) delaySec = signed(f.v);
    else if (f.num === 2 && f.v !== null) timeSec = signed(f.v);
  }
  return { delaySec, timeSec };
}

function stopTimeUpdate(b: Uint8Array): RtStopTime {
  const st: RtStopTime = { stopId: '', delaySec: null, timeSec: null, skipped: false };
  for (const f of fields(b)) {
    if (f.num === 4) st.stopId = text(f);
    else if ((f.num === 2 || f.num === 3) && f.b) {
      const ev = stopTimeEvent(f.b);
      // Departure is what a rider waits for; arrival fills in when it is absent.
      if (f.num === 3 || (st.delaySec === null && st.timeSec === null)) {
        st.delaySec = ev.delaySec ?? st.delaySec;
        st.timeSec = ev.timeSec ?? st.timeSec;
      }
    } else if (f.num === 5 && f.v === 1) st.skipped = true;
  }
  return st;
}

function tripUpdate(b: Uint8Array): RtTripUpdate {
  const t: RtTripUpdate = { tripId: '', routeId: '', canceled: false, delaySec: null, stops: [] };
  for (const f of fields(b)) {
    if (f.num === 1 && f.b) {
      for (const d of fields(f.b)) {
        if (d.num === 1) t.tripId = text(d);
        else if (d.num === 5) t.routeId = text(d);
        else if (d.num === 4 && d.v === 3) t.canceled = true;
      }
    } else if (f.num === 2 && f.b) t.stops.push(stopTimeUpdate(f.b));
    else if (f.num === 5 && f.v !== null) t.delaySec = signed(f.v);
  }
  return t;
}

function translated(b: Uint8Array, prefer = 'en'): string {
  let first = '';
  for (const f of fields(b)) {
    if (f.num !== 1 || !f.b) continue;
    let t = '';
    let lang = '';
    for (const d of fields(f.b)) {
      if (d.num === 1) t = text(d);
      else if (d.num === 2) lang = text(d);
    }
    if (!first) first = t;
    if (lang.toLowerCase().startsWith(prefer)) return t;
  }
  return first;
}

function alert(b: Uint8Array): RtAlert {
  const a: RtAlert = { header: '', description: '', routeIds: [], stopIds: [], effect: 0 };
  for (const f of fields(b)) {
    if (f.num === 5 && f.b) {
      for (const d of fields(f.b)) {
        if (d.num === 2) a.routeIds.push(text(d));
        else if (d.num === 5) a.stopIds.push(text(d));
      }
    } else if (f.num === 7 && f.v !== null) a.effect = f.v;
    else if (f.num === 10 && f.b) a.header = translated(f.b);
    else if (f.num === 11 && f.b) a.description = translated(f.b);
  }
  return a;
}

/** Decode a GTFS-RT FeedMessage. Anything unreadable gives an empty feed. */
export function decodeRtFeed(bytes: Uint8Array): RtFeed {
  const feed: RtFeed = { timestampSec: 0, trips: [], alerts: [] };
  for (const f of fields(bytes)) {
    if (f.num === 1 && f.b) {
      for (const h of fields(f.b)) if (h.num === 3 && h.v !== null) feed.timestampSec = h.v;
    } else if (f.num === 2 && f.b) {
      for (const e of fields(f.b)) {
        if (e.num === 3 && e.b) feed.trips.push(tripUpdate(e.b));
        else if (e.num === 5 && e.b) feed.alerts.push(alert(e.b));
      }
    }
  }
  return feed;
}

/** A stop id matches a wanted one exactly or as a child (platform) of it: "101N" for "101". */
export function stopMatches(rtStopId: string, wanted: string): boolean {
  if (!rtStopId || !wanted) return false;
  return rtStopId === wanted || (rtStopId.startsWith(wanted) && /^[NSEW]$/i.test(rtStopId.slice(wanted.length)));
}

export interface NextDeparture {
  timeSec: number;
  delaySec: number | null;
  tripId: string;
}

/**
 * The next departures at a stop on a route that are not before afterSec,
 * soonest first. Canceled trips and skipped stops are left out.
 */
export function nextDepartures(
  feed: RtFeed,
  q: { routeId: string; stopId: string; afterSec: number; limit?: number },
): NextDeparture[] {
  const out: NextDeparture[] = [];
  for (const t of feed.trips) {
    if (t.canceled || t.routeId !== q.routeId) continue;
    for (const s of t.stops) {
      if (s.skipped || s.timeSec === null || !stopMatches(s.stopId, q.stopId)) continue;
      if (s.timeSec >= q.afterSec) out.push({ timeSec: s.timeSec, delaySec: s.delaySec ?? t.delaySec, tripId: t.tripId });
    }
  }
  out.sort((a, b) => a.timeSec - b.timeSec);
  return out.slice(0, q.limit ?? 3);
}

/** Alerts that name this route, worst effect first. */
export function alertsForRoute(feed: RtFeed, routeId: string): RtAlert[] {
  return feed.alerts
    .filter((a) => a.header && a.routeIds.includes(routeId))
    .sort((a, b) => (b.effect === 1 ? 1 : 0) - (a.effect === 1 ? 1 : 0));
}
