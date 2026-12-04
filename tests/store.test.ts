import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { MemoryStore, SqliteStore } from '../src/services/store';
import type { Trip } from '../src/core/types';

const trip: Trip = {
  id: 'trip-store-test',
  title: 'Store test trip',
  startDate: '2027-01-01',
  endDate: '2027-01-03',
  destinations: ['Bangkok'],
  createdBy: 'tester',
  createdAtISO: '2026-11-28T00:00:00.000Z',
};

describe('MemoryStore', () => {
  it('round trips a record', async () => {
    const store = new MemoryStore();
    await store.init();
    await store.put('trips', trip);
    expect(await store.get<Trip>('trips', trip.id)).toEqual(trip);
    await store.remove('trips', trip.id);
    expect(await store.get<Trip>('trips', trip.id)).toBeNull();
  });
});

describe('SqliteStore', () => {
  it('round trips a record through real SQLite', async () => {
    const store = new SqliteStore({
      persist: false,
      locateWasm: (file: string) => join(process.cwd(), 'node_modules', 'sql.js', 'dist', file),
    });
    await store.init();
    await store.put('trips', trip);
    expect(await store.get<Trip>('trips', trip.id)).toEqual(trip);
    const all = await store.all<Trip>('trips');
    expect(all.length).toBe(1);
    await store.remove('trips', trip.id);
    expect(await store.get<Trip>('trips', trip.id)).toBeNull();
  });
});
