import { describe, expect, it } from 'vitest';
import { buildReadinessNext } from '../src/core/readiness-next';
import { filterTonight, type TonightSourcedCandidate } from '../src/core/tonight';
import { buildTomorrowPack } from '../src/core/tomorrow-pack';
import type { Check, Day, Item, Trip } from '../src/core/types';

// Pass 3 slice 07 settlements (Claude Opus 4.6 review, verified against
// the code): readiness resolves "today" on the traveler's local
// calendar like the offline contract does, the tomorrow pack reads
// datetime deadlines in a real zone, and the Tonight title matcher
// does catch the review's example once titles are normalized. All
// trips, people, and amounts fictional.

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Sample Trip',
  startDate: '2027-03-12',
  endDate: '2027-03-14',
  destinations: ['Testville'],
  createdBy: 'traveler',
  createdAtISO: '2027-03-01T00:00:00Z',
};

const DAYS: Day[] = [
  { id: 'day_1', tripId: 'trip_1', date: '2027-03-12', title: 'One', note: '' },
  { id: 'day_2', tripId: 'trip_1', date: '2027-03-13', title: 'Two', note: '' },
  { id: 'day_3', tripId: 'trip_1', date: '2027-03-14', title: 'Three', note: '' },
];

function localKeyOf(iso: string): string {
  const d = new Date(iso);
  const mm = d.getMonth() + 1 < 10 ? '0' + (d.getMonth() + 1) : String(d.getMonth() + 1);
  const dd = d.getDate() < 10 ? '0' + d.getDate() : String(d.getDate());
  return d.getFullYear() + '-' + mm + '-' + dd;
}

describe('pass3 slice07 #10: readiness names today by the local calendar date, not the UTC date', () => {
  it('resolves today to the day carrying the local date of now', () => {
    const now = '2027-03-12T20:00:00Z';
    const key = localKeyOf(now);
    const result = buildReadinessNext({
      trip: TRIP,
      days: DAYS,
      items: [],
      checks: [],
      now,
    });
    expect(result.todayDate).toBe(key);
    expect(result.todayDayId).toBe(DAYS.find((d) => d.date === key)?.id ?? null);
  });
});

describe('pass3 slice07 #4: the tomorrow pack reads datetime deadlines in the given zone', () => {
  const packDay: Day = {
    id: 'day_pack',
    tripId: 'trip_1',
    date: '2025-06-16',
    title: 'Pack day',
    note: '',
  };
  // 16:00 UTC is 01:00 the next day in Tokyo: due on the pack day
  // there, still the 15th on a UTC reading.
  const check: Check = {
    id: 'check_visa',
    tripId: 'trip_1',
    dayId: 'day_other',
    itemId: null,
    title: 'Visa fee deadline',
    deadline: '2025-06-15T16:00:00Z',
    done: false,
    createdBy: 'traveler',
    createdAtISO: '2025-06-01T00:00:00Z',
  };

  it('includes the check when the zone puts its deadline on the pack day', () => {
    const pack = buildTomorrowPack({
      day: packDay,
      items: [],
      checks: [check],
      documentIds: [],
      timeZone: 'Asia/Tokyo',
    });
    expect(pack.entries.map((e) => e.refId)).toContain('check_visa');
  });

  it('leaves it out without a zone, where the UTC date is the day before', () => {
    const pack = buildTomorrowPack({
      day: packDay,
      items: [],
      checks: [check],
      documentIds: [],
    });
    expect(pack.entries.map((e) => e.refId)).not.toContain('check_visa');
  });
});

describe('pass3 slice07 #1: the Tonight matcher catches a short exact name inside a longer planned title', () => {
  function makeItem(overrides: Partial<Item> = {}): Item {
    return {
      id: 'item_1',
      tripId: 'trip_1',
      dayId: 'day_1',
      kind: 'anchor',
      title: 'Untitled',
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
      visibility: 'shared',
      createdAtISO: '2027-03-01T00:00:00Z',
      ...overrides,
    };
  }

  it('filters a "Jazz Bar" candidate when "Jazz Bar NYC" is already planned', () => {
    const planned = makeItem({ title: 'Jazz Bar NYC' });
    const candidates: TonightSourcedCandidate[] = [
      {
        title: 'Jazz Bar',
        kind: 'music',
        place: '',
        startsAtISO: '2027-03-12T21:00:00',
        sourceUrl: 'https://example.invalid/jazz-bar',
        sourceName: 'Fixture listings',
      },
      {
        title: 'Rooftop Cinema',
        kind: 'film',
        place: '',
        startsAtISO: '2027-03-12T22:00:00',
        sourceUrl: 'https://example.invalid/rooftop-cinema',
        sourceName: 'Fixture listings',
      },
    ];
    // Titles compare normalized: "Jazz Bar" folds to "jazz bar", eight
    // characters, which clears the substance bar against "jazz bar nyc"
    // and contains it, so the candidate is a duplicate, not a miss.
    const survivors = filterTonight(candidates, { days: DAYS, items: [planned] });
    expect(survivors.map((c) => c.title)).toEqual(['Rooftop Cinema']);
  });
});
