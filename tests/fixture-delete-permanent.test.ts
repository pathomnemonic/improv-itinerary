import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { buildAndesFixture } from '../src/data/fixture-andes';
import { buildDemoFixture } from '../src/data/fixture-demo';
import { importFixture } from '../src/data/import-fixture';

// ---------------------------------------------------------------------
// Fixture deletion permanence (Dec 3, 2026).
//
// There is no automatic fixture seeding anywhere in the app: a fixture
// trip enters local storage only through importFixture, which the app
// calls from exactly one place, the traveler's own tap on "Load the
// sample Lisbon trip" in the New Trip sheet (ui/app.ts, load-fixture).
// Nothing at startup, on reload, or on an empty trip list re-imports
// one. These tests pin that: once a fixture trip and its children are
// removed from the store, rebuilding the repository over the same
// stored data (a reload) leaves it gone.
// ---------------------------------------------------------------------

type Fixture = ReturnType<typeof buildDemoFixture>;

async function deleteFixture(store: MemoryStore, fixture: Fixture): Promise<void> {
  for (const day of fixture.days) await store.remove('days', day.id);
  for (const branch of fixture.branches) await store.remove('branches', branch.id);
  for (const item of fixture.items) await store.remove('items', item.id);
  for (const check of fixture.checks) await store.remove('checks', check.id);
  const events = await new Repo(store).listEvents(fixture.trip.id);
  for (const event of events) await store.remove('events', event.id);
  await store.remove('trips', fixture.trip.id);
}

describe('fixture deletion is permanent locally', () => {
  it('seeds on the explicit import, then stays deleted across reloads', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const fixture = buildAndesFixture();

    // The one seed path: the explicit fixture import.
    await importFixture(repo, fixture);
    expect((await repo.getTrip('trip-andes'))?.title).toBe('Andes and Altiplano');

    await deleteFixture(store, fixture);
    expect(await repo.getTrip('trip-andes')).toBeNull();

    // A reload is a fresh Repo over the same stored data: nothing
    // re-seeds, and a second reload changes nothing either.
    const reloaded = new Repo(store);
    expect(await reloaded.getTrip('trip-andes')).toBeNull();
    expect(await reloaded.listTrips()).toEqual([]);
    expect(await reloaded.listDays('trip-andes')).toEqual([]);
    expect(await reloaded.listTripItems('trip-andes')).toEqual([]);
    const reloadedAgain = new Repo(store);
    expect(await reloadedAgain.listTrips()).toEqual([]);
  });

  it('the demo fixture behaves the same way', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const fixture = buildDemoFixture();

    await importFixture(repo, fixture);
    expect(await repo.getTrip('trip-lisbon-demo')).not.toBeNull();

    await deleteFixture(store, fixture);
    const reloaded = new Repo(store);
    expect(await reloaded.getTrip('trip-lisbon-demo')).toBeNull();
    expect(await reloaded.listTrips()).toEqual([]);
  });
});
