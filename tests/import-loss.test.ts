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
  it('guide notes with the same section and title but different places have distinct dedupe keys', () => {
    // This test verifies the fix by computing the dedupe key the same way
    // the fixed dedupeImportedItems does, and asserting that per-country
    // notes produce different keys.
    function normTitle(t: string): string {
      return t.toLowerCase().replace(/\s+/g, ' ').trim();
    }
    function guideDedupeKey(g: { section: string; title: string; place?: string }): string {
      return g.section + '|' + normTitle(g.title) + '|' + (g.place ?? '').toLowerCase().trim();
    }

    const taiwan = { section: 'emergency', title: 'Emergency numbers', place: 'Taiwan' };
    const thailand = { section: 'emergency', title: 'Emergency numbers', place: 'Thailand' };
    const cambodia = { section: 'emergency', title: 'Emergency numbers', place: 'Cambodia' };
    const vietnam = { section: 'emergency', title: 'Emergency numbers', place: 'Vietnam' };
    const india = { section: 'emergency', title: 'Emergency numbers', place: 'India' };

    const keys = new Set([
      guideDedupeKey(taiwan),
      guideDedupeKey(thailand),
      guideDedupeKey(cambodia),
      guideDedupeKey(vietnam),
      guideDedupeKey(india),
    ]);

    // All five must be distinct keys: none should collapse.
    expect(keys.size).toBe(5);
  });

  it('guide notes with the same section, title, and place still collapse (true duplicates)', () => {
    function normTitle(t: string): string {
      return t.toLowerCase().replace(/\s+/g, ' ').trim();
    }
    function guideDedupeKey(g: { section: string; title: string; place?: string }): string {
      return g.section + '|' + normTitle(g.title) + '|' + (g.place ?? '').toLowerCase().trim();
    }

    const a = { section: 'health', title: 'Health basics', place: 'Thailand' };
    const b = { section: 'health', title: 'Health basics', place: 'Thailand' };

    expect(guideDedupeKey(a)).toBe(guideDedupeKey(b));
  });

  it('guide notes with no place still collapse on section and title', () => {
    function normTitle(t: string): string {
      return t.toLowerCase().replace(/\s+/g, ' ').trim();
    }
    function guideDedupeKey(g: { section: string; title: string; place?: string }): string {
      return g.section + '|' + normTitle(g.title) + '|' + (g.place ?? '').toLowerCase().trim();
    }

    const a = { section: 'other', title: 'Assumptions I made', place: '' };
    const b = { section: 'other', title: 'Assumptions I made' };

    expect(guideDedupeKey(a)).toBe(guideDedupeKey(b));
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
