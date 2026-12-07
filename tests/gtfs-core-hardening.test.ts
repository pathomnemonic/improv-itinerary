import { describe, expect, it } from 'vitest';
import { headwayMinForRoute, nearestStop, parseCsv, parseGtfsFiles, transitLegBetween } from '../src/core/gtfs';

const stopsTxt = 'stop_id,stop_name,stop_lat,stop_lon\nA,Alpha,59.9100,10.7500\nB,Beta,59.9200,10.7600\nZ,Far,0,0\n';

describe('gtfs csv and parse hardening', () => {
  it('strips a BOM from the first header', () => {
    expect(parseCsv('﻿stop_id,stop_name\nA,Alpha\n')[0]['stop_id']).toBe('A');
  });
  it('normalizes CRLF inside quoted fields', () => {
    expect(parseCsv('a,b\r\n"x\r\ny",z\r\n')[0]['a']).toBe('x\ny');
  });
  it('keeps the first of a repeated header', () => {
    expect(parseCsv('a,a\n1,2\n')[0]['a']).toBe('1');
  });
  it('skips empty and out of range coordinates and bad clock fields', () => {
    const feed = parseGtfsFiles({
      'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nE,Empty,,\nR,Range,95,10\nOK,Fine,10,10\n',
      'stop_times.txt': 'trip_id,stop_id,arrival_time,departure_time,stop_sequence\nt,OK,12:99:00,12:99:00,1\nt,OK,12:10:00,12:10:00,\nt,OK,12:10:00,12:10:00,2\n',
    });
    expect(feed.stops.map((s) => s.stopId)).toEqual(['OK']);
    expect(feed.stopTimes).toHaveLength(1);
  });
});

describe('gtfs questions', () => {
  const feed = parseGtfsFiles({
    'stops.txt': stopsTxt,
    'routes.txt': 'route_id,route_short_name\nR1,1\nR2,2\n',
    'trips.txt': 'trip_id,route_id,service_id,direction_id\nt1,R1,wk,0\nt2,R1,wk,0\nt3,R2,wk,0\nt4,R2,wk,0\nt5,R2,wk,0\nloop,R1,wk,0\n',
    'stop_times.txt':
      'trip_id,stop_id,arrival_time,departure_time,stop_sequence\n' +
      't1,A,10:00:00,10:00:00,1\nt1,B,10:10:00,10:10:00,2\n' +
      't2,A,10:20:00,10:20:00,1\nt2,B,10:30:00,10:30:00,2\n' +
      't3,A,10:00:00,10:00:00,1\nt3,B,10:10:00,10:10:00,2\n' +
      't4,A,10:05:00,10:05:00,1\nt4,B,10:15:00,10:15:00,2\n' +
      't5,A,10:10:00,10:10:00,1\nt5,B,10:20:00,10:20:00,2\n',
  });

  it('caps how far a nearest stop may be', () => {
    expect(nearestStop(feed, 40, 10)).toBeNull();
    expect(nearestStop(feed, 59.9101, 10.7501)?.stopId).toBe('A');
  });

  it('prefers the route with the best headway and never says every 0 minutes', () => {
    const leg = transitLegBetween(feed, { lat: 59.91, lng: 10.75 }, { lat: 59.92, lng: 10.76 }, 10 * 3600);
    expect(leg?.routeId).toBe('R2');
    expect(leg?.headwayMin).toBe(5);
  });

  it('floors a very short headway at one minute', () => {
    const f = parseGtfsFiles({
      'stops.txt': stopsTxt,
      'trips.txt': 'trip_id,route_id,service_id\na,R,s\nb,R,s\n',
      'stop_times.txt': 'trip_id,stop_id,arrival_time,departure_time,stop_sequence\na,A,10:00:00,10:00:00,1\nb,A,10:00:20,10:00:20,1\n',
    });
    expect(headwayMinForRoute(f, 'R', 'A', 10 * 3600, null)).toBe(1);
  });

  it('lets a loop trip that visits a stop twice form a leg, and honours service days', () => {
    const f = parseGtfsFiles({
      'stops.txt': stopsTxt,
      'routes.txt': 'route_id,route_short_name\nL,Loop\n',
      'trips.txt': 'trip_id,route_id,service_id\nloop,L,wk\n',
      'stop_times.txt':
        'trip_id,stop_id,arrival_time,departure_time,stop_sequence\nloop,A,10:00:00,10:00:00,1\nloop,B,10:05:00,10:05:00,2\nloop,A,10:10:00,10:10:00,3\n',
    });
    const from = { lat: 59.92, lng: 10.76 };
    const to = { lat: 59.91, lng: 10.75 };
    expect(transitLegBetween(f, from, to, 36000)?.routeName).toBe('Loop');
    expect(transitLegBetween(f, from, to, 36000, new Set(['weekend']))).toBeNull();
  });
});

import { GtfsFeedService, unzipGtfsDetailed } from '../src/services/gtfs-feed';

function storedZip(entries: [string, string][]): Uint8Array {
  const enc = new TextEncoder();
  const locals: number[][] = [];
  const centrals: number[][] = [];
  let offset = 0;
  const u16 = (n: number) => [n & 255, (n >> 8) & 255];
  const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  for (const [name, text] of entries) {
    const nm = Array.from(enc.encode(name));
    const data = Array.from(enc.encode(text));
    const local = [0x50, 0x4b, 3, 4, ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nm.length), ...u16(0), ...nm, ...data];
    const central = [0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...nm];
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const cd = centrals.flat();
  const eocd = [0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(entries.length), ...u16(entries.length), ...u32(cd.length), ...u32(offset), ...u16(0)];
  return new Uint8Array([...locals.flat(), ...cd, ...eocd]);
}

describe('gtfs feed service hardening', () => {
  it('matches entries by lower case bare name', async () => {
    const zip = storedZip([['feed/STOPS.TXT', stopsTxt], ['routes.txt', 'route_id\nR\n']]);
    const { files } = await unzipGtfsDetailed(new Blob([new Uint8Array(zip)]));
    expect(Object.keys(files).sort()).toEqual(['routes.txt', 'stops.txt']);
  });

  it('coalesces concurrent asks, caches, expires and evicts', async () => {
    let fetches = 0;
    let t = 0;
    const svc = new GtfsFeedService(
      async () => {
        fetches += 1;
        return { ok: true, blob: async () => new Blob([new Uint8Array(storedZip([['stops.txt', stopsTxt]]))]) };
      },
      { now: () => t },
    );
    const [a, b] = await Promise.all([svc.feedForCity('Boston'), svc.feedForCity('Boston')]);
    expect(a).toBe(b);
    expect(fetches).toBe(1);
    t += 13 * 3600 * 1000;
    await svc.feedForCity('Boston');
    expect(fetches).toBe(2);
  });

  it('does not promote an archive without stops.txt, logs it and backs off', async () => {
    let fetches = 0;
    let t = 0;
    const logged: string[] = [];
    const svc = new GtfsFeedService(
      async () => {
        fetches += 1;
        return { ok: true, blob: async () => new Blob([new Uint8Array(storedZip([['routes.txt', 'route_id\nR\n']]))]) };
      },
      { now: () => t, onError: (m) => logged.push(m) },
    );
    expect(await svc.feedForCity('Boston')).toBeNull();
    expect(await svc.feedForCity('Boston')).toBeNull();
    expect(fetches).toBe(1);
    expect(logged).toHaveLength(1);
    t += 61_000;
    await svc.feedForCity('Boston');
    expect(fetches).toBe(2);
  });
});
