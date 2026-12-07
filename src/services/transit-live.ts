// Live transit service. Reads one open GTFS Realtime feed for a city,
// bounded by a timeout, and turns it into one honest answer for a transit
// leg: live (with the next departures and any named alerts), or scheduled
// (the timetable line the app already had, with the reason live is absent).
// Never throws, never invents a time, and never caches a failure.

import { alertsForRoute, decodeRtFeed, nextDepartures, type RtFeed } from '../core/gtfs-rt';
import { liveFeedForCity, proxiedUrl, TRANSIT_PROXY_URL, type LiveFeedSource } from '../data/transit-live-registry';
import type { TransitLeg } from '../core/gtfs';

export type LiveFetch = (
  url: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<{ ok: boolean; arrayBuffer: () => Promise<ArrayBuffer> }>;

export const LIVE_FETCH_TIMEOUT_MS = 8_000;
/** A feed older than this is stale: reported as scheduled, not as live. */
export const LIVE_MAX_AGE_SEC = 300;
const CACHE_MS = 30_000;

export type LiveReason = 'no-feed' | 'web-blocked' | 'offline' | 'stale' | 'no-match';

export interface LiveLegInfo {
  status: 'live' | 'scheduled';
  /** Why live is absent, when status is scheduled. */
  reason: LiveReason | null;
  /** Next departures, epoch seconds, soonest first. */
  departuresSec: number[];
  /** Delay on the next departure in seconds, when the agency states one. */
  delaySec: number | null;
  alerts: string[];
  agency: string | null;
}

export class LiveTransitService {
  private cache = new Map<string, { at: number; tripUpdates: RtFeed; alerts: RtFeed | null }>();

  constructor(
    private readonly fetchBytes: LiveFetch,
    /** True on a native build, which can read feeds a browser may not. */
    private readonly native: boolean,
    private readonly nowMs: () => number = () => Date.now(),
    /** The proxy browsers read feeds through; null when there is none. */
    private readonly proxy: string | null = TRANSIT_PROXY_URL,
  ) {}

  private async read(url: string, source: LiveFeedSource): Promise<RtFeed | null> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), LIVE_FETCH_TIMEOUT_MS);
    try {
      // Native reads the agency directly. A browser goes through the proxy,
      // which names the exact registry address and adds the client header itself.
      const target = this.native ? url : proxiedUrl(url, this.proxy);
      if (!target) return null;
      const res = await this.fetchBytes(target, this.native ? { signal: ctl.signal, headers: source.headers } : { signal: ctl.signal });
      if (!res.ok) return null;
      return decodeRtFeed(new Uint8Array(await res.arrayBuffer()));
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async feeds(city: string, source: LiveFeedSource) {
    const hit = this.cache.get(city);
    if (hit && this.nowMs() - hit.at < CACHE_MS) return hit;
    const tripUpdates = await this.read(source.tripUpdatesUrl, source);
    if (!tripUpdates) return null;
    const alerts = source.alertsUrl ? await this.read(source.alertsUrl, source) : null;
    const entry = { at: this.nowMs(), tripUpdates, alerts };
    this.cache.set(city, entry);
    return entry;
  }

  /** What is true right now about a leg the timetable already described. */
  async forLeg(city: string, leg: TransitLeg, atSec: number): Promise<LiveLegInfo> {
    const scheduled = (reason: LiveReason, agency: string | null = null): LiveLegInfo => ({
      status: 'scheduled', reason, departuresSec: [], delaySec: null, alerts: [], agency,
    });
    const source = liveFeedForCity(city);
    if (!source) return scheduled('no-feed');
    if (!this.native && !source.web && !this.proxy) return scheduled('web-blocked', source.agency);
    if (!leg.routeId || !leg.fromStopId) return scheduled('no-match', source.agency);
    const got = await this.feeds(city, source);
    if (!got) return scheduled('offline', source.agency);
    const nowSec = Math.floor(this.nowMs() / 1000);
    if (got.tripUpdates.timestampSec && nowSec - got.tripUpdates.timestampSec > LIVE_MAX_AGE_SEC) {
      return scheduled('stale', source.agency);
    }
    const deps = nextDepartures(got.tripUpdates, { routeId: leg.routeId, stopId: leg.fromStopId, afterSec: Math.max(atSec, nowSec - 60), limit: 3 });
    const alerts = [
      ...new Set([...(got.alerts ? alertsForRoute(got.alerts, leg.routeId) : []), ...alertsForRoute(got.tripUpdates, leg.routeId)].map((a) => a.header)),
    ].slice(0, 2);
    if (deps.length === 0 && alerts.length === 0) return scheduled('no-match', source.agency);
    return {
      status: 'live',
      reason: null,
      departuresSec: deps.map((d) => d.timeSec),
      delaySec: deps[0]?.delaySec ?? null,
      alerts,
      agency: source.agency,
    };
  }
}

const REASON_TEXT: Record<LiveReason, string> = {
  'no-feed': 'Timetable only: no free live feed for this city yet.',
  'web-blocked': 'Timetable only: live times load in the phone app.',
  offline: 'Timetable only: live times could not load.',
  stale: 'Timetable only: the live feed is out of date.',
  'no-match': 'Timetable only: no live trips found for this line right now.',
};

/** The words shown under a transit leg. `clock` formats epoch seconds as a local time. */
export function liveLegLine(info: LiveLegInfo, clock: (epochSec: number) => string): string {
  if (info.status === 'scheduled') return info.reason ? REASON_TEXT[info.reason] : '';
  const parts: string[] = [];
  if (info.departuresSec.length) {
    parts.push('Live: next ' + info.departuresSec.map(clock).join(', '));
    if (info.delaySec !== null && Math.abs(info.delaySec) >= 120) {
      const m = Math.round(Math.abs(info.delaySec) / 60);
      parts.push(info.delaySec > 0 ? m + ' min late' : m + ' min early');
    }
  }
  for (const a of info.alerts) parts.push(a);
  return parts.join('. ') + (info.agency ? ' (' + info.agency + ')' : '');
}

/** Minutes late worth replanning around, or 0. Only an agency stated delay counts. */
export function replanDelayMin(info: LiveLegInfo): number {
  return info.status === 'live' && info.delaySec !== null && info.delaySec >= 600 ? Math.round(info.delaySec / 60) : 0;
}
