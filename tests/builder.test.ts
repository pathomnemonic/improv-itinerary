import { describe, it, expect } from 'vitest';
import type { Item } from '../src/core/types';
import { deriveDayTimes, timedItems } from '../src/core/derive';
import {
  benchOverflowLine,
  benchOverflowSummary,
  buildItinerary,
  MAX_TIMED_MIN_PER_DAY,
  type BuilderInput,
} from '../src/core/builder';
import {
  PLACE_CANDIDATES,
  DISH_SEEDS,
  candidatesForCity,
  dishesForCountry,
  shortNameForTitle,
  type PlaceCandidate,
} from '../src/data/places';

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

function itemsOn(items: Item[], dayId: string): Item[] {
  return items.filter((i) => i.dayId === dayId);
}

function timedMinutes(items: Item[]): number {
  return items
    .filter((i) => i.startMin !== null)
    .reduce((sum, i) => sum + ((i.endMin ?? i.startMin ?? 0) - (i.startMin ?? 0)), 0);
}

describe('assembly windows', () => {
  it('places morning picks before noon, afternoon picks midday, evening picks after 17:00', () => {
    const result = buildItinerary(
      baseInput({
        picks: [
          pick({ id: 'm', idealTimeOfDay: 'morning', estimatedDurationMin: 60 }),
          pick({ id: 'a', idealTimeOfDay: 'afternoon', estimatedDurationMin: 60 }),
          pick({ id: 'e', idealTimeOfDay: 'evening', estimatedDurationMin: 60 }),
        ],
      }),
    );
    const byTitle = new Map(result.items.map((i) => [i.title, i]));
    expect(byTitle.get('m')!.startMin).toBeLessThan(720);
    expect(byTitle.get('a')!.startMin).toBeGreaterThanOrEqual(720);
    expect(byTitle.get('a')!.startMin).toBeLessThan(1020);
    expect(byTitle.get('e')!.startMin).toBeGreaterThanOrEqual(1020);
    expect(result.items.every((i) => i.kind === 'anchor')).toBe(true);
  });

  it('orders within a window by popularity first', () => {
    const result = buildItinerary(
      baseInput({
        picks: [
          pick({ id: 'low', idealTimeOfDay: 'morning', popularity: 2, estimatedDurationMin: 60 }),
          pick({ id: 'high', idealTimeOfDay: 'morning', popularity: 5, estimatedDurationMin: 60 }),
        ],
      }),
    );
    const morning = result.items
      .filter((i) => i.startMin !== null)
      .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0));
    expect(morning.map((i) => i.title)).toEqual(['high', 'low']);
  });
});

describe('the 600 minute cap', () => {
  it('never schedules more than 600 timed minutes in a day; the rest overflow', () => {
    const picks = Array.from({ length: 8 }, (_, k) =>
      pick({ id: 'p' + k, idealTimeOfDay: 'any', estimatedDurationMin: 120, popularity: 5 - (k % 3) }),
    );
    const result = buildItinerary(baseInput({ picks }));
    for (const day of result.days) {
      expect(timedMinutes(itemsOn(result.items, day.id))).toBeLessThanOrEqual(MAX_TIMED_MIN_PER_DAY);
    }
    // 8 picks of 120 minutes cannot all fit under a 600 minute cap.
    expect(result.items.some((i) => i.kind === 'bench')).toBe(true);
  });
});

describe('protected gaps', () => {
  it('leaves a protected 90 minute gap on a full day, and nothing timed touches it', () => {
    const picks = Array.from({ length: 6 }, (_, k) =>
      pick({ id: 'f' + k, idealTimeOfDay: k < 3 ? 'morning' : 'any', estimatedDurationMin: 100, popularity: 4 }),
    );
    const result = buildItinerary(baseInput({ picks }));
    const day = result.days[0];
    expect(timedMinutes(itemsOn(result.items, day.id))).toBeGreaterThanOrEqual(480);
    expect(day.protectedGaps).toBeDefined();
    const gap = day.protectedGaps![0];
    expect(gap.endMin - gap.startMin).toBe(90);
    for (const item of itemsOn(result.items, day.id)) {
      if (item.startMin === null) continue;
      const end = item.endMin ?? item.startMin;
      expect(end <= gap.startMin || item.startMin >= gap.endMin).toBe(true);
    }
  });

  it('does not force a protected gap onto a light day', () => {
    const result = buildItinerary(
      baseInput({ picks: [pick({ id: 'one', idealTimeOfDay: 'morning', estimatedDurationMin: 60 })] }),
    );
    expect(result.days[0].protectedGaps).toBeUndefined();
  });
});

describe('overflow to bench', () => {
  it('sends picks that fit nowhere to the bench with times and conditions unset', () => {
    // A 500 minute morning pick can never fit a 240 minute morning window.
    const result = buildItinerary(
      baseInput({
        picks: [
          pick({ id: 'huge', idealTimeOfDay: 'morning', estimatedDurationMin: 500 }),
          pick({ id: 'small', idealTimeOfDay: 'morning', estimatedDurationMin: 60 }),
        ],
      }),
    );
    const bench = result.items.find((i) => i.title === 'huge');
    expect(bench).toBeDefined();
    expect(bench!.kind).toBe('bench');
    expect(bench!.startMin).toBeNull();
    expect(bench!.endMin).toBeNull();
    expect(bench!.conditions).toBeNull();
    expect(bench!.durationMin).toBe(500);
    expect(result.items.find((i) => i.title === 'small')!.kind).toBe('anchor');
  });
});

describe('bench overflow summary', () => {
  it('reports the count and names of everything that overflowed, in order', () => {
    const picks = Array.from({ length: 8 }, (_, k) =>
      pick({ id: 'p' + k, idealTimeOfDay: 'any', estimatedDurationMin: 120, popularity: 5 - (k % 3) }),
    );
    const result = buildItinerary(baseInput({ picks }));
    const benchTitles = result.items.filter((i) => i.kind === 'bench').map((i) => i.title);
    expect(benchTitles.length).toBeGreaterThan(0);
    const summary = benchOverflowSummary(result);
    expect(summary.count).toBe(benchTitles.length);
    expect(summary.names).toEqual(benchTitles);
    const line = benchOverflowLine(summary);
    expect(line).toBe(
      summary.count +
        ' ideas did not fit the days and are waiting in Ideas: ' +
        benchTitles.join(', ') +
        '.',
    );
  });

  it('uses the singular for a single overflowed idea', () => {
    const result = buildItinerary(
      baseInput({
        picks: [
          pick({ id: 'huge', idealTimeOfDay: 'morning', estimatedDurationMin: 500 }),
          pick({ id: 'small', idealTimeOfDay: 'morning', estimatedDurationMin: 60 }),
        ],
      }),
    );
    const summary = benchOverflowSummary(result);
    expect(summary).toEqual({ count: 1, names: ['huge'] });
    expect(benchOverflowLine(summary)).toBe(
      '1 idea did not fit the days and is waiting in Ideas: huge.',
    );
  });

  it('is empty, with no line, when everything fit', () => {
    const result = buildItinerary(
      baseInput({
        cities: [{ city: 'Lisbon', country: 'Portugal', nights: 1, homeBase: { areaName: 'Alfama' } }],
        picks: [pick({ id: 'one', idealTimeOfDay: 'morning', estimatedDurationMin: 60 })],
      }),
    );
    // The lodging anchor is an anchor, not overflow: it never counts.
    expect(result.items.some((i) => i.title === 'Alfama')).toBe(true);
    const summary = benchOverflowSummary(result);
    expect(summary).toEqual({ count: 0, names: [] });
    expect(benchOverflowLine(summary)).toBeNull();
  });
});

describe('dish placement', () => {
  it('places a dish as a meal anchor inside the lunch or dinner window, titled by its venue archetype', () => {
    const dish = DISH_SEEDS.find((d) => d.country === 'Portugal')!;
    const result = buildItinerary(baseInput({ dishes: [dish] }));
    const meal = result.items.find((i) => i.title === dish.venueArchetype);
    expect(meal).toBeDefined();
    expect(meal!.kind).toBe('anchor');
    const start = meal!.startMin!;
    const inLunch = start >= 720 && start < 840;
    const inDinner = start >= 1080 && start < 1260;
    expect(inLunch || inDinner).toBe(true);
    expect(meal!.notes).toContain(dish.dishLocalName);
  });

  it('places dishes on days of their own city in a multi city trip', () => {
    const dish = DISH_SEEDS.find((d) => d.country === 'Japan')!;
    const result = buildItinerary(
      baseInput({
        cities: [
          { city: 'Lisbon', country: 'Portugal', nights: 1 },
          { city: 'Kyoto', country: 'Japan', nights: 1 },
        ],
        dishes: [dish],
      }),
    );
    const meal = result.items.find((i) => i.title === dish.venueArchetype)!;
    const kyotoDay = result.days.find((d) => d.title === 'Kyoto')!;
    expect(meal.dayId).toBe(kyotoDay.id);
    expect(result.trip.destinations).toEqual(['Lisbon', 'Kyoto']);
    expect(result.trip.startDate).toBe('2027-03-12');
    expect(result.trip.endDate).toBe('2027-03-13');
  });
});

describe('lodging anchor', () => {
  it('represents a home base as an untimed anchor titled with the area name, and emits no booking', () => {
    const result = buildItinerary(
      baseInput({
        cities: [{ city: 'Lisbon', country: 'Portugal', nights: 2, homeBase: { areaName: 'Alfama' } }],
      }),
    );
    const base = result.items.find((i) => i.title === 'Alfama');
    expect(base).toBeDefined();
    expect(base!.kind).toBe('anchor');
    expect(base!.startMin).toBeNull();
    expect(base!.dayId).toBe(result.days[0].id);
    expect(result.items.some((i) => i.kind === ('booking' as string))).toBe(false);
  });
});

describe('determinism and model conformance', () => {
  const input = (): BuilderInput =>
    baseInput({
      cities: [
        { city: 'Lisbon', country: 'Portugal', nights: 2, homeBase: { areaName: 'Baixa' } },
        { city: 'Kyoto', country: 'Japan', nights: 2 },
      ],
      picks: [
        ...candidatesForCity('Lisbon').slice(0, 6),
        ...candidatesForCity('Kyoto').slice(0, 6),
      ],
      dishes: [dishesForCountry('Portugal')[0], dishesForCountry('Japan')[0]],
    });

  it('produces deep equal output on two runs', () => {
    expect(buildItinerary(input())).toEqual(buildItinerary(input()));
  });

  it('validates against deriveDayTimes with no overlapping timed items', () => {
    const result = buildItinerary(input());
    for (const day of result.days) {
      const dayItems = itemsOn(result.items, day.id);
      const timed = timedItems(dayItems);
      for (let k = 1; k < timed.length; k += 1) {
        const prevEnd = timed[k - 1].endMin ?? timed[k - 1].startMin ?? 0;
        expect(timed[k].startMin ?? 0).toBeGreaterThanOrEqual(prevEnd);
      }
      const times = deriveDayTimes(dayItems);
      if (timed.length > 0) {
        expect(times.startMin).toBe(timed[0].startMin);
        expect(times.endMin).not.toBeNull();
      }
    }
    // Every item belongs to the trip and a real day, and day dates chain.
    const dayIds = new Set(result.days.map((d) => d.id));
    expect(result.items.every((i) => i.tripId === result.trip.id && dayIds.has(i.dayId))).toBe(true);
    expect(result.days.map((d) => d.date)).toEqual([
      '2027-03-12',
      '2027-03-13',
      '2027-03-14',
      '2027-03-15',
    ]);
  });
});

describe('seed catalog', () => {
  it('has 15 candidates for each of the twenty panel wave cities, all within shape', () => {
    for (const city of [
      'Tokyo', 'London', 'New York City', 'Barcelona', 'Istanbul', 'Sydney',
      'Cape Town', 'Rio de Janeiro', 'Marrakech', 'Reykjavik', 'Singapore',
      'Hong Kong', 'Seoul', 'Mumbai', 'Cairo', 'Athens', 'Amsterdam',
      'Berlin', 'San Francisco', 'Buenos Aires',
    ]) {
      expect(candidatesForCity(city)).toHaveLength(15);
    }
    expect(PLACE_CANDIDATES).toHaveLength(372);
  });

  it('has 12 candidates for each of the six cities, all within shape', () => {
    for (const city of ['Lisbon', 'Kyoto', 'Mexico City', 'Bangkok', 'Paris', 'Rome']) {
      expect(candidatesForCity(city)).toHaveLength(12);
    }
    expect(PLACE_CANDIDATES).toHaveLength(372);
    for (const c of PLACE_CANDIDATES) {
      expect(c.gloss.length).toBeLessThanOrEqual(140);
      expect(c.gloss.length).toBeGreaterThan(0);
      expect(c.popularity).toBeGreaterThanOrEqual(1);
      expect(c.popularity).toBeLessThanOrEqual(5);
      expect(c.estimatedDurationMin).toBeGreaterThan(0);
      expect(c.tags.length).toBeGreaterThanOrEqual(1);
    }
    const ids = new Set(PLACE_CANDIDATES.map((c) => c.id));
    expect(ids.size).toBe(PLACE_CANDIDATES.length);
  });

  it('resolves bench titles to honest short names for cloud labels', () => {
    // Round 3 item 5: the cloud speaks the short name; the item
    // keeps its full title everywhere else.
    expect(shortNameForTitle('Miradouro da Senhora do Monte', 'Lisbon')).toBe(
      'Senhora do Monte',
    );
    expect(shortNameForTitle('Pastel de nata stop in Belém', 'Lisbon')).toBe(
      'Pastéis de Belém',
    );
    expect(shortNameForTitle('Alfama lanes and Lisbon Cathedral', 'Lisbon')).toBe(
      'Lisbon Cathedral',
    );
    expect(shortNameForTitle('Oceanário de Lisboa', 'Lisbon')).toBe('Oceanário');
    // Places whose names are already short resolve to nothing: the
    // cloud speaks the full title.
    expect(shortNameForTitle('LX Factory', 'Lisbon')).toBeNull();
    expect(shortNameForTitle('São Jorge Castle', 'Lisbon')).toBeNull();
    expect(shortNameForTitle('Somewhere else entirely', 'Lisbon')).toBeNull();
    expect(shortNameForTitle('Miradouro da Senhora do Monte', null)).toBeNull();
    expect(shortNameForTitle('Miradouro da Senhora do Monte', 'Kyoto')).toBeNull();
    // Every short name in the catalog is shorter than its name.
    for (const c of PLACE_CANDIDATES) {
      if (!c.shortName) continue;
      expect(c.shortName.length).toBeLessThan(c.name.length);
    }
  });

  it('has 6 dish seeds for each of the six countries', () => {
    for (const country of ['Portugal', 'Japan', 'Mexico', 'Thailand', 'France', 'Italy']) {
      expect(dishesForCountry(country)).toHaveLength(6);
    }
    expect(DISH_SEEDS).toHaveLength(36);
    for (const d of DISH_SEEDS) {
      expect(d.venueArchetype.length).toBeGreaterThan(0);
      expect(d.orderThis.length).toBeGreaterThan(0);
      expect(d.localTest.length).toBeGreaterThan(0);
    }
  });
});
