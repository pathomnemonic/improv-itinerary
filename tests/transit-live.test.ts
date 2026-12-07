import { describe, expect, it } from 'vitest';
import { alertsForRoute, decodeRtFeed, nextDepartures, stopMatches } from '../src/core/gtfs-rt';
import { LIVE_FEEDS, liveFeedForCity } from '../src/data/transit-live-registry';
import { LiveTransitService, liveLegLine, replanDelayMin, type LiveLegInfo } from '../src/services/transit-live';
import type { TransitLeg } from '../src/core/gtfs';

// A tiny protobuf writer, enough to build feeds the way agencies do.
const enc = new TextEncoder();
const varint = (n: number): number[] => {
  const out: number[] = [];
  let v = n;
  while (v >= 128) { out.push((v % 128) | 128); v = Math.floor(v / 128); }
  out.push(v);
  return out;
};
const vi = (num: number, n: number): number[] => [...varint(num * 8), ...varint(n)];
const ld = (num: number, b: number[] | string): number[] => {
  const bytes = typeof b === 'string' ? [...enc.encode(b)] : b;
  return [...varint(num * 8 + 2), ...varint(bytes.length), ...bytes];
};
const stu = (stop: string, time: number, delay?: number): number[] =>
  ld(2, [...ld(4, stop), ...ld(3, [...(delay !== undefined ? vi(1, delay) : []), ...vi(2, time)])]);
const trip = (id: string, route: string, stops: number[][], extra: number[] = []): number[] =>
  ld(2, [...ld(1, id), ...ld(3, [...ld(1, [...ld(1, id), ...ld(5, route)]), ...stops.flat(), ...extra])]);
const alertEntity = (route: string, header: string, effect: number): number[] =>
  ld(2, [...ld(1, 'a'), ...ld(5, [...ld(5, [...ld(2, route)]), ...vi(7, effect), ...ld(10, ld(1, [...ld(1, header), ...ld(2, 'en')]))])]);
const feed = (ts: number, ...entities: number[][]): Uint8Array =>
  new Uint8Array([...ld(1, [...ld(1, '2.0'), ...vi(3, ts)]), ...entities.flat()]);

const NOW = 1_800_000_000;
const leg: TransitLeg = { fromStopName: 'A', toStopName: 'B', routeName: 'Red', headwayMin: 6, line: 'Red from A to B.', routeId: 'Red', fromStopId: 'S1' };

describe('GTFS-RT decoder', () => {
  it('reads trips, delays, cancellations and alerts', () => {
    const f = decodeRtFeed(feed(NOW, trip('t1', 'Red', [stu('S1', NOW + 300, 240)]), trip('t2', 'Red', [], vi(5, 0)), alertEntity('Red', 'Signal problems', 3)));
    expect(f.timestampSec).toBe(NOW);
    expect(f.trips[0]).toMatchObject({ tripId: 't1', routeId: 'Red' });
    expect(f.trips[0].stops[0]).toMatchObject({ stopId: 'S1', timeSec: NOW + 300, delaySec: 240 });
    expect(f.alerts[0]).toMatchObject({ header: 'Signal problems', routeIds: ['Red'], effect: 3 });
  });
  it('never throws on garbage or truncation', () => {
    expect(decodeRtFeed(new Uint8Array([255, 255, 255]))).toEqual({ timestampSec: 0, trips: [], alerts: [] });
    const good = feed(NOW, trip('t1', 'Red', [stu('S1', NOW + 60)]));
    expect(decodeRtFeed(good.subarray(0, good.length - 3)).timestampSec).toBe(NOW);
    expect(decodeRtFeed(new Uint8Array())).toEqual({ timestampSec: 0, trips: [], alerts: [] });
  });
  it('matches platform child stops and orders departures', () => {
    expect(stopMatches('101N', '101')).toBe(true);
    expect(stopMatches('1010', '101')).toBe(false);
    const f = decodeRtFeed(feed(NOW, trip('late', 'R', [stu('101N', NOW + 900)]), trip('soon', 'R', [stu('101S', NOW + 120)]), trip('past', 'R', [stu('101N', NOW - 500)])));
    expect(nextDepartures(f, { routeId: 'R', stopId: '101', afterSec: NOW }).map((d) => d.tripId)).toEqual(['soon', 'late']);
    expect(alertsForRoute(f, 'R')).toEqual([]);
  });
});

describe('registry', () => {
  it('has one entry per city with an https url and no key in it', () => {
    const cities = LIVE_FEEDS.map((e) => e.city.toLowerCase());
    expect(new Set(cities).size).toBe(cities.length);
    for (const e of LIVE_FEEDS) {
      expect(e.tripUpdatesUrl.startsWith('https://')).toBe(true);
      expect(`${e.tripUpdatesUrl}${e.alertsUrl ?? ''}`).not.toMatch(/key=|token=|apikey/i);
    }
    expect(liveFeedForCity(' boston ')?.agency).toBe('MBTA');
    expect(liveFeedForCity('Atlantis')).toBeNull();
  });
});

describe('LiveTransitService', () => {
  const ok = (bytes: Uint8Array) => async () => ({ ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer });
  const good = feed(NOW, trip('t1', 'Red', [stu('S1', NOW + 300, 700)]), alertEntity('Red', 'Signal problems', 3));
  const svc = (f: ConstructorParameters<typeof LiveTransitService>[0], native = true, proxy: string | null = 'https://proxy.example/transit') => new LiveTransitService(f, native, () => NOW * 1000, proxy);

  it('answers live with times, delay and alerts', async () => {
    const info = await svc(ok(good)).forLeg('Boston', leg, NOW);
    expect(info.status).toBe('live');
    expect(info.departuresSec).toEqual([NOW + 300]);
    expect(info.delaySec).toBe(700);
    expect(info.alerts).toEqual(['Signal problems']);
    expect(replanDelayMin(info)).toBe(12);
    expect(liveLegLine(info, (s) => 'T' + (s - NOW))).toContain('12 min late');
  });
  it('falls back to the timetable and says why', async () => {
    expect((await svc(ok(good)).forLeg('Atlantis', leg, NOW)).reason).toBe('no-feed');
    expect((await svc(ok(good), false, null).forLeg('Boston', leg, NOW)).reason).toBe('web-blocked');
    const down = async () => { throw new Error('offline'); };
    expect((await svc(down).forLeg('Boston', leg, NOW)).reason).toBe('offline');
    const old = feed(NOW - 3600, trip('t1', 'Red', [stu('S1', NOW + 300)]));
    expect((await svc(ok(old)).forLeg('Boston', leg, NOW)).reason).toBe('stale');
    const other = feed(NOW, trip('t1', 'Blue', [stu('S1', NOW + 300)]));
    const none = await svc(ok(other)).forLeg('Boston', leg, NOW);
    expect(none.reason).toBe('no-match');
    expect(liveLegLine(none, String)).toMatch(/^Timetable only/);
    expect(replanDelayMin(none)).toBe(0);
  });
  it('a browser reads through the proxy by exact registry address; native reads direct', async () => {
    const seen: string[] = [];
    const spy = async (url: string) => { seen.push(url); return ok(good)(); };
    expect((await svc(spy, false).forLeg('Boston', leg, NOW)).status).toBe('live');
    expect(seen.length).toBeGreaterThan(0);
    for (const u of seen) {
      expect(u.startsWith('https://proxy.example/transit?url=')).toBe(true);
      expect(decodeURIComponent(u.split('?url=')[1])).toMatch(/^https:\/\/cdn\.mbta\.com\/realtime\//);
    }
    seen.length = 0;
    await svc(spy, true).forLeg('Boston', leg, NOW);
    expect(seen.every((u) => u.startsWith('https://cdn.mbta.com/'))).toBe(true);
  });
  it('does not cache a failure', async () => {
    let calls = 0;
    const flaky = async () => { calls++; if (calls <= 1) throw new Error('x'); return ok(good)(); };
    const s = svc(flaky as never);
    expect((await s.forLeg('Boston', leg, NOW)).status).toBe('scheduled');
    expect((await s.forLeg('Boston', leg, NOW)).status).toBe('live');
  });
  it('only an agency stated delay of ten minutes or more replans', () => {
    const base: LiveLegInfo = { status: 'live', reason: null, departuresSec: [1], delaySec: 599, alerts: [], agency: 'X' };
    expect(replanDelayMin(base)).toBe(0);
    expect(replanDelayMin({ ...base, delaySec: null })).toBe(0);
  });
});
