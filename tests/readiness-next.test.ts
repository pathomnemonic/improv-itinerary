import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildReadinessNext,
  READINESS_PREPARATION_LINE,
  type ReadinessBundleLike,
} from '../src/core/readiness-next';
import { buildTomorrowPack } from '../src/core/tomorrow-pack';
import { prepareTomorrowBundle } from '../src/services/tomorrow-bundle';
import {
  EngineVaultService,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
} from '../src/services/vault';
import type { BookingDetails, Branch, Check, Day, Item, Trip } from '../src/core/types';

// Ready for tomorrow (core/readiness-next.ts): the bundle manifest's
// verified counts adapted without recounting, checks due tomorrow
// from the checks machinery, tomorrow's first timed commitment, and
// the standing preparation line. All data fictional.

const trip: Trip = {
  id: 'trip_1',
  title: 'Sample Portugal trip',
  startDate: '2027-03-12',
  endDate: '2027-03-14',
  destinations: ['Lisbon', 'Porto'],
  createdBy: 'traveler',
  createdAtISO: '2027-03-01T00:00:00Z',
};

const days: Day[] = [
  { id: 'day_1', tripId: 'trip_1', date: '2027-03-12', title: 'Lisbon', note: '' },
  { id: 'day_2', tripId: 'trip_1', date: '2027-03-13', title: 'Porto', note: '' },
  { id: 'day_3', tripId: 'trip_1', date: '2027-03-14', title: 'Porto', note: '' },
];

// Evening of day 1, UTC: today is day_1, tomorrow is day_2.
const NOW = '2027-03-12T20:00:00Z';

function item(o: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_2',
    kind: 'anchor',
    title: o.id,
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
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'traveler',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...o,
  };
}

function check(o: Partial<Check> & { id: string }): Check {
  return {
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: o.id,
    deadline: '2027-03-13',
    done: false,
    createdBy: 'traveler',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...o,
  };
}

function bundle(o: Partial<ReadinessBundleLike> = {}): ReadinessBundleLike {
  return {
    ticketsSaved: 2,
    ticketsTotal: 2,
    photosSaved: 1,
    photosTotal: 1,
    missing: [],
    ...o,
  };
}

function build(o: Partial<Parameters<typeof buildReadinessNext>[0]> = {}) {
  return buildReadinessNext({
    trip,
    days,
    items: [],
    checks: [],
    bundle: bundle(),
    now: NOW,
    ...o,
  });
}

describe('buildReadinessNext: saved for offline, from the bundle manifest', () => {
  it('names the manifest misses exactly and counts only verified saves', () => {
    const r = build({
      bundle: bundle({
        ticketsSaved: 1,
        ticketsTotal: 2,
        photosSaved: 1,
        photosTotal: 1,
        missing: [{ label: 'Train to Coimbra' }],
      }),
    });
    expect(r.tomorrowDayId).toBe('day_2');
    expect(r.tomorrowDate).toBe('2027-03-13');
    expect(r.saved).toEqual({
      savedCount: 2,
      totalCount: 3,
      ticketsSaved: 1,
      ticketsTotal: 2,
      photosSaved: 1,
      photosTotal: 1,
      missingNames: ['Train to Coimbra'],
      complete: false,
    });
    expect(r.readyLine).toBe('Ready for tomorrow: 2 of 3 saved');
  });

  it('the all saved case: complete, no misses, full count in the line', () => {
    const r = build({});
    expect(r.saved?.complete).toBe(true);
    expect(r.saved?.missingNames).toEqual([]);
    expect(r.saved?.savedCount).toBe(3);
    expect(r.readyLine).toBe('Ready for tomorrow: 3 of 3 saved');
  });

  it('makes no saved claim from a bundle prepared for a different day', () => {
    // Cross review probe: TomorrowBundle carries dayId and tripId, but
    // the structural adapter dropped both, so a bundle for day_3 was
    // silently reported as tomorrow (day_2)'s saved counts.
    const wrongDay = {
      ...bundle({ ticketsSaved: 0, ticketsTotal: 5, missing: [{ label: 'Day 3 thing' }] }),
      dayId: 'day_3',
      tripId: 'trip_1',
    } as ReadinessBundleLike;
    const r = build({ bundle: wrongDay });
    expect(r.tomorrowDayId).toBe('day_2');
    expect(r.saved).toBeNull();
    expect(r.readyLine).toBe('Ready for tomorrow');
  });

  it('makes no saved claim when no bundle was handed in', () => {
    const r = build({ bundle: null });
    expect(r.saved).toBeNull();
    expect(r.readyLine).toBe('Ready for tomorrow');
  });
});

describe('buildReadinessNext: checks due tomorrow', () => {
  it('lists open checks due tomorrow, and excludes due today, later, and done', () => {
    const r = build({
      checks: [
        check({ id: 'c_due', title: 'Book the sample museum entry' }),
        check({ id: 'c_today', title: 'Due today', deadline: '2027-03-12' }),
        check({ id: 'c_later', title: 'Due later', deadline: '2027-03-14' }),
        check({ id: 'c_done', title: 'Already done', done: true }),
        check({ id: 'c_other_trip', title: 'Another trip', tripId: 'trip_2' }),
      ],
    });
    expect(r.dueTomorrow).toEqual([{ id: 'c_due', title: 'Book the sample museum entry' }]);
  });
});

describe('buildReadinessNext: first commitment', () => {
  it('picks tomorrow\u2019s first timed anchor or booking, ignoring bench, dropped, and untimed', () => {
    const r = build({
      items: [
        item({ id: 'late', title: 'Evening fado show', startMin: 1200, sortOrder: 2 }),
        item({ id: 'early', title: 'Train to Coimbra', kind: 'booking', startMin: 540, sortOrder: 1 }),
        item({ id: 'bench_timed', title: 'Bench lookout', kind: 'bench', startMin: 480 }),
        item({ id: 'dropped_early', title: 'Dropped dawn walk', startMin: 360, status: 'dropped' }),
        item({ id: 'untimed', title: 'Untimed anchor', startMin: null }),
        item({ id: 'today_item', title: 'Today item', dayId: 'day_1', startMin: 300 }),
      ],
    });
    expect(r.firstCommitment).toEqual({
      itemId: 'early',
      title: 'Train to Coimbra',
      startMin: 540,
      timeLabel: '9:00 AM',
    });
    expect(r.firstCommitmentLine).toBe('First tomorrow: Train to Coimbra at 9:00 AM');
  });

  it('a tomorrow with no timed items is honestly open', () => {
    const r = build({
      items: [
        item({ id: 'untimed', title: 'Wander the old town', startMin: null }),
        item({ id: 'bench1', title: 'Bench cafe', kind: 'bench', startMin: 600 }),
      ],
    });
    expect(r.firstCommitment).toBeNull();
    expect(r.firstCommitmentLine).toBe('Nothing timed tomorrow; the day is open.');
  });
});

function branch(o: Partial<Branch> & { id: string }): Branch {
  return {
    tripId: 'trip_1',
    dayId: 'day_2',
    label: o.id,
    scope: 'day',
    options: [
      { id: 'opt_a', label: 'Museum option' },
      { id: 'opt_b', label: 'Gallery option' },
    ],
    selectedOptionId: null,
    createdBy: 'traveler',
    ...o,
  };
}

describe('buildReadinessNext: first commitment is branch aware', () => {
  it('skips a member of the unchosen option and names the chosen option member', () => {
    const r = build({
      branches: [branch({ id: 'br_1', selectedOptionId: 'opt_b' })],
      items: [
        item({
          id: 'unchosen',
          title: 'Unchosen branch museum',
          startMin: 480,
          branchId: 'br_1',
          branchOptionId: 'opt_a',
        }),
        item({
          id: 'chosen',
          title: 'Chosen branch gallery',
          startMin: 540,
          branchId: 'br_1',
          branchOptionId: 'opt_b',
        }),
      ],
    });
    expect(r.firstCommitment?.itemId).toBe('chosen');
    expect(r.firstCommitmentLine).toBe('First tomorrow: Chosen branch gallery at 9:00 AM');
  });

  it('skips a member of a branch with no selection yet and names the next qualifying item', () => {
    const r = build({
      branches: [branch({ id: 'br_1', selectedOptionId: null })],
      items: [
        item({
          id: 'provisional',
          title: 'Undecided branch museum',
          startMin: 480,
          branchId: 'br_1',
          branchOptionId: 'opt_a',
        }),
        item({ id: 'plain', title: 'Morning train', kind: 'booking', startMin: 600 }),
      ],
    });
    expect(r.firstCommitment?.itemId).toBe('plain');
    expect(r.firstCommitmentLine).toBe('First tomorrow: Morning train at 10:00 AM');
  });

  it('an item starting at or beyond 1440 is not tomorrow\u2019s commitment', () => {
    const r = build({
      items: [
        item({ id: 'overflow', title: 'Previous day late event', startMin: 1500, endMin: 1560 }),
      ],
    });
    expect(r.firstCommitment).toBeNull();
    expect(r.firstCommitmentLine).toBe('Nothing timed tomorrow; the day is open.');
  });

  it('an unselected branch member as the only timed item leaves the day honestly open', () => {
    const r = build({
      branches: [branch({ id: 'br_1', selectedOptionId: null })],
      items: [
        item({
          id: 'provisional',
          title: 'Undecided branch museum',
          startMin: 480,
          branchId: 'br_1',
          branchOptionId: 'opt_a',
        }),
      ],
    });
    expect(r.firstCommitment).toBeNull();
    expect(r.firstCommitmentLine).toBe('Nothing timed tomorrow; the day is open.');
  });

});

describe('buildReadinessNext: last day and preparation line', () => {
  it('the last day of the trip reports the trip ends and carries no tomorrow items', () => {
    const r = build({
      now: '2027-03-14T20:00:00Z',
      checks: [check({ id: 'c_next', title: 'Due after the trip', deadline: '2027-03-15' })],
      items: [item({ id: 'x', dayId: 'day_3', startMin: 600 })],
    });
    expect(r.tripEnds).toBe(true);
    expect(r.readyLine).toBe('This is the last day of the trip.');
    expect(r.tomorrowDayId).toBeNull();
    expect(r.tomorrowDate).toBeNull();
    expect(r.saved).toBeNull();
    expect(r.dueTomorrow).toEqual([]);
    expect(r.firstCommitment).toBeNull();
    expect(r.firstCommitmentLine).toBeNull();
  });

  it('carries the standing preparation line, worded as a reminder', () => {
    const r = build({});
    expect(r.preparationLine).toBe('Charge the phone and pack a power bank tonight.');
    expect(READINESS_PREPARATION_LINE).toBe(r.preparationLine);
  });

  it('currentDayId names today when the caller renders a specific day', () => {
    const r = build({ now: '2027-03-01T09:00:00Z', currentDayId: 'day_2' });
    expect(r.todayDayId).toBe('day_2');
    expect(r.tomorrowDayId).toBe('day_3');
    expect(r.tomorrowDate).toBe('2027-03-14');
  });
});

// The adapter against the real thing: a bundle prepared by
// services/tomorrow-bundle.ts feeds buildReadinessNext directly, and
// the misses it names are the bundle's own labels.
class MemoryVaultEngine implements VaultEngine {
  entries = new Map<string, { doc: VaultDocument; data: StoredBlob }>();
  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    this.entries.set(doc.id, { doc: { ...doc }, data: { bytes: data.bytes.slice(0), type: data.type } });
  }
  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    const e = this.entries.get(id);
    return e ? { doc: { ...e.doc }, data: { bytes: e.data.bytes.slice(0), type: e.data.type } } : null;
  }
  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    return [...this.entries.values()].filter((e) => e.doc.tripId === tripId).map((e) => ({ ...e.doc }));
  }
  async remove(id: string): Promise<void> {
    this.entries.delete(id);
  }
}

function booking(over: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...over };
}

describe('buildReadinessNext: fed by a real prepared bundle', () => {
  let vault: EngineVaultService;

  beforeEach(() => {
    vault = new EngineVaultService({ engine: new MemoryVaultEngine(), storage: undefined });
  });

  it('names the ticket with no document, exactly as the manifest does', async () => {
    const flight = item({
      id: 'item_flight',
      kind: 'booking',
      title: 'Flight to Porto',
      booking: booking({ subtype: 'flight', provider: 'Sample Air', reference: 'FAKE1' }),
    });
    const train = item({
      id: 'item_train',
      kind: 'booking',
      title: 'Train to Coimbra',
      booking: booking({ subtype: 'transport', provider: 'Sample Rail', reference: 'FAKE2' }),
    });
    await vault.attach(new Blob([new Uint8Array([1, 2, 3])], { type: 'application/pdf' }), {
      tripId: 'trip_1',
      dayId: 'day_2',
      itemId: 'item_flight',
      linkedItemId: 'item_flight',
      createdBy: 'traveler',
    });
    const pack = buildTomorrowPack({ day: days[1], items: [flight, train], checks: [], documentIds: [] });
    const realBundle = await prepareTomorrowBundle({ pack, tripId: 'trip_1', vault, photos: [] });

    const r = build({ items: [flight, train], bundle: realBundle });
    expect(r.saved?.savedCount).toBe(1);
    expect(r.saved?.totalCount).toBe(2);
    expect(r.saved?.missingNames).toEqual(['Train to Coimbra']);
    expect(r.readyLine).toBe('Ready for tomorrow: 1 of 2 saved');
  });
});
