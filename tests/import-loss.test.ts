import { describe, it, expect } from 'vitest';
import { itemIsChore } from '../src/core/chores';
import type { Item, GuideNote } from '../src/core/types';

// Minimal item shape for chore testing.
function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'i1',
    tripId: 't1',
    dayId: 'd1',
    kind: 'anchor',
    title: 'Pack the cabin bag',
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
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'x',
    visibility: 'private',
    createdAtISO: '',
    ...overrides,
  };
}

describe('Failure class 1: guide note dedupe must not collapse notes sharing a title across different places', () => {
  // This test calls the real dedupeImportedItems through a real in-memory
  // repo. On the unfixed code (grouping by section|normTitle only), the
  // five per-country notes collapse to one and the assertion fails.

  it('guide notes with the same section and title but different places all survive dedupe', async () => {
    const { dedupeImportedItems } = await import('../src/parse/apply-plan');
    const { MemoryStore } = await import('../src/services/store');
    const { Repo } = await import('../src/services/repo');

    const store = new MemoryStore();
    const repo = new Repo(store);

    // Create a trip and its single day so the repo is valid.
    const tripId = 'trip-dedupe-1';
    await repo.saveTrip({
      id: tripId,
      title: 'Dedupe test',
      startDate: '2027-01-01',
      endDate: '2027-01-10',
      destinations: [],
      createdBy: 'test',
      createdAtISO: '2027-01-01T00:00:00Z',
    });
    await repo.saveDay({
      id: 'day-1',
      tripId,
      date: '2027-01-01',
      title: '',
      note: '',
    });

    // Store five guide notes: same section and title, different places.
    // On the unfixed code these collapse to one (Taiwan); on the fixed
    // code all five survive because place is part of the dedupe key.
    const countries = ['Taiwan', 'Thailand', 'Cambodia', 'Vietnam', 'India'];
    for (let i = 0; i < countries.length; i++) {
      await repo.saveGuideNote({
        id: 'gn-' + i,
        tripId,
        section: 'emergency',
        title: 'Emergency numbers',
        body: 'Emergency info for ' + countries[i],
        place: countries[i],
        sortOrder: i * 10,
        createdBy: 'test',
        createdAtISO: '2027-01-01T00:00:00Z',
      });
    }

    const beforeNotes = await repo.listGuideNotes(tripId);
    expect(beforeNotes).toHaveLength(5);

    const removed = await dedupeImportedItems(repo, tripId);

    const afterNotes = await repo.listGuideNotes(tripId);
    // All five must survive: they are distinct notes, not duplicates.
    expect(afterNotes).toHaveLength(5);
    expect(removed).toBe(0);
    // Every country's note is still present.
    const places = afterNotes.map((n) => n.place).sort();
    expect(places).toEqual(['Cambodia', 'India', 'Taiwan', 'Thailand', 'Vietnam']);
  });

  it('true duplicates (same section, title, and place) still collapse', async () => {
    const { dedupeImportedItems } = await import('../src/parse/apply-plan');
    const { MemoryStore } = await import('../src/services/store');
    const { Repo } = await import('../src/services/repo');

    const store = new MemoryStore();
    const repo = new Repo(store);

    const tripId = 'trip-dedupe-2';
    await repo.saveTrip({
      id: tripId,
      title: 'Dedupe test 2',
      startDate: '2027-01-01',
      endDate: '2027-01-10',
      destinations: [],
      createdBy: 'test',
      createdAtISO: '2027-01-01T00:00:00Z',
    });
    await repo.saveDay({
      id: 'day-2',
      tripId,
      date: '2027-01-01',
      title: '',
      note: '',
    });

    // Two notes with identical section, title, and place: a true duplicate.
    for (let i = 0; i < 2; i++) {
      await repo.saveGuideNote({
        id: 'gn-dup-' + i,
        tripId,
        section: 'health',
        title: 'Health basics',
        body: 'Health info for Thailand',
        place: 'Thailand',
        sortOrder: i * 10,
        createdBy: 'test',
        createdAtISO: '2027-01-01T00:00:00Z',
      });
    }

    const beforeNotes = await repo.listGuideNotes(tripId);
    expect(beforeNotes).toHaveLength(2);

    const removed = await dedupeImportedItems(repo, tripId);

    const afterNotes = await repo.listGuideNotes(tripId);
    // One duplicate removed, one kept.
    expect(afterNotes).toHaveLength(1);
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(afterNotes[0].place).toBe('Thailand');
  });

  it('notes with no place still collapse on section and title', async () => {
    const { dedupeImportedItems } = await import('../src/parse/apply-plan');
    const { MemoryStore } = await import('../src/services/store');
    const { Repo } = await import('../src/services/repo');

    const store = new MemoryStore();
    const repo = new Repo(store);

    const tripId = 'trip-dedupe-3';
    await repo.saveTrip({
      id: tripId,
      title: 'Dedupe test 3',
      startDate: '2027-01-01',
      endDate: '2027-01-10',
      destinations: [],
      createdBy: 'test',
      createdAtISO: '2027-01-01T00:00:00Z',
    });
    await repo.saveDay({
      id: 'day-3',
      tripId,
      date: '2027-01-01',
      title: '',
      note: '',
    });

    // Two notes with the same section and title, both with no place.
    for (let i = 0; i < 2; i++) {
      await repo.saveGuideNote({
        id: 'gn-noplace-' + i,
        tripId,
        section: 'other',
        title: 'Assumptions I made',
        body: 'Some assumptions',
        place: '',
        sortOrder: i * 10,
        createdBy: 'test',
        createdAtISO: '2027-01-01T00:00:00Z',
      });
    }

    const removed = await dedupeImportedItems(repo, tripId);

    const afterNotes = await repo.listGuideNotes(tripId);
    expect(afterNotes).toHaveLength(1);
    expect(removed).toBeGreaterThanOrEqual(1);
  });
});

describe('Failure class 2: chore conversion must not move a placed day item to Checks', () => {
  it('a chore-titled item with a place (notes starting with "Where: ") is NOT a chore', () => {
    // "Buy azithromycin 500 mg and oral rehydration salts" with place "Pharmacy, Bangkok"
    // becomes notes "Where: Pharmacy, Bangkok" after itemFrom. It must not be a chore.
    const placed = makeItem({
      title: 'Buy azithromycin 500 mg and oral rehydration salts',
      notes: 'Where: Pharmacy, Bangkok',
    });
    expect(itemIsChore(placed)).toBe(false);
  });

  it('a chore-titled item with a place and additional notes is NOT a chore', () => {
    // "Buy the interview outfit" with place "Hanoi" and extra notes.
    const placed = makeItem({
      title: 'Buy the interview outfit',
      notes: 'Where: Hanoi\nLook in the Old Quarter.',
    });
    expect(itemIsChore(placed)).toBe(false);
  });

  it('a chore-titled item without a place IS still a chore', () => {
    // "Pack the cabin bag" with no place is a genuine chore.
    const chore = makeItem({
      title: 'Pack the cabin bag',
      notes: '',
    });
    expect(itemIsChore(chore)).toBe(true);
  });

  it('a chore-titled item with notes not starting with "Where: " IS still a chore', () => {
    // "Download offline maps" with a plain note is a genuine chore.
    const chore = makeItem({
      title: 'Download offline maps',
      notes: 'Google Maps and OsmAnd both work.',
    });
    expect(itemIsChore(chore)).toBe(true);
  });

  it('a non-chore item with a place is NOT a chore regardless', () => {
    // "Visit the Grand Palace" is not a chore verb, so it was never at risk,
    // but confirm the place guard does not create false negatives.
    const stop = makeItem({
      title: 'Visit the Grand Palace',
      notes: 'Where: Bangkok',
    });
    expect(itemIsChore(stop)).toBe(false);
  });

  it('the two exact items from the gate failure are not chores', () => {
    // The exact items the gate reported as misplaced.
    const azithromycin = makeItem({
      title: 'Buy azithromycin 500 mg and oral rehydration salts',
      notes: 'Where: Pharmacy, Bangkok',
    });
    expect(itemIsChore(azithromycin)).toBe(false);

    const outfit = makeItem({
      title: 'Buy the interview outfit',
      notes: 'Where: Hanoi',
    });
    expect(itemIsChore(outfit)).toBe(false);
  });
});
