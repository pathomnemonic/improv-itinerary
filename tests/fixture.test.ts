import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { buildAndesFixture } from '../src/data/fixture-andes';
import { importFixture } from '../src/data/import-fixture';
import { deriveDayTimes, visibleUnderBranch } from '../src/core/derive';
import type { Item } from '../src/core/types';

async function loadedRepo(): Promise<Repo> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await importFixture(repo, buildAndesFixture());
  return repo;
}

describe('Andes and Altiplano fixture', () => {
  it('holds the trip and its three converted days', async () => {
    const repo = await loadedRepo();
    const trip = await repo.getTrip('trip-andes');
    expect(trip?.title).toBe('Andes and Altiplano');
    const days = await repo.listDays('trip-andes');
    expect(days.map((d) => d.date)).toEqual(['2027-03-12', '2027-03-21', '2027-03-26']);
  });

  it('derives the flight day times from its anchors and booking', async () => {
    const repo = await loadedRepo();
    const items = await repo.listItems('day-2027-03-21');
    const branches = await repo.listBranches('day-2027-03-21');
    const selections = new Map(branches.map((b) => [b.id, b.selectedOptionId] as const));
    const visible = visibleUnderBranch(items, selections);
    // Wake at 5:45 AM, standard branch monbolivianoso ends at 8:00 PM.
    expect(deriveDayTimes(visible)).toEqual({ startMin: 345, endMin: 1200 });
  });

  it('keeps the puppet show branch in parallel until picked', async () => {
    const repo = await loadedRepo();
    const items = await repo.listItems('day-2027-03-21');
    const puppets = items.filter((i) => i.branchOptionId === 'puppets');
    expect(puppets.length).toBe(2);
    const branches = await repo.listBranches('day-2027-03-21');
    expect(branches.length).toBe(1);
    expect(branches[0].options.length).toBe(2);
  });

  it('derives the interview day through the 1:30 AM finish', async () => {
    const repo = await loadedRepo();
    const items = await repo.listItems('day-2027-03-26');
    const branches = await repo.listBranches('day-2027-03-26');
    const selections = new Map(branches.map((b) => [b.id, b.selectedOptionId] as const));
    const visible = visibleUnderBranch(items, selections);
    expect(deriveDayTimes(visible)).toEqual({ startMin: 540, endMin: 1530 });
    // The failed test branch stays available in parallel.
    expect(items.filter((i) => i.branchOptionId === 'failed').length).toBe(3);
  });

  it('holds bench items with conditions on the slow day', async () => {
    const repo = await loadedRepo();
    const items = await repo.listItems('day-2027-03-12');
    const bench = items.filter((i) => i.kind === 'bench');
    expect(bench.length).toBeGreaterThanOrEqual(6);
    expect(bench.every((i) => i.conditions !== null || i.notes !== '')).toBe(true);
    const cycling = bench.find((i) => i.title.includes('the Lurin valley'));
    expect(cycling?.conditions?.energy).toBe('high');
  });

  it('holds bookings with flight instants in UTC and stay references', async () => {
    const repo = await loadedRepo();
    const mar21 = await repo.listItems('day-2027-03-21');
    const flight = mar21.find((i) => i.booking?.flightNumber === 'SA317') as Item;
    expect(flight.booking?.departureUtc).toBe('2027-03-21T13:40:00.000Z');
    expect(flight.booking?.carrier).toBe('SA');
    const stay = mar21.find((i) => i.booking?.subtype === 'hotel');
    expect(stay?.booking?.reference).toBe('000000-000000001');
    expect(stay?.booking?.nights).toBe(5);
  });

  it('holds checks with deadlines, including trip level checks', async () => {
    const repo = await loadedRepo();
    const checks = await repo.listChecks('trip-andes');
    expect(checks.length).toBe(9);
    expect(checks.find((c) => c.id === 'check-student-guides')?.deadline).toBe('2027-03-06');
    expect(checks.find((c) => c.id === 'check-student-guides')?.dayId).toBeNull();
  });

  it('logs a created event for every imported item', async () => {
    const repo = await loadedRepo();
    const fixture = buildAndesFixture();
    const events = await repo.listEvents('trip-andes');
    expect(events.length).toBe(fixture.items.length);
    expect(events.every((e) => e.type === 'created')).toBe(true);
  });

  it('every item carries created by, visibility, and branch fields', async () => {
    const repo = await loadedRepo();
    const items = await repo.listTripItems('trip-andes');
    for (const item of items) {
      expect(item.createdBy).toBe('maya');
      expect(item.visibility).toBe('private');
      expect('branchId' in item).toBe(true);
      expect('costAmount' in item).toBe(true);
    }
  });
});
