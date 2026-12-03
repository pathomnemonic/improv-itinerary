import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import {
  bestPhotoMatchSuggestion,
  catalogPlaceForItem,
  distanceKm,
  rankPhotoMatchSuggestions,
  resolveConfirmedItemId,
} from '../src/core/photo-match';
import type { PlaceCandidate } from '../src/data/places';
import { MemoryStore } from '../src/services/store';
import {
  EngineVaultService,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
} from '../src/services/vault';
import {
  attachPhoto,
  attachPhotoToSuggestedItem,
  listPhotosForItem,
  listPhotosForTrip,
  movePhoto,
  suggestItemsForPhotoMatch,
} from '../src/services/photos';

// Fictional trip over real catalog places (Lisbon): the items are
// invented, their titles name catalog places so the location signal
// resolves coordinates from src/data/places.ts.
//   Belém Tower      38.691586, -9.215929
//   Jerónimos Monastery 38.697753, -9.205591 (about 1.1 km from the tower)
//   Pastéis de Belém 38.697480, -9.203320 (about 0.2 km from Jerónimos)
//   São Jorge Castle 38.713926, -9.133483 (about 7 km away)

const day: Day = {
  id: 'day_1',
  tripId: 'trip_1',
  date: '2027-04-03',
  title: 'Lisbon day',
  note: '',
};

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Belém Tower',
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
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'traveler',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

const towerTimed = makeItem({ id: 'tower', title: 'Belém Tower', startMin: 540, endMin: 660 }); // 9:00 to 11:00
const castleTimed = makeItem({
  id: 'castle',
  title: 'São Jorge Castle',
  startMin: 840,
  endMin: 960, // 14:00 to 16:00
  sortOrder: 2,
});

describe('rankPhotoMatchSuggestions: time only', () => {
  it('suggests the item whose window contains the capture time', () => {
    const found = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-03T10:00:00+01:00' },
      [day],
      [towerTimed, castleTimed],
    );
    expect(found.map((s) => s.item.id)).toEqual(['tower']);
    expect(found[0].reasons).toEqual(['time']);
    expect(found[0].timeInside).toBe(true);
    expect(found[0].minutesOutsideWindow).toBe(0);
    expect(found[0].distanceKm).toBeNull();
  });

  it('suggests a timed item shortly after its window ends, as a weaker match', () => {
    const found = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-03T11:20:00+01:00' },
      [day],
      [towerTimed, castleTimed],
    );
    expect(found.map((s) => s.item.id)).toEqual(['tower']);
    expect(found[0].timeInside).toBe(false);
    expect(found[0].minutesOutsideWindow).toBe(20);
  });

  it('gives no time suggestion when the capture date is a different day', () => {
    const found = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-04T10:00:00+01:00' },
      [day],
      [towerTimed],
    );
    expect(found).toEqual([]);
  });
});

describe('rankPhotoMatchSuggestions: location only', () => {
  it('suggests the item whose catalog place is at the photo coordinates', () => {
    const castleBench = makeItem({
      id: 'castle',
      title: 'São Jorge Castle',
      kind: 'bench',
      durationMin: 120,
    });
    const found = rankPhotoMatchSuggestions(
      { lat: 38.713926, lng: -9.133483 },
      [day],
      [towerTimed, castleBench],
    );
    expect(found.map((s) => s.item.id)).toEqual(['castle']);
    expect(found[0].reasons).toEqual(['location']);
    expect(found[0].distanceKm).toBeCloseTo(0, 3);
    expect(found[0].placeName).toBe('São Jorge Castle');
  });

  it('ranks several near places by distance', () => {
    const jeronimos = makeItem({ id: 'jeronimos', title: 'Jerónimos Monastery' });
    const pasteis = makeItem({ id: 'pasteis', title: 'Pastéis de Belém bakery', sortOrder: 2 });
    const found = rankPhotoMatchSuggestions(
      { lat: 38.697753, lng: -9.205591 },
      [day],
      [pasteis, jeronimos],
    );
    expect(found.map((s) => s.item.id)).toEqual(['jeronimos', 'pasteis']);
    expect(found[0].distanceKm).toBeLessThan(found[1].distanceKm ?? Infinity);
  });

  it('resolves a catalog place from the booking address when the title does not name it', () => {
    const stay = makeItem({
      id: 'stay',
      title: 'Hotel stay',
      kind: 'booking',
      booking: {
        subtype: 'hotel',
        provider: 'Example Stays',
        reference: 'FICT-1',
        address: 'Near Belém Tower, Lisbon',
        cutoffs: [],
      },
    });
    expect(catalogPlaceForItem(stay)?.name).toBe('Belém Tower');
    expect(catalogPlaceForItem(makeItem({ title: 'Rest, no plan at all' }))).toBeNull();
  });
});

describe('rankPhotoMatchSuggestions: known capture date gates location', () => {
  it('a dated photo at a place gets no suggestion for an item on another day', () => {
    const found = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-04T10:00:00+01:00', lat: 38.691586, lng: -9.215929 },
      [day],
      [towerTimed],
    );
    expect(found).toEqual([]);
  });

  it('the same coordinates with no capture date still match across days', () => {
    const found = rankPhotoMatchSuggestions(
      { lat: 38.691586, lng: -9.215929 },
      [day],
      [towerTimed],
    );
    expect(found.map((s) => s.item.id)).toEqual(['tower']);
  });
});

describe('catalogPlaceForItem: word boundaries', () => {
  it('"wat photography workshop" does not resolve to Wat Pho', () => {
    expect(catalogPlaceForItem(makeItem({ title: 'Wat photography workshop' }))).toBeNull();
  });

  it('"The Pantheonization exhibit" does not resolve to Pantheon', () => {
    expect(catalogPlaceForItem(makeItem({ title: 'The Pantheonization exhibit' }))).toBeNull();
  });

  it('real mentions at word boundaries still resolve', () => {
    expect(catalogPlaceForItem(makeItem({ title: 'Morning at Wat Pho' }))?.name).toBe('Wat Pho');
    expect(catalogPlaceForItem(makeItem({ title: 'Pantheon, then gelato' }))?.name).toBe(
      'Pantheon',
    );
  });
});

describe('rankPhotoMatchSuggestions: tier order between tiers', () => {
  const photoAtTower = { lat: 38.691586, lng: -9.215929 };

  it('tier 0 (time inside and location) ranks before tier 1 (time inside only)', () => {
    const castleMorning = makeItem({
      id: 'castle',
      title: 'São Jorge Castle',
      startMin: 540,
      endMin: 660,
      sortOrder: 2,
    });
    const found = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-03T10:00:00+01:00', ...photoAtTower },
      [day],
      [castleMorning, towerTimed],
    );
    expect(found.map((s) => s.item.id)).toEqual(['tower', 'castle']);
  });

  it('tier 1 (time inside only) ranks before tier 2 (time near and location)', () => {
    const castleLateMorning = makeItem({
      id: 'castle',
      title: 'São Jorge Castle',
      startMin: 660,
      endMin: 720,
      sortOrder: 2,
    });
    const found = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-03T11:20:00+01:00', ...photoAtTower },
      [day],
      [towerTimed, castleLateMorning],
    );
    expect(found.map((s) => s.item.id)).toEqual(['castle', 'tower']);
  });

  it('tier 2 (time near and location) ranks before tier 3 (location only)', () => {
    const jeronimos = makeItem({ id: 'jeronimos', title: 'Jerónimos Monastery', sortOrder: 2 });
    const found = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-03T11:20:00+01:00', ...photoAtTower },
      [day],
      [jeronimos, towerTimed],
    );
    expect(found.map((s) => s.item.id)).toEqual(['tower', 'jeronimos']);
  });

  it('tier 3 (location only) ranks before tier 4 (time near only)', () => {
    const jeronimos = makeItem({ id: 'jeronimos', title: 'Jerónimos Monastery' });
    const castleAfternoon = makeItem({
      id: 'castle',
      title: 'São Jorge Castle',
      startMin: 780,
      endMin: 840,
      sortOrder: 2,
    });
    const found = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-03T12:20:00+01:00', lat: 38.697753, lng: -9.205591 },
      [day],
      [castleAfternoon, jeronimos],
    );
    expect(found.map((s) => s.item.id)).toEqual(['jeronimos', 'castle']);
    expect(found[0].reasons).toEqual(['location']);
    expect(found[1].reasons).toEqual(['time']);
  });
});

describe('rankPhotoMatchSuggestions: signal boundaries', () => {
  it('exactly 90 minutes outside a window still suggests; 91 does not', () => {
    const at90 = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-03T12:30:00+01:00' },
      [day],
      [towerTimed],
    );
    expect(at90.map((s) => s.item.id)).toEqual(['tower']);
    expect(at90[0].minutesOutsideWindow).toBe(90);
    expect(
      rankPhotoMatchSuggestions({ takenAtISO: '2027-04-03T12:31:00+01:00' }, [day], [towerTimed]),
    ).toEqual([]);
  });

  it('exactly 2.0 km still suggests; just beyond does not', () => {
    const equator: PlaceCandidate = {
      id: 'eq-marker',
      city: 'Fictional City',
      country: 'Fictional Country',
      name: 'Equator Marker',
      gloss: 'A fictional marker used only for distance boundary tests.',
      estimatedDurationMin: 30,
      idealTimeOfDay: 'morning',
      popularity: 3,
      tags: ['history'],
      indoor: false,
      lat: 0,
      lng: 0,
    };
    const marker = makeItem({ id: 'marker', title: 'Equator Marker' });
    const latForKm = (km: number): number => (km / 6371) * (180 / Math.PI);
    const at2 = rankPhotoMatchSuggestions({ lat: latForKm(2), lng: 0 }, [day], [marker], [equator]);
    expect(at2.map((s) => s.item.id)).toEqual(['marker']);
    expect(at2[0].distanceKm).toBeCloseTo(2, 6);
    expect(
      rankPhotoMatchSuggestions({ lat: latForKm(2.01), lng: 0 }, [day], [marker], [equator]),
    ).toEqual([]);
  });
});

describe('rankPhotoMatchSuggestions: both signals', () => {
  it('agreeing signals put that item first with both reasons', () => {
    const found = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-03T10:00:00+01:00', lat: 38.691586, lng: -9.215929 },
      [day],
      [castleTimed, towerTimed],
    );
    expect(found[0].item.id).toBe('tower');
    expect(found[0].reasons).toEqual(['time', 'location']);
    expect(found[0].timeInside).toBe(true);
    expect(found[0].distanceKm).toBeCloseTo(0, 3);
  });

  it('disagreeing signals list both, the time match first', () => {
    // Taken during the tower window, but standing at the castle.
    const found = rankPhotoMatchSuggestions(
      { takenAtISO: '2027-04-03T10:00:00+01:00', lat: 38.713926, lng: -9.133483 },
      [day],
      [towerTimed, castleTimed],
    );
    expect(found.map((s) => s.item.id)).toEqual(['tower', 'castle']);
    expect(found[0].reasons).toEqual(['time']);
    expect(found[1].reasons).toEqual(['location']);
  });
});

describe('rankPhotoMatchSuggestions: no signals', () => {
  it('yields an honest empty list', () => {
    expect(rankPhotoMatchSuggestions({}, [day], [towerTimed])).toEqual([]);
    expect(
      rankPhotoMatchSuggestions({ takenAtISO: null, lat: null, lng: null }, [day], [towerTimed]),
    ).toEqual([]);
    expect(
      rankPhotoMatchSuggestions({ takenAtISO: 'not a date' }, [day], [towerTimed]),
    ).toEqual([]);
    expect(bestPhotoMatchSuggestion({}, [day], [towerTimed])).toBeNull();
  });

  it('never suggests dropped items', () => {
    const dropped = makeItem({ id: 'gone', status: 'dropped', startMin: 540, endMin: 660 });
    expect(
      rankPhotoMatchSuggestions({ takenAtISO: '2027-04-03T10:00:00+01:00' }, [day], [dropped]),
    ).toEqual([]);
  });
});

describe('distanceKm', () => {
  it('is zero for the same point and sane across Lisbon', () => {
    const tower = { lat: 38.691586, lng: -9.215929 };
    expect(distanceKm(tower, tower)).toBe(0);
    const km = distanceKm(tower, { lat: 38.713926, lng: -9.133483 });
    expect(km).toBeGreaterThan(6);
    expect(km).toBeLessThan(9);
  });
});

describe('resolveConfirmedItemId: confirmation is required', () => {
  const suggestions = rankPhotoMatchSuggestions(
    { takenAtISO: '2027-04-03T10:00:00+01:00' },
    [day],
    [towerTimed, castleTimed],
  );

  it('returns null with no confirmation, however strong the suggestion', () => {
    expect(suggestions.length).toBeGreaterThan(0);
    expect(resolveConfirmedItemId(suggestions, null)).toBeNull();
    expect(resolveConfirmedItemId(suggestions, undefined)).toBeNull();
  });

  it('confirm yields the best suggestion; move yields the chosen item', () => {
    expect(resolveConfirmedItemId(suggestions, { action: 'confirm' })).toBe('tower');
    expect(resolveConfirmedItemId(suggestions, { action: 'move', itemId: 'castle' })).toBe(
      'castle',
    );
  });

  it('confirm with no suggestions yields null', () => {
    expect(resolveConfirmedItemId([], { action: 'confirm' })).toBeNull();
  });
});

// --- Service level: the attach flow ------------------------------------

class MemoryVaultEngine implements VaultEngine {
  entries = new Map<string, { doc: VaultDocument; data: StoredBlob }>();

  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    this.entries.set(doc.id, {
      doc: { ...doc },
      data: { bytes: data.bytes.slice(0), type: data.type },
    });
  }

  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    const e = this.entries.get(id);
    if (!e) return null;
    return { doc: { ...e.doc }, data: { bytes: e.data.bytes.slice(0), type: e.data.type } };
  }

  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    return [...this.entries.values()]
      .filter((e) => e.doc.tripId === tripId)
      .map((e) => ({ ...e.doc }));
  }

  async remove(id: string): Promise<void> {
    this.entries.delete(id);
  }
}

function jpeg(bytes: number[]): Blob {
  return new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
}

describe('photo attach flow with matching', () => {
  let store: MemoryStore;
  let engine: MemoryVaultEngine;
  let vault: EngineVaultService;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    engine = new MemoryVaultEngine();
    vault = new EngineVaultService({ engine, storage: undefined });
    await store.put('days', day);
    await store.put('items', towerTimed);
    await store.put('items', castleTimed);
  });

  it('suggests over the stored trip days and items', async () => {
    const found = await suggestItemsForPhotoMatch(store, 'trip_1', {
      takenAtISO: '2027-04-03T10:00:00+01:00',
      lat: 38.691586,
      lng: -9.215929,
    });
    expect(found.map((s) => s.item.id)).toEqual(['tower']);
    expect(found[0].reasons).toEqual(['time', 'location']);
  });

  it('attaches nothing without the traveler confirmation', async () => {
    await expect(
      attachPhotoToSuggestedItem(store, vault, 'trip_1', jpeg([1]), {
        takenAtISO: '2027-04-03T10:00:00+01:00',
      }),
    ).rejects.toThrow(/confirm/);
    await expect(
      attachPhotoToSuggestedItem(store, vault, 'trip_1', jpeg([1]), {
        takenAtISO: '2027-04-03T10:00:00+01:00',
      }, null),
    ).rejects.toThrow(/confirm/);
    expect(await listPhotosForTrip(store, 'trip_1')).toEqual([]);
    expect(await vault.list({ tripId: 'trip_1' })).toEqual([]);
  });

  it('confirm attaches to the suggested item; move attaches to the chosen one', async () => {
    const confirmed = await attachPhotoToSuggestedItem(
      store,
      vault,
      'trip_1',
      jpeg([2]),
      { takenAtISO: '2027-04-03T10:00:00+01:00' },
      { action: 'confirm' },
    );
    expect(confirmed.itemId).toBe('tower');

    const moved = await attachPhotoToSuggestedItem(
      store,
      vault,
      'trip_1',
      jpeg([3]),
      { takenAtISO: '2027-04-03T10:00:00+01:00' },
      { action: 'move', itemId: 'castle' },
    );
    expect(moved.itemId).toBe('castle');
    expect((await listPhotosForItem(store, 'castle')).map((p) => p.id)).toEqual([moved.id]);
  });

  it('confirm with no suggestion attaches nothing', async () => {
    await expect(
      attachPhotoToSuggestedItem(store, vault, 'trip_1', jpeg([4]), {}, { action: 'confirm' }),
    ).rejects.toThrow(/confirm/);
    expect(await listPhotosForTrip(store, 'trip_1')).toEqual([]);
  });

  it('an already attached photo is never reassigned without a confirmed move', async () => {
    const record = await attachPhoto(store, vault, 'tower', jpeg([5]), {
      takenAtISO: '2027-04-03T15:00:00+01:00', // castle time: the matcher would suggest castle
    });
    // Unconfirmed (and default) moves refuse and leave the record put.
    await expect(movePhoto(store, vault, record.id, 'castle')).rejects.toThrow(/confirm/);
    await expect(
      movePhoto(store, vault, record.id, 'castle', { confirmed: false }),
    ).rejects.toThrow(/confirm/);
    expect((await listPhotosForItem(store, 'tower')).map((p) => p.id)).toEqual([record.id]);
    expect(await listPhotosForItem(store, 'castle')).toEqual([]);

    // A confirmed move lands on the new item, vault link included.
    const moved = await movePhoto(store, vault, record.id, 'castle', { confirmed: true });
    expect(moved.itemId).toBe('castle');
    expect(moved.dayId).toBe('day_1');
    expect(await listPhotosForItem(store, 'tower')).toEqual([]);
    expect((await listPhotosForItem(store, 'castle')).map((p) => p.id)).toEqual([record.id]);
    const docs = await vault.list({ tripId: 'trip_1' });
    expect(docs.find((d) => d.id === record.vaultDocumentId)?.linkedItemId).toBe('castle');
  });

  it('attach rejects a confirmed target that is dropped or from another trip', async () => {
    await store.put(
      'items',
      makeItem({ id: 'dropped_item', title: 'Dropped plan', status: 'dropped' }),
    );
    await store.put(
      'items',
      makeItem({ id: 'other_trip_item', title: 'Other trip plan', tripId: 'trip_2' }),
    );
    await expect(
      attachPhotoToSuggestedItem(store, vault, 'trip_1', jpeg([6]), {}, {
        action: 'move',
        itemId: 'dropped_item',
      }),
    ).rejects.toThrow(/dropped/);
    await expect(
      attachPhotoToSuggestedItem(store, vault, 'trip_1', jpeg([6]), {}, {
        action: 'move',
        itemId: 'other_trip_item',
      }),
    ).rejects.toThrow(/another trip/);
    expect(await listPhotosForTrip(store, 'trip_1')).toEqual([]);
    expect(await vault.list({ tripId: 'trip_1' })).toEqual([]);
  });

  it('movePhoto rejects a dropped target and a target from another trip', async () => {
    await store.put(
      'items',
      makeItem({ id: 'dropped_item', title: 'Dropped plan', status: 'dropped' }),
    );
    await store.put(
      'items',
      makeItem({ id: 'other_trip_item', title: 'Other trip plan', tripId: 'trip_2' }),
    );
    const record = await attachPhoto(store, vault, 'tower', jpeg([7]), {});
    await expect(
      movePhoto(store, vault, record.id, 'dropped_item', { confirmed: true }),
    ).rejects.toThrow(/dropped/);
    await expect(
      movePhoto(store, vault, record.id, 'other_trip_item', { confirmed: true }),
    ).rejects.toThrow(/another trip/);
    expect((await listPhotosForItem(store, 'tower')).map((p) => p.id)).toEqual([record.id]);
  });

  it('a cross day move within the trip updates the record and the vault document', async () => {
    const day2: Day = { ...day, id: 'day_2', date: '2027-04-04', title: 'Second day' };
    await store.put('days', day2);
    await store.put(
      'items',
      makeItem({ id: 'day2_item', title: 'Museum visit', dayId: 'day_2', sortOrder: 3 }),
    );
    const record = await attachPhoto(store, vault, 'tower', jpeg([8]), {});
    const moved = await movePhoto(store, vault, record.id, 'day2_item', { confirmed: true });
    expect(moved.dayId).toBe('day_2');
    expect(moved.tripId).toBe('trip_1');
    expect(moved.itemId).toBe('day2_item');
    const docs = await vault.list({ tripId: 'trip_1' });
    const doc = docs.find((d) => d.id === record.vaultDocumentId);
    expect(doc?.dayId).toBe('day_2');
    expect(doc?.itemId).toBe('day2_item');
    expect(doc?.linkedItemId).toBe('day2_item');
    expect(doc?.tripId).toBe('trip_1');
  });

  it('a vault failure on move leaves the photo record where it was', async () => {
    const record = await attachPhoto(store, vault, 'tower', jpeg([9]), {});
    const failingVault = {
      ...vault,
      linkDocumentToItem: async (): Promise<never> => {
        throw new Error('vault unavailable');
      },
    } as unknown as EngineVaultService;
    await expect(
      movePhoto(store, failingVault, record.id, 'castle', { confirmed: true }),
    ).rejects.toThrow(/vault unavailable/);
    expect((await listPhotosForItem(store, 'tower')).map((p) => p.id)).toEqual([record.id]);
    expect(await listPhotosForItem(store, 'castle')).toEqual([]);
  });
});

describe('catalogPlaceForItem: shared implementation tie break (pass 3, slice 09)', () => {
  const base: PlaceCandidate = {
    id: 'fic-base',
    city: 'Fictional City',
    country: 'Fictionland',
    name: 'Base',
    gloss: 'A fictional gloss.',
    estimatedDurationMin: 60,
    idealTimeOfDay: 'any',
    popularity: 3,
    tags: [],
    indoor: false,
    lat: 10,
    lng: 20,
  };

  it('prefers an exact title match over an equal length containment match in the address', () => {
    // Both needles are 14 characters. The market matches only by
    // containment in the booking address; the museum matches the
    // title exactly. The photo copy of catalogPlaceForItem kept the
    // first catalog match on a tie (the market, listed first); the
    // one canonical implementation prefers the exact match.
    const tied: PlaceCandidate[] = [
      { ...base, id: 'fic-market', name: 'Fiction Market' },
      { ...base, id: 'fic-lantern-exact', name: 'Lantern Museum' },
    ];
    const item = makeItem({
      title: 'Lantern Museum',
      kind: 'booking',
      booking: {
        subtype: 'other',
        provider: 'Fiction Stays',
        reference: 'FIC-9',
        address: '1 Fiction Market Road',
        cutoffs: [],
      },
    });
    expect(catalogPlaceForItem(item, tied)?.id).toBe('fic-lantern-exact');
  });
});
