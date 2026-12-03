import { describe, expect, it } from 'vitest';
import {
  buildSampleKyotoOsaka,
  buildSampleLisbonPorto,
  buildSampleMexicoCity,
  buildSampleTrips,
} from '../src/data/fixture-samples';
import type { FixtureData } from '../src/data/fixture-andes';

const EXPECTED = [
  // 25 since Nov 29, 2026: the Belém day's bench gained three real
  // catalog places (LX Factory, Miradouro da Senhora do Monte, São
  // Jorge Castle) so both of the day's qualifying gaps deal ideas.
  { build: buildSampleLisbonPorto, title: 'Lisbon and Porto long weekend (sample)', days: 4, items: 25 },
  { build: buildSampleKyotoOsaka, title: 'Kyoto and Osaka (sample)', days: 5, items: 23 },
  { build: buildSampleMexicoCity, title: 'Four days in Mexico City (sample)', days: 4, items: 20 },
];

function shiftDate(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00.000Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function checkFixture(fixture: FixtureData): void {
  const { trip, days, items, branches, checks } = fixture;

  // Days belong to the trip, sit inside its window, and match its span.
  expect(days.length).toBeGreaterThanOrEqual(3);
  expect(days.length).toBeLessThanOrEqual(5);
  for (const day of days) {
    expect(day.tripId).toBe(trip.id);
    expect(day.date >= trip.startDate && day.date <= trip.endDate).toBe(true);
  }
  expect(days[0].date).toBe(trip.startDate);
  expect(days[days.length - 1].date).toBe(trip.endDate);
  expect(trip.destinations.length).toBeGreaterThan(0);
  // Sample trips carry the fixture marker: it is what keeps them out
  // of account sync (services/fixture-trips.ts).
  expect(trip.fixture).toBe(true);

  // Every item references an existing day and this trip.
  const dayIds = new Set(days.map((d) => d.id));
  const itemIds = new Set(items.map((i) => i.id));
  for (const item of items) {
    expect(item.tripId).toBe(trip.id);
    expect(dayIds.has(item.dayId)).toBe(true);
    expect(['anchor', 'bench', 'booking']).toContain(item.kind);
    if (item.kind === 'booking') expect(item.booking).not.toBeNull();
    if (item.kind === 'bench') {
      // Bench conditions only use the model's structured values.
      const c = item.conditions;
      if (c?.weather !== undefined) expect(['rain', 'dry', 'any']).toContain(c.weather);
      if (c?.energy !== undefined) expect(['low', 'high', 'any']).toContain(c.energy);
    }
    if (item.branchId !== null) {
      const branch = branches.find((b) => b.id === item.branchId);
      expect(branch).toBeDefined();
      expect(branch?.options.some((o) => o.id === item.branchOptionId)).toBe(true);
    }
  }

  // One flight booking and one stay booking per trip, all with fictional
  // SAMPLE- references and invented Sample providers.
  const bookings = items.filter((i) => i.kind === 'booking');
  expect(bookings.filter((i) => i.booking?.subtype === 'flight').length).toBe(1);
  expect(bookings.filter((i) => i.booking?.subtype === 'hotel').length).toBe(1);
  for (const item of bookings) {
    expect(item.booking?.reference).toMatch(/^SAMPLE-[A-Z]+-[A-Z]\d{3}$/);
    expect(item.booking?.provider).toContain('Sample');
  }
  const flight = bookings.find((i) => i.booking?.subtype === 'flight');
  expect(flight?.booking?.carrier).toBe('ZZ');
  expect(flight?.booking?.departureUtc).toBeTruthy();
  expect(flight?.booking?.arrivalUtc).toBeTruthy();

  // Exactly one decision branch with at least two options, on a real day.
  expect(branches.length).toBe(1);
  expect(branches[0].tripId).toBe(trip.id);
  expect(dayIds.has(branches[0].dayId)).toBe(true);
  expect(branches[0].options.length).toBeGreaterThanOrEqual(2);
  expect(items.some((i) => i.branchId === branches[0].id)).toBe(true);

  // Two checks, deadlines real ISO dates no later than the trip end and
  // no earlier than the pre trip prep window (31 days before the start,
  // matching the convention in fixture-andes.ts), linked ids resolve.
  expect(checks.length).toBe(2);
  for (const check of checks) {
    expect(check.tripId).toBe(trip.id);
    expect(check.deadline).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(check.deadline <= trip.endDate).toBe(true);
    expect(check.deadline >= shiftDate(trip.startDate, -31)).toBe(true);
    if (check.dayId !== null) expect(dayIds.has(check.dayId)).toBe(true);
    if (check.itemId !== null) expect(itemIds.has(check.itemId)).toBe(true);
  }
}

describe('sample trips fixture', () => {
  it('buildSampleTrips returns all three trips', () => {
    const trips = buildSampleTrips();
    expect(trips.length).toBe(3);
    expect(trips.map((f) => f.trip.title)).toEqual(EXPECTED.map((e) => e.title));
  });

  for (const expected of EXPECTED) {
    it('builds ' + expected.title + ' with the expected shape', () => {
      const fixture = expected.build();
      expect(fixture.trip.title).toBe(expected.title);
      expect(fixture.days.length).toBe(expected.days);
      expect(fixture.items.length).toBe(expected.items);
      checkFixture(fixture);
    });
  }

  it('keeps every id unique across all three trips', () => {
    const trips = buildSampleTrips();
    const ids: string[] = [];
    for (const fixture of trips) {
      ids.push(fixture.trip.id);
      ids.push(...fixture.days.map((d) => d.id));
      ids.push(...fixture.items.map((i) => i.id));
      ids.push(...fixture.branches.map((b) => b.id));
      ids.push(...fixture.branches.flatMap((b) => b.options.map((o) => b.id + ':' + o.id)));
      ids.push(...fixture.checks.map((c) => c.id));
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('rebuilds deterministically with the same ids', () => {
    const first = buildSampleTrips();
    const second = buildSampleTrips();
    expect(second.map((f) => f.items.map((i) => i.id))).toEqual(
      first.map((f) => f.items.map((i) => i.id)),
    );
  });
});
