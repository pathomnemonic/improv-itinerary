import { describe, expect, it } from 'vitest';
import {
  DayRouteService,
  parseDayRoute,
  parseDayTable,
} from '../src/services/day-route';
import { buildDayStops, type LatLng } from '../src/core/day-map';
import type { OsrmFetch } from '../src/services/travel-time-osrm';
import type { Item } from '../src/core/types';

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'bench',
    title: 'Item ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-01-01T00:00:00Z',
    ...patch,
  };
}

const A: LatLng = { lat: 38.6916, lng: -9.2159 };
const B: LatLng = { lat: 38.7139, lng: -9.1335 };
const C: LatLng = { lat: 38.7071, lng: -9.1459 };

function stops() {
  const one = item({ title: 'One', startMin: 540, endMin: 600 });
  const two = item({ title: 'Two', startMin: 630, endMin: 690 });
  const three = item({ title: 'Three', startMin: 720, endMin: 780 });
  const coords = new Map([
    [one.id, A],
    [two.id, B],
    [three.id, C],
  ]);
  return buildDayStops([one, two, three], (i) => coords.get(i.id) ?? null);
}

const ROUTE_BODY = {
  code: 'Ok',
  routes: [
    {
      distance: 9100,
      duration: 1500,
      geometry: {
        coordinates: [
          [-9.2159, 38.6916],
          [-9.18, 38.7],
          [-9.1335, 38.7139],
          [-9.1459, 38.7071],
        ],
      },
      legs: [
        { distance: 7600, duration: 900 },
        { distance: 1500, duration: 600 },
      ],
    },
  ],
};

const TABLE_BODY = {
  code: 'Ok',
  durations: [
    [0, 900, 700],
    [880, 0, 300],
    [720, 280, 0],
  ],
};

function fetchReturning(body: unknown, counter?: { calls: number }): OsrmFetch {
  return async () => {
    if (counter) counter.calls += 1;
    return { ok: true, status: 200, json: async () => body };
  };
}

function memoryStorage() {
  const backing = new Map<string, string>();
  return {
    backing,
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
  };
}

describe('parseDayRoute', () => {
  it('reads geometry as lat lng points and the per leg numbers', () => {
    const route = parseDayRoute(ROUTE_BODY, 3);
    expect(route).not.toBeNull();
    expect(route!.geometry[0]).toEqual({ lat: 38.6916, lng: -9.2159 });
    expect(route!.geometry).toHaveLength(4);
    expect(route!.legs).toEqual([
      { distanceM: 7600, durationSec: 900 },
      { distanceM: 1500, durationSec: 600 },
    ]);
    expect(route!.totalDistanceM).toBe(9100);
    expect(route!.totalDurationSec).toBe(1500);
  });

  it('rejects bodies with no route, a wrong leg count, or a non Ok code', () => {
    expect(parseDayRoute({ code: 'NoRoute', routes: [] }, 3)).toBeNull();
    expect(parseDayRoute({ code: 'Ok', routes: [] }, 3)).toBeNull();
    expect(
      parseDayRoute(
        { code: 'Ok', routes: [{ ...ROUTE_BODY.routes[0], legs: [{ distance: 1, duration: 1 }] }] },
        3,
      ),
    ).toBeNull();
    expect(parseDayRoute(null, 3)).toBeNull();
    expect(parseDayRoute('nope', 3)).toBeNull();
  });
});

describe('parseDayTable', () => {
  it('reads a full duration matrix', () => {
    expect(parseDayTable(TABLE_BODY, 3)).toEqual(TABLE_BODY.durations);
  });

  it('treats any unroutable pair as no matrix at all', () => {
    const withNull = {
      code: 'Ok',
      durations: [
        [0, null, 700],
        [880, 0, 300],
        [720, 280, 0],
      ],
    };
    expect(parseDayTable(withNull, 3)).toBeNull();
    expect(parseDayTable({ code: 'Ok', durations: [[0, 1]] }, 3)).toBeNull();
  });
});

describe('DayRouteService', () => {
  it('routes a day in one request and serves the second call from the device cache', async () => {
    const counter = { calls: 0 };
    const storage = memoryStorage();
    const service = new DayRouteService(fetchReturning(ROUTE_BODY, counter), { storage });
    const dayStops = stops();
    const first = await service.routeForStops(dayStops);
    expect(first?.totalDistanceM).toBe(9100);
    expect(counter.calls).toBe(1);
    // A fresh service over the same device storage reads the cache.
    const second = new DayRouteService(fetchReturning(ROUTE_BODY, counter), { storage });
    const again = await second.routeForStops(dayStops);
    expect(again?.totalDurationSec).toBe(1500);
    expect(counter.calls).toBe(1);
    expect(service.routeUrl(dayStops)).toContain('/route/v1/driving/');
    expect(service.routeUrl(dayStops)).toContain('overview=full');
  });

  it('keys a stop a hair below a zero line the same as a hair above it', async () => {
    const counter = { calls: 0 };
    const storage = memoryStorage();
    const nearZero = (lng: number) => {
      const one = item({ title: 'One', startMin: 540, endMin: 600 });
      const two = item({ title: 'Two', startMin: 630, endMin: 690 });
      const coords = new Map([
        [one.id, { lat: 0.5, lng }],
        [two.id, { lat: 0.6, lng: 0.2 }],
      ]);
      return buildDayStops([one, two], (i) => coords.get(i.id) ?? null);
    };
    // -0.0000001 prints as "-0.000000" and +0.0000001 as
    // "0.000000" under toFixed(6): without the key normalization
    // the same rounded place keys two different cache entries
    // and the second call below fetches again.
    const TWO_STOP_BODY = {
      code: 'Ok',
      routes: [
        {
          distance: 9100,
          duration: 1500,
          geometry: {
            coordinates: [
              [0, 0.5],
              [0.2, 0.6],
            ],
          },
          legs: [{ distance: 9100, duration: 1500 }],
        },
      ],
    };
    const service = new DayRouteService(fetchReturning(TWO_STOP_BODY, counter), { storage });
    await service.routeForStops(nearZero(-0.0000001));
    expect(counter.calls).toBe(1);
    const second = new DayRouteService(fetchReturning(TWO_STOP_BODY, counter), { storage });
    const again = await second.routeForStops(nearZero(0.0000001));
    expect(again?.totalDistanceM).toBe(9100);
    expect(counter.calls).toBe(1);
  });

  it('OFFLINE PATH: a failed request resolves to null, never a fabricated route', async () => {
    const failing: OsrmFetch = async () => {
      throw new Error('network down');
    };
    const service = new DayRouteService(failing, { storage: memoryStorage() });
    await expect(service.routeForStops(stops())).resolves.toBeNull();
    await expect(service.tableForStops(stops())).resolves.toBeNull();
    const notOk = new DayRouteService(
      async () => ({ ok: false, status: 503, json: async () => ({}) }),
      { storage: memoryStorage() },
    );
    await expect(notOk.routeForStops(stops())).resolves.toBeNull();
  });

  it('answers the table from one request and caches it', async () => {
    const counter = { calls: 0 };
    const storage = memoryStorage();
    const service = new DayRouteService(fetchReturning(TABLE_BODY, counter), { storage });
    const dayStops = stops();
    const matrix = await service.tableForStops(dayStops);
    expect(matrix?.[0][1]).toBe(900);
    const again = await service.tableForStops(dayStops);
    expect(again).toEqual(TABLE_BODY.durations);
    expect(counter.calls).toBe(1);
    expect(service.tableUrl(dayStops)).toContain('/table/v1/driving/');
  });

  it('needs at least two stops to route at all', async () => {
    const counter = { calls: 0 };
    const service = new DayRouteService(fetchReturning(ROUTE_BODY, counter), {
      storage: memoryStorage(),
    });
    const one = item({ title: 'Solo', startMin: 540, endMin: 600 });
    const single = buildDayStops([one], () => A);
    await expect(service.routeForStops(single)).resolves.toBeNull();
    await expect(service.tableForStops(single)).resolves.toBeNull();
    expect(counter.calls).toBe(0);
  });
});

describe('DayRouteService hardening', () => {
  it('rejects negative numbers and off-globe coordinates', () => {
    const bad = JSON.parse(JSON.stringify(ROUTE_BODY));
    bad.routes[0].legs[0].duration = -5;
    expect(parseDayRoute(bad, 3)).toBeNull();
    const off = JSON.parse(JSON.stringify(ROUTE_BODY));
    off.routes[0].geometry.coordinates[0] = [-9.2, 123];
    expect(parseDayRoute(off, 3)).toBeNull();
  });

  it('keeps routes from two routing servers apart', async () => {
    const counter = { calls: 0 };
    const storage = memoryStorage();
    const a = new DayRouteService(fetchReturning(ROUTE_BODY, counter), { storage, baseUrl: 'https://a.example' });
    const b = new DayRouteService(fetchReturning(ROUTE_BODY, counter), { storage, baseUrl: 'https://b.example' });
    await a.routeForStops(stops());
    await b.routeForStops(stops());
    expect(counter.calls).toBe(2);
  });

  it('does not refetch an unroutable day straight away', async () => {
    const counter = { calls: 0 };
    const service = new DayRouteService(fetchReturning({ code: 'NoRoute' }, counter), { storage: memoryStorage() });
    expect(await service.routeForStops(stops())).toBeNull();
    expect(await service.routeForStops(stops())).toBeNull();
    expect(counter.calls).toBe(1);
  });
});
