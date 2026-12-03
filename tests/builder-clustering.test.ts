import { describe, it, expect } from 'vitest';
import {
  buildItinerary,
  ENERGY_BUDGET_MIN,
  haversineKm,
  travelAllowanceMin,
  type BuilderInput,
} from '../src/core/builder';
import { PLACE_CANDIDATES, type PlaceCandidate } from '../src/data/places';

function counterIds(): (prefix: string) => string {
  let n = 0;
  return (prefix: string) => prefix + '_' + (n += 1);
}

function pick(patch: Partial<PlaceCandidate>): PlaceCandidate {
  return {
    id: patch.id ?? 'pick',
    city: patch.city ?? 'Lisbon',
    country: patch.country ?? 'Portugal',
    name: patch.name ?? patch.id ?? 'Pick',
    gloss: patch.gloss ?? 'A place.',
    estimatedDurationMin: patch.estimatedDurationMin ?? 60,
    idealTimeOfDay: patch.idealTimeOfDay ?? 'any',
    popularity: patch.popularity ?? 3,
    tags: patch.tags ?? ['history'],
    indoor: patch.indoor ?? false,
    lat: patch.lat ?? null,
    lng: patch.lng ?? null,
  };
}

function baseInput(patch: Partial<BuilderInput>): BuilderInput {
  return {
    title: 'Test trip',
    createdBy: 'tester',
    createdAtISO: '2027-01-01T00:00:00.000Z',
    startDate: '2027-03-12',
    cities: [{ city: 'Lisbon', country: 'Portugal', nights: 1 }],
    picks: [],
    dishes: [],
    makeId: counterIds(),
    ...patch,
  };
}

function byStart(result: ReturnType<typeof buildItinerary>): string[] {
  return result.items
    .filter((i) => i.startMin !== null)
    .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0))
    .map((i) => i.title);
}

describe('haversine and travel allowance', () => {
  it('measures one degree of longitude on the equator at about 111 km', () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeGreaterThan(110);
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeLessThan(112);
  });

  it('charges each leg at the stated pace, rounded up, in start order', () => {
    // 0.1 degrees on the equator is about 11.1 km; at 12 km/h that is
    // about 56 minutes.
    const stops = [
      { startMin: 600, lat: 0, lng: 0.1 },
      { startMin: 480, lat: 0, lng: 0 },
    ];
    expect(travelAllowanceMin(stops)).toBe(56);
    expect(travelAllowanceMin([stops[0]])).toBe(0);
    expect(travelAllowanceMin([])).toBe(0);
  });
});

describe('geographic clustering', () => {
  it('chains nearby sights together within a window instead of zigzagging by popularity', () => {
    const result = buildItinerary(
      baseInput({
        picks: [
          pick({ id: 'alpha', idealTimeOfDay: 'morning', popularity: 5, lat: 0, lng: 0 }),
          pick({ id: 'bravo', idealTimeOfDay: 'morning', popularity: 4, lat: 0, lng: 0.2 }),
          pick({ id: 'charlie', idealTimeOfDay: 'morning', popularity: 3, lat: 0, lng: 0.02 }),
        ],
      }),
    );
    // Priority order alone would visit bravo before charlie; the chain
    // goes alpha -> charlie (about 2 km) -> bravo instead.
    expect(byStart(result)).toEqual(['alpha', 'charlie', 'bravo']);
  });

  it('never pulls a sight across its ideal time window to complete a chain', () => {
    const result = buildItinerary(
      baseInput({
        picks: [
          pick({ id: 'alpha', idealTimeOfDay: 'morning', popularity: 5, lat: 0, lng: 0 }),
          pick({ id: 'bravo', idealTimeOfDay: 'morning', popularity: 4, lat: 0, lng: 0.2 }),
          pick({ id: 'echo', idealTimeOfDay: 'evening', popularity: 5, lat: 0, lng: 0.01 }),
        ],
      }),
    );
    const echo = result.items.find((i) => i.title === 'echo')!;
    expect(echo.startMin).toBeGreaterThanOrEqual(1020);
    expect(byStart(result).slice(0, 2)).toEqual(['alpha', 'bravo']);
  });

  it('keeps candidates without coordinates in priority order at the end of their window group', () => {
    const result = buildItinerary(
      baseInput({
        picks: [
          pick({ id: 'alpha', idealTimeOfDay: 'morning', popularity: 5, lat: 0, lng: 0 }),
          pick({ id: 'bravo', idealTimeOfDay: 'morning', popularity: 4, lat: 0, lng: 0.02 }),
          pick({ id: 'no-coord-one', idealTimeOfDay: 'morning', popularity: 3 }),
          pick({ id: 'no-coord-two', idealTimeOfDay: 'morning', popularity: 2 }),
        ],
      }),
    );
    expect(byStart(result)).toEqual(['alpha', 'bravo', 'no-coord-one', 'no-coord-two']);
    expect(result.items.every((i) => i.kind === 'anchor')).toBe(true);
    // Only the alpha -> bravo leg is charged; the uncoorded stops add
    // no invented travel time.
    expect(result.dayLoads[0].travelMin).toBe(12);
  });
});

describe('energy budget', () => {
  it('overflows far flung sights to the bench even when their durations alone would fit', () => {
    // Five 100 minute sights: 500 timed minutes, under the old cap.
    // But they sit half a degree apart, so each hop costs about 278
    // minutes of travel and the day's load blows the budget after two.
    const picks = Array.from({ length: 5 }, (_, k) =>
      pick({ id: 'p' + k, idealTimeOfDay: 'any', estimatedDurationMin: 100, popularity: 4, lat: 0, lng: k * 0.5 }),
    );
    const result = buildItinerary(baseInput({ picks }));
    const anchors = result.items.filter((i) => i.kind === 'anchor');
    const bench = result.items.filter((i) => i.kind === 'bench');
    expect(anchors).toHaveLength(2);
    expect(bench).toHaveLength(3);
    const load = result.dayLoads[0];
    expect(load.timedMin).toBe(200);
    expect(load.travelMin).toBe(278);
    expect(load.loadMin).toBe(478);
    expect(load.budgetMin).toBe(ENERGY_BUDGET_MIN);
    expect(load.loadMin).toBeLessThanOrEqual(load.budgetMin);
  });

  it('reports a zero travel load for a day whose sights have no coordinates', () => {
    const result = buildItinerary(
      baseInput({
        picks: [pick({ id: 'one', idealTimeOfDay: 'morning', estimatedDurationMin: 90 })],
      }),
    );
    expect(result.dayLoads).toHaveLength(1);
    expect(result.dayLoads[0].timedMin).toBe(90);
    expect(result.dayLoads[0].travelMin).toBe(0);
    expect(result.dayLoads[0].loadMin).toBe(90);
  });
});

describe('catalog coordinates', () => {
  it('carries coordinates as a matched pair, present for the great majority of candidates', () => {
    let withCoords = 0;
    for (const c of PLACE_CANDIDATES) {
      expect(c.lat === null).toBe(c.lng === null);
      if (c.lat !== null && c.lng !== null) {
        withCoords += 1;
        expect(c.lat).toBeGreaterThanOrEqual(-90);
        expect(c.lat).toBeLessThanOrEqual(90);
        expect(c.lng).toBeGreaterThanOrEqual(-180);
        expect(c.lng).toBeLessThanOrEqual(180);
      }
    }
    expect(withCoords).toBeGreaterThanOrEqual(300);
  });
});
