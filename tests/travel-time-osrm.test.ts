import { describe, it, expect } from 'vitest';
import {
  OSRM_DEFAULT_BASE_URL,
  OsrmRouter,
  OsrmTravelTimeProvider,
  benchTravelMinutes,
  catalogCandidateForTitle,
  catalogCoordsForTitle,
  parseOsrmDurationMin,
  type Coords,
  type OsrmFetch,
  type OsrmResponseLike,
} from '../src/services/travel-time-osrm';
import { resolveTravelMin } from '../src/services/travel-time';
import { computeLeaveBy } from '../src/core/leaveby';
import type { Item } from '../src/core/types';

// Fictional coordinates (map data, not anyone's location).
const A: Coords = { lat: 10.25, lng: 20.5 };
const B: Coords = { lat: 10.75, lng: 20.25 };
const C: Coords = { lat: 11.5, lng: 21.5 };

function okResponse(body: unknown): OsrmResponseLike {
  return { ok: true, status: 200, json: async () => body };
}

function routeBody(durationSeconds: number): unknown {
  return { code: 'Ok', routes: [{ duration: durationSeconds, distance: 4200 }] };
}

/** A fake fetch that records its URLs and answers from a handler. */
function fakeFetch(handler: (url: string) => OsrmResponseLike | Promise<OsrmResponseLike>) {
  const calls: string[] = [];
  const fetchFn: OsrmFetch = async (url) => {
    calls.push(url);
    return handler(url);
  };
  return { fetchFn, calls };
}

const CREATED = '2026-11-28T00:00:00.000Z';

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1',
    tripId: 'trip-1',
    dayId: 'day-1',
    kind: 'anchor',
    title: 'Grand Palace',
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: 60,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'maya',
    visibility: 'private',
    createdAtISO: CREATED,
    ...overrides,
  };
}

describe('OSRM default base URL', () => {
  it('defaults to the FOSSGIS routing server, never the OSRM demo server', () => {
    // router.project-osrm.org is a development demo with no production
    // standing; the shipped default is routing.openstreetmap.de, which
    // speaks the identical OSRM API under FOSSGIS fair use terms.
    expect(OSRM_DEFAULT_BASE_URL).toBe('https://routing.openstreetmap.de/routed-car');
  });
});

describe('OsrmRouter', () => {
  it('returns the routed duration in minutes from a known OSRM payload', async () => {
    const { fetchFn, calls } = fakeFetch(() => okResponse(routeBody(900)));
    const router = new OsrmRouter(fetchFn);
    expect(await router.minutesBetweenCoords(A, B)).toBe(15);
    expect(calls).toHaveLength(1);
    // OSRM takes lng,lat pairs, semicolon separated.
    expect(calls[0]).toContain('/route/v1/driving/20.5,10.25;20.25,10.75');
    expect(calls[0]).toContain('overview=false');
  });

  it('caches per coordinate pair: a second call makes no second fetch', async () => {
    const { fetchFn, calls } = fakeFetch(() => okResponse(routeBody(600)));
    const router = new OsrmRouter(fetchFn);
    expect(await router.minutesBetweenCoords(A, B)).toBe(10);
    expect(await router.minutesBetweenCoords(A, B)).toBe(10);
    expect(calls).toHaveLength(1);
    // A different pair is a different cache entry.
    expect(await router.minutesBetweenCoords(A, C)).toBe(10);
    expect(calls).toHaveLength(2);
    // Direction matters: B to A is its own pair.
    expect(await router.minutesBetweenCoords(B, A)).toBe(10);
    expect(calls).toHaveLength(3);
  });

  it('shares one fetch between concurrent calls for the same pair', async () => {
    const { fetchFn, calls } = fakeFetch(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return okResponse(routeBody(300));
    });
    const router = new OsrmRouter(fetchFn);
    const [one, two] = await Promise.all([
      router.minutesBetweenCoords(A, B),
      router.minutesBetweenCoords(A, B),
    ]);
    expect(one).toBe(5);
    expect(two).toBe(5);
    expect(calls).toHaveLength(1);
  });

  it('returns unknown when either end has no valid coordinates, with no fetch', async () => {
    const { fetchFn, calls } = fakeFetch(() => okResponse(routeBody(600)));
    const router = new OsrmRouter(fetchFn);
    expect(await router.minutesBetweenCoords(null, B)).toBeNull();
    expect(await router.minutesBetweenCoords(A, null)).toBeNull();
    expect(await router.minutesBetweenCoords({ lat: 999, lng: 0 }, B)).toBeNull();
    expect(await router.minutesBetweenCoords({ lat: Number.NaN, lng: 0 }, B)).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('returns unknown on a network error, never a fallback estimate', async () => {
    const { fetchFn } = fakeFetch(() => {
      throw new Error('network down');
    });
    const router = new OsrmRouter(fetchFn);
    expect(await router.minutesBetweenCoords(A, B)).toBeNull();
  });

  it('returns unknown on a non OK response', async () => {
    const { fetchFn } = fakeFetch(() => ({
      ok: false,
      status: 503,
      json: async () => routeBody(600),
    }));
    const router = new OsrmRouter(fetchFn);
    expect(await router.minutesBetweenCoords(A, B)).toBeNull();
  });

  it('returns unknown when the response has no route', async () => {
    const noRoute = fakeFetch(() => okResponse({ code: 'NoRoute', routes: [] }));
    expect(await new OsrmRouter(noRoute.fetchFn).minutesBetweenCoords(A, B)).toBeNull();
    const emptyRoutes = fakeFetch(() => okResponse({ code: 'Ok', routes: [] }));
    expect(await new OsrmRouter(emptyRoutes.fetchFn).minutesBetweenCoords(A, B)).toBeNull();
    const garbage = fakeFetch(() => okResponse('not an object'));
    expect(await new OsrmRouter(garbage.fetchFn).minutesBetweenCoords(A, B)).toBeNull();
    const badDuration = fakeFetch(() => okResponse({ code: 'Ok', routes: [{ duration: -3 }] }));
    expect(await new OsrmRouter(badDuration.fetchFn).minutesBetweenCoords(A, B)).toBeNull();
  });

  it('returns unknown on timeout when the request never settles', async () => {
    const { fetchFn, calls } = fakeFetch(
      () => new Promise<OsrmResponseLike>(() => undefined),
    );
    const router = new OsrmRouter(fetchFn, { timeoutMs: 20 });
    expect(await router.minutesBetweenCoords(A, B)).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('holds a failure only for the cooldown: after it lapses a failed pair is fetched again and a later success resolves', async () => {
    let attempts = 0;
    const { fetchFn, calls } = fakeFetch(() => {
      attempts += 1;
      if (attempts === 1) {
        return { ok: false, status: 503, json: async () => routeBody(600) };
      }
      return okResponse(routeBody(600));
    });
    const router = new OsrmRouter(fetchFn, { failureCooldownMs: 10 });
    expect(await router.minutesBetweenCoords(A, B)).toBeNull();
    expect(calls).toHaveLength(1);
    // The failure is served from cache only for the cooldown; once
    // it lapses the next ask retries.
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(await router.minutesBetweenCoords(A, B)).toBe(10);
    expect(calls).toHaveLength(2);
    // The success is cached as before.
    expect(await router.minutesBetweenCoords(A, B)).toBe(10);
    expect(calls).toHaveLength(2);
  });

  it('shares one fetch between concurrent calls for a failed pair, holds the failure for the cooldown, then retries', async () => {
    const { fetchFn, calls } = fakeFetch(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      throw new Error('network down');
    });
    const router = new OsrmRouter(fetchFn, { failureCooldownMs: 10 });
    const [one, two] = await Promise.all([
      router.minutesBetweenCoords(A, B),
      router.minutesBetweenCoords(A, B),
    ]);
    expect(one).toBeNull();
    expect(two).toBeNull();
    expect(calls).toHaveLength(1);
    // Inside the cooldown a re-ask is the same cached failure, not
    // a fresh request: an outage must not turn a render loop into
    // one request per render.
    expect(await router.minutesBetweenCoords(A, B)).toBeNull();
    expect(calls).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(await router.minutesBetweenCoords(A, B)).toBeNull();
    expect(calls).toHaveLength(2);
  });

  it('returns unknown when a zero duration is reported for distinct coordinates, and keeps zero for identical coordinates', async () => {
    const { fetchFn } = fakeFetch(() => okResponse(routeBody(0)));
    const router = new OsrmRouter(fetchFn);
    expect(await router.minutesBetweenCoords(A, B)).toBeNull();
    expect(await router.minutesBetweenCoords(A, A)).toBe(0);
  });

  it('keeps a zero duration for distinct coordinates that name the same physical spot', async () => {
    // A hotel and its own restaurant next door: coordinates that
    // differ in the sixth decimal (about ten centimeters) are not
    // the same numbers, but a zero route between them is honest.
    const nextDoor: Coords = { lat: A.lat + 0.000001, lng: A.lng - 0.000001 };
    const { fetchFn } = fakeFetch(() => okResponse(routeBody(0)));
    const router = new OsrmRouter(fetchFn);
    expect(await router.minutesBetweenCoords(A, nextDoor)).toBe(0);
  });

  it('returns unknown when the fetch rejects after the timeout', async () => {
    const { fetchFn, calls } = fakeFetch(
      () =>
        new Promise<OsrmResponseLike>((_resolve, reject) => {
          setTimeout(() => reject(new Error('late network failure')), 30);
        }),
    );
    const router = new OsrmRouter(fetchFn, { timeoutMs: 10 });
    expect(await router.minutesBetweenCoords(A, B)).toBeNull();
    expect(calls).toHaveLength(1);
    // Let the late rejection land; it must not surface unhandled.
    await new Promise((resolve) => setTimeout(resolve, 40));
  });

  it('returns unknown when json() throws at the router level', async () => {
    const { fetchFn, calls } = fakeFetch(() => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('invalid json');
      },
    }));
    const router = new OsrmRouter(fetchFn);
    expect(await router.minutesBetweenCoords(A, B)).toBeNull();
    expect(calls).toHaveLength(1);
  });
});

describe('parseOsrmDurationMin', () => {
  it('converts seconds to minutes and rejects anything else', () => {
    expect(parseOsrmDurationMin(routeBody(1500))).toBe(25);
    expect(parseOsrmDurationMin(routeBody(0))).toBe(0);
    expect(parseOsrmDurationMin(null)).toBeNull();
    expect(parseOsrmDurationMin({ code: 'Ok' })).toBeNull();
    expect(parseOsrmDurationMin({ code: 'Ok', routes: [{ duration: 'fast' }] })).toBeNull();
  });
});

describe('catalog coordinate resolution', () => {
  it('resolves a catalog place by exact name, with its catalog coordinates', () => {
    const candidate = catalogCandidateForTitle('Wat Pho');
    expect(candidate?.id).toBe('bkk-wat-pho');
    const coords = catalogCoordsForTitle('Wat Pho');
    expect(coords).toEqual({ lat: candidate?.lat, lng: candidate?.lng });
  });

  it('resolves a needle title inside its city, and only there', () => {
    // A pastel de nata stop IS the Pastéis de Belém bakery (places.ts match).
    expect(catalogCandidateForTitle('Pastel de nata stop', 'Lisbon')?.id).toBe('lis-pasteis-belem');
    // With no city, a fragment matches nothing.
    expect(catalogCandidateForTitle('Pastel de nata stop')).toBeNull();
  });

  it('resolves nothing for a place that is not in the catalog', () => {
    expect(catalogCoordsForTitle('Some Unlisted Corner Cafe')).toBeNull();
    expect(catalogCoordsForTitle('')).toBeNull();
  });

  it('prefers the longest folded needle when a title names two places in a city', () => {
    // Wat Pho appears earlier in the Bangkok catalog, but the
    // Chatuchak needle is longer, so it wins over catalog order.
    expect(catalogCandidateForTitle('Wat Pho then Chatuchak Weekend Market', 'Bangkok')?.id).toBe(
      'bkk-chatuchak',
    );
  });

  it('resolves to null on a tie between distinct candidates in a city', () => {
    // "Borough Market" and "British Museum" are both 14 folded chars.
    expect(
      catalogCandidateForTitle('Borough Market and British Museum', 'London'),
    ).toBeNull();
  });

  it('matches a short needle like M+ only on a word boundary', () => {
    expect(catalogCandidateForTitle('M+ museum visit', 'Hong Kong')?.id).toBe('hkg-m');
    expect(catalogCandidateForTitle('M+', 'Hong Kong')?.id).toBe('hkg-m');
    // "m+" inside a longer word is not the museum.
    expect(catalogCandidateForTitle('Team+ lunch', 'Hong Kong')).toBeNull();
    expect(catalogCandidateForTitle('Cream+ dessert stop', 'Hong Kong')).toBeNull();
  });

  it('resolves nothing for the one catalog place with no fixed venue', () => {
    // The Rome pasta making class carries null coordinates in the catalog.
    expect(catalogCandidateForTitle('Pasta making class')?.lat).toBeNull();
    expect(catalogCoordsForTitle('Pasta making class')).toBeNull();
  });
});

describe('OsrmTravelTimeProvider through the seam', () => {
  it('routes between two catalog places and the minutes flow into leave by', async () => {
    const { fetchFn, calls } = fakeFetch(() => okResponse(routeBody(1500)));
    const provider = new OsrmTravelTimeProvider(fetchFn);
    const travelMin = await resolveTravelMin(provider, 'Grand Palace', 'Wat Pho');
    expect(travelMin).toBe(25);
    expect(calls).toHaveLength(1);
    // The URL carries the catalog coordinates of both Bangkok places.
    expect(calls[0]).toContain('100.491864,13.749351;100.492738,13.746346');

    const result = computeLeaveBy(makeItem({ title: 'Wat Pho' }), { travelMin }, { nowMin: 500, nowUtcMs: 0 });
    if (result.status === 'unknown') throw new Error('expected known');
    expect(result.travelMin).toBe(25);
    expect(result.leaveByMin).toBe(600 - 25 - 10);
  });

  it('exercises the city option through minutesBetween', async () => {
    const { fetchFn, calls } = fakeFetch(() => okResponse(routeBody(900)));
    const provider = new OsrmTravelTimeProvider(fetchFn, { city: 'Lisbon' });
    // "Pastel de nata stop" only resolves to a catalog place under
    // the Lisbon needle rules; without the city it matches nothing.
    expect(await provider.minutesBetween('Pastel de nata stop', 'Belém Tower')).toBe(15);
    expect(calls).toHaveLength(1);

    const noCity = new OsrmTravelTimeProvider(fetchFn);
    expect(await noCity.minutesBetween('Pastel de nata stop', 'Belém Tower')).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('never calls the provider network when either end lacks coordinates', async () => {
    const { fetchFn, calls } = fakeFetch(() => okResponse(routeBody(600)));
    const provider = new OsrmTravelTimeProvider(fetchFn);
    expect(await resolveTravelMin(provider, 'Grand Palace', 'Some Unlisted Corner Cafe')).toBeNull();
    expect(await resolveTravelMin(provider, 'Some Unlisted Corner Cafe', 'Wat Pho')).toBeNull();
    expect(await resolveTravelMin(provider, 'Pasta making class', 'Wat Pho')).toBeNull();
    expect(await provider.minutesBetween('', 'Wat Pho')).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('failure through the seam is unknown, so leave by stays unknown', async () => {
    const { fetchFn } = fakeFetch(() => ({
      ok: false,
      status: 500,
      json: async () => ({}),
    }));
    const provider = new OsrmTravelTimeProvider(fetchFn);
    const travelMin = await resolveTravelMin(provider, 'Grand Palace', 'Wat Pho');
    expect(travelMin).toBeNull();
    const result = computeLeaveBy(makeItem(), { travelMin }, { nowMin: 500, nowUtcMs: 0 });
    expect(result.status).toBe('unknown');
    if (result.status === 'unknown') expect(result.reason).toBe('travel-time-unknown');
  });
});

describe('bench travel supply', () => {
  it('consults the provider only for candidates with catalog coordinates', async () => {
    const { fetchFn, calls } = fakeFetch(() => okResponse(routeBody(720)));
    const provider = new OsrmTravelTimeProvider(fetchFn);
    const anchor = makeItem({ id: 'anchor-1', title: 'Grand Palace' });
    const routed = makeItem({ id: 'cand-1', kind: 'bench', title: 'Wat Pho' });
    const unlisted = makeItem({ id: 'cand-2', kind: 'bench', title: 'Some Unlisted Corner Cafe' });
    const noVenue = makeItem({ id: 'cand-3', kind: 'bench', title: 'Pasta making class' });

    const minutes = await benchTravelMinutes(provider, anchor, [routed, unlisted, noVenue], 'Bangkok');
    expect(minutes.get('cand-1')).toBe(12);
    expect(minutes.get('cand-2')).toBeNull();
    expect(minutes.get('cand-3')).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('consults nobody when the anchor itself has no coordinates', async () => {
    const { fetchFn, calls } = fakeFetch(() => okResponse(routeBody(720)));
    const provider = new OsrmTravelTimeProvider(fetchFn);
    const anchor = makeItem({ id: 'anchor-1', title: 'Some Unlisted Corner Cafe' });
    const candidate = makeItem({ id: 'cand-1', kind: 'bench', title: 'Wat Pho' });
    const minutes = await benchTravelMinutes(provider, anchor, [candidate]);
    expect(minutes.get('cand-1')).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('reuses the session cache across bench candidates on the same pair', async () => {
    const { fetchFn, calls } = fakeFetch(() => okResponse(routeBody(720)));
    const provider = new OsrmTravelTimeProvider(fetchFn);
    const anchor = makeItem({ id: 'anchor-1', title: 'Grand Palace' });
    const one = makeItem({ id: 'cand-1', kind: 'bench', title: 'Wat Pho' });
    const two = makeItem({ id: 'cand-2', kind: 'bench', title: 'Wat Pho' });
    const minutes = await benchTravelMinutes(provider, anchor, [one, two]);
    expect(minutes.get('cand-1')).toBe(12);
    expect(minutes.get('cand-2')).toBe(12);
    expect(calls).toHaveLength(1);
  });
});
