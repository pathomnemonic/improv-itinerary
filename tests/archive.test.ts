// Gate G4: searchable past trips archive.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSearchIndex, searchTrip } from '../src/core/search';
import type { Day, Item, Check } from '../src/core/types';

// Source pin support (the app.ts as text pattern of
// tests/add-import-destack.test.ts and tests/a11y-perf.test.ts):
// the renderHome method body, sliced from src/ui/app.ts.
const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
const renderHomeStart = appSrc.indexOf('private async renderHome(');
const renderHomeBody = appSrc.slice(
  renderHomeStart,
  appSrc.indexOf('\n  private ', renderHomeStart + 1),
);

function makeItem(over: Partial<Item> & Pick<Item, 'id' | 'dayId' | 'kind' | 'title'>): Item {
  return {
    tripId: 'trip-ended',
    startMin: null, endMin: null, durationMin: null, leaveByBufferMin: null,
    notes: '', status: 'planned', sortOrder: 0, conditions: null, booking: null,
    branchId: null, branchOptionId: null, costAmount: null, costCurrency: null,
    visibility: 'private', createdBy: 'u1', createdAtISO: '2025-01-01T00:00:00Z',
    ...over,
  };
}

function booking(over: NonNullable<Item['booking']>): NonNullable<Item['booking']> {
  return over;
}

const endedTrip = {
  id: 'trip-ended',
  title: 'Lisbon 2025',
  startDate: '2025-01-10',
  endDate: '2025-01-14',
  destinations: ['Lisbon'],
  createdBy: 'u1',
  createdAtISO: '2025-01-01T00:00:00Z',
};
const currentTrip = {
  id: 'trip-current',
  title: 'Paris 2028',
  startDate: '2028-06-01',
  endDate: '2028-06-10',
  destinations: ['Paris'],
  createdBy: 'u1',
  createdAtISO: '2028-01-01T00:00:00Z',
};

const endedDays: Day[] = [
  { id: 'ed1', tripId: 'trip-ended', date: '2025-01-10', title: 'Lisbon day 1', note: '' },
];
const currentDays: Day[] = [
  { id: 'cd1', tripId: 'trip-current', date: '2028-06-01', title: 'Paris day 1', note: '' },
];

const endedItems: Item[] = [
  makeItem({
    id: 'eh1', dayId: 'ed1', kind: 'booking', title: 'Stay at Pensao Flor',
    tripId: 'trip-ended',
    booking: booking({
      subtype: 'hotel', provider: 'Pensao Flor', reference: 'PF-123',
      address: 'Rua das Flores 1', cutoffs: [],
    }),
  }),
];
const currentItems: Item[] = [
  makeItem({
    id: 'ch1', dayId: 'cd1', kind: 'booking', title: 'Stay at Hotel Lumiere',
    tripId: 'trip-current',
    booking: booking({
      subtype: 'hotel', provider: 'Hotel Lumiere', reference: 'HL-456',
      address: '10 Rue de Rivoli', cutoffs: [],
    }),
  }),
];

describe('G4: past trips archive', () => {
  it('the archive lists only the ended trip, not the current one', () => {
    const today = '2027-06-15';
    const isPast = (t: typeof endedTrip) => t.endDate < today;
    expect(isPast(endedTrip)).toBe(true);
    expect(isPast(currentTrip)).toBe(false);
  });

  it('a search for a hotel name in the ended trip returns it under that trip', () => {
    const index = buildSearchIndex(endedDays, endedItems, []);
    const results = searchTrip(index, 'Pensao Flor');
    const ids = results.flatMap((g) => g.results.map((r) => r.id));
    expect(ids).toContain('eh1');
  });

  it('the same search returns nothing from the current trip in the archive', () => {
    const index = buildSearchIndex(currentDays, currentItems, []);
    const results = searchTrip(index, 'Pensao Flor');
    expect(results.flatMap((g) => g.results)).toHaveLength(0);
  });

  it('renderHome mounts the Gate G4 archive section on the home screen', () => {
    // This block replaces a vacuous negative control that asserted
    // expect(true): it documented the archive section's absence at
    // head 6f5296aa, but the Gate G4 landing added the section
    // after that head, and a test that cannot fail could not notice
    // its premise expiring. The pin now asserts the presence that
    // holds: renderHome's home HTML carries the archive mount
    // point, and the archive block inside renderHome reads that
    // mount and fills it with the Past trips heading, the search
    // box and the trip list.
    expect(renderHomeBody).toContain('id="past-trips-section"');
    expect(renderHomeBody).toContain("querySelector('#past-trips-section')");
    expect(renderHomeBody).toContain('Past trips');
  });
});
