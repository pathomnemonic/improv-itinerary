import { describe, it, expect, vi } from 'vitest';
import { geocodeImportItems } from '../src/parse/geocode';
import type { Item } from '../src/core/types';

// A minimal in-memory repo stub for geocode testing.
function makeRepo(items: Item[]) {
  const store = new Map(items.map((i) => [i.id, { ...i }]));
  return {
    listTripItems: async (_tripId: string) => [...store.values()],
    saveItem: async (item: Item) => { store.set(item.id, { ...item }); },
    // Read back for assertions.
    _get: (id: string) => store.get(id) ?? null,
  } as unknown as Parameters<typeof geocodeImportItems>[0] & { _get: (id: string) => Item | null };
}

function makeItem(id: string, notes: string, coords: { lat: number; lng: number } | null = null): Item {
  return {
    id,
    tripId: 'trip1',
    dayId: 'day1',
    kind: 'anchor',
    title: id,
    notes,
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
    createdBy: 'x',
    visibility: 'private',
    createdAtISO: '',
    coords,
  } as Item;
}

const bangkokCoords = { lat: 13.7563, lng: 100.5018 };
const hanoiCoords = { lat: 21.0285, lng: 105.8542 };

describe('geocodeImportItems', () => {
  it('1. happy path: an item with "Where:" and no coords gains coords', async () => {
    const repo = makeRepo([
      makeItem('a', 'Where: Pharmacy, Bangkok\nSome notes'),
    ]);
    const geocoder = vi.fn(async (_place: string) => bangkokCoords);
    const count = await geocodeImportItems(repo, 'trip1', { geocoder, delayMs: 0 });
    expect(count).toBe(1);
    expect(repo._get('a')?.coords).toEqual(bangkokCoords);
    expect(geocoder).toHaveBeenCalledWith('Pharmacy, Bangkok');
  });

  it('2. AI coords preserved: items with existing coords are not geocoded', async () => {
    const existing = { lat: 13.75, lng: 100.50 };
    const repo = makeRepo([
      makeItem('a', 'Where: Pharmacy, Bangkok', existing),
    ]);
    const geocoder = vi.fn(async () => bangkokCoords);
    const count = await geocodeImportItems(repo, 'trip1', { geocoder, delayMs: 0 });
    expect(count).toBe(0);
    expect(geocoder).not.toHaveBeenCalled();
    expect(repo._get('a')?.coords).toEqual(existing);
  });

  it('3. place dedup: two items sharing a place make one geocoder call', async () => {
    const repo = makeRepo([
      makeItem('a', 'Where: Hanoi\nFirst item'),
      makeItem('b', 'Where: Hanoi\nSecond item'),
    ]);
    const geocoder = vi.fn(async () => hanoiCoords);
    const count = await geocodeImportItems(repo, 'trip1', { geocoder, delayMs: 0 });
    expect(count).toBe(2);
    // Only one geocoder call despite two items.
    expect(geocoder).toHaveBeenCalledTimes(1);
    expect(repo._get('a')?.coords).toEqual(hanoiCoords);
    expect(repo._get('b')?.coords).toEqual(hanoiCoords);
  });

  it('4. failure silent: a rejecting geocoder leaves coords null', async () => {
    const repo = makeRepo([
      makeItem('a', 'Where: Nowhere Special'),
    ]);
    const geocoder = vi.fn(async () => { throw new Error('network'); });
    const count = await geocodeImportItems(repo, 'trip1', { geocoder, delayMs: 0 });
    expect(count).toBe(0);
    expect(repo._get('a')?.coords).toBeNull();
  });

  it('a geocoder returning null leaves coords null without throwing', async () => {
    const repo = makeRepo([
      makeItem('a', 'Where: Unknown Place'),
    ]);
    const geocoder = vi.fn(async () => null);
    const count = await geocodeImportItems(repo, 'trip1', { geocoder, delayMs: 0 });
    expect(count).toBe(0);
    expect(repo._get('a')?.coords).toBeNull();
  });

  it('5. rate limit: 3 distinct places make exactly 3 geocoder calls', async () => {
    const repo = makeRepo([
      makeItem('a', 'Where: Bangkok'),
      makeItem('b', 'Where: Hanoi'),
      makeItem('c', 'Where: Phnom Penh'),
    ]);
    const geocoder = vi.fn(async () => bangkokCoords);
    await geocodeImportItems(repo, 'trip1', { geocoder, delayMs: 0 });
    expect(geocoder).toHaveBeenCalledTimes(3);
  });

  it('items with no "Where:" prefix are skipped', async () => {
    const repo = makeRepo([
      makeItem('a', 'Just some notes without a place'),
      makeItem('b', ''),
    ]);
    const geocoder = vi.fn(async () => bangkokCoords);
    const count = await geocodeImportItems(repo, 'trip1', { geocoder, delayMs: 0 });
    expect(count).toBe(0);
    expect(geocoder).not.toHaveBeenCalled();
  });
});
