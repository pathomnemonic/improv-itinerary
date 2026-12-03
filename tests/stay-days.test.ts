import { describe, expect, it } from 'vitest';
import { stayCoveredDates, stayPresenceForDay, stayingAtLine } from '../src/core/stay-days';
import { mount as mountJourney } from '../src/ui/journey';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';
import { FakeElement, installFakeDocument } from './fake-dom';

// Stay presence on every stay day: the booking record stays on its
// check in day; later covered days show one slim "Staying at" line.
// All properties and trips here are fictional.

const DAYS: Day[] = ['2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15'].map(
  (date, i) => ({ id: 'day_' + (i + 1), tripId: 'trip_1', date, title: '', note: '' }),
);

let seq = 0;
function stayItem(overrides: Partial<Item> = {}, booking: Partial<BookingDetails> = {}): Item {
  seq += 1;
  return {
    id: 'stay_' + seq,
    tripId: 'trip_1',
    dayId: DAYS[1].id,
    kind: 'booking',
    title: 'Harbor Lights Hotel',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: {
      subtype: 'hotel',
      provider: 'TestStays',
      reference: 'TESTS1',
      address: '',
      cutoffs: [],
      checkInDate: '2027-03-12',
      checkOutDate: '2027-03-15',
      nights: 3,
      ...booking,
    },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 90,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('stayCoveredDates', () => {
  it('covers check in through the night before check out', () => {
    expect(stayCoveredDates('2027-03-12', '2027-03-15', 3)).toEqual([
      '2027-03-12',
      '2027-03-13',
      '2027-03-14',
    ]);
  });

  it('falls back to the night count when no check out date is carried', () => {
    expect(stayCoveredDates('2027-03-12', undefined, 2)).toEqual(['2027-03-12', '2027-03-13']);
  });

  it('covers only the check in day when nothing else is readable', () => {
    expect(stayCoveredDates('2027-03-12', undefined, undefined)).toEqual(['2027-03-12']);
    expect(stayCoveredDates(null, null, null)).toEqual([]);
  });

  it('covers nothing for a zero or negative length stay', () => {
    // Check out on or before check in: the check out day is never a
    // night at the property, so no day is covered, not even check in.
    expect(stayCoveredDates('2027-03-12', '2027-03-12', 0)).toEqual([]);
    expect(stayCoveredDates('2027-03-12', '2027-03-11', 3)).toEqual([]);
  });
});

describe('stayPresenceForDay', () => {
  const stay = stayItem();

  it('marks the check in day as the check in day', () => {
    const presence = stayPresenceForDay(DAYS[1], DAYS, [stay]);
    expect(presence).toHaveLength(1);
    expect(presence[0].isCheckInDay).toBe(true);
    expect(presence[0].propertyName).toBe('Harbor Lights Hotel');
  });

  it('covers the middle and last nights, but not the check out day', () => {
    for (const day of [DAYS[2], DAYS[3]]) {
      const presence = stayPresenceForDay(day, DAYS, [stay]);
      expect(presence).toHaveLength(1);
      expect(presence[0].isCheckInDay).toBe(false);
      expect(stayingAtLine(presence[0])).toBe('Staying at Harbor Lights Hotel');
    }
    expect(stayPresenceForDay(DAYS[4], DAYS, [stay])).toEqual([]);
    expect(stayPresenceForDay(DAYS[0], DAYS, [stay])).toEqual([]);
  });

  it('marks the home day as the check in day when it differs from the check in date', () => {
    // The booking lives on DAYS[2] (2027-03-13) while its printed
    // check in date is 2027-03-12. The full booking card renders on
    // the home day, so that day counts as the check in day and must
    // not also get the slim line.
    const shifted = stayItem({ dayId: DAYS[2].id });
    const presence = stayPresenceForDay(DAYS[2], DAYS, [shifted]);
    expect(presence).toHaveLength(1);
    expect(presence[0].isCheckInDay).toBe(true);
    // The printed check in date itself is still a check in day.
    expect(stayPresenceForDay(DAYS[1], DAYS, [shifted])[0].isCheckInDay).toBe(true);
    // A later covered day that is neither is not.
    expect(stayPresenceForDay(DAYS[3], DAYS, [shifted])[0].isCheckInDay).toBe(false);
  });

  it('uses the home day when the booking carries no dates, covering that day only', () => {
    const undated = stayItem({ dayId: DAYS[2].id }, { checkInDate: undefined, checkOutDate: undefined, nights: undefined });
    const presence = stayPresenceForDay(DAYS[2], DAYS, [undated]);
    expect(presence).toHaveLength(1);
    expect(presence[0].isCheckInDay).toBe(true);
    expect(stayPresenceForDay(DAYS[3], DAYS, [undated])).toEqual([]);
  });

  it('ignores dropped stays and non stay bookings', () => {
    const dropped = stayItem({ status: 'dropped' });
    expect(stayPresenceForDay(DAYS[2], DAYS, [dropped])).toEqual([]);
    const flight = stayItem({}, { subtype: 'flight' });
    expect(stayPresenceForDay(DAYS[2], DAYS, [flight])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Day views: the slim line renders on covered days, and only there.
// ---------------------------------------------------------------------------

describe('journey staying line', () => {
  function renderJourney(day: Day, presence: { propertyName: string; isCheckInDay: boolean }[]): string {
    installFakeDocument();
    const container = new FakeElement('div');
    const anchor: Item = {
      ...stayItem(),
      id: 'anchor_1',
      kind: 'anchor',
      title: 'Museum visit',
      booking: null,
      dayId: day.id,
      startMin: 600,
      endMin: 660,
    };
    mountJourney(container as unknown as HTMLElement, {
      day,
      items: [anchor],
      nowMin: 500,
      stayPresence: presence,
    });
    return container.textContent;
  }

  it('renders one slim Staying at line on a later covered day', () => {
    const text = renderJourney(DAYS[2], [{ propertyName: 'Harbor Lights Hotel', isCheckInDay: false }]);
    expect(text.split('Staying at Harbor Lights Hotel')).toHaveLength(2);
  });

  it('renders no staying line on the check in day, where the full booking renders', () => {
    const text = renderJourney(DAYS[1], [{ propertyName: 'Harbor Lights Hotel', isCheckInDay: true }]);
    expect(text).not.toContain('Staying at');
  });
});

describe('plan day card staying line', () => {
  it('renders the slim line on a covered day and not on the check in day', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const app = new App(
      {} as HTMLElement,
      repo,
      {} as unknown as ParseService,
      {} as unknown as LocateService,
      {} as unknown as NotifyService,
      {} as unknown as VaultService,
    ) as unknown as {
      dayCard(trip: Trip, day: Day, presence?: ReturnType<typeof stayPresenceForDay>): Promise<string>;
    };
    const trip: Trip = {
      id: 'trip_1',
      title: 'Fictional stay trip',
      startDate: '2027-03-11',
      endDate: '2027-03-15',
      destinations: [],
      createdBy: 'tester',
      createdAtISO: '2027-01-01T00:00:00.000Z',
    };
    const stay = stayItem();
    await repo.saveItem(stay);
    const middle = await app.dayCard(trip, DAYS[2], stayPresenceForDay(DAYS[2], DAYS, [stay]));
    expect(middle).toContain('Staying at Harbor Lights Hotel');
    // The slim line only: the day card does not duplicate the booking
    // record (no second listing of the stay item itself).
    expect(middle.split('Harbor Lights Hotel')).toHaveLength(2);
    const checkIn = await app.dayCard(trip, DAYS[1], stayPresenceForDay(DAYS[1], DAYS, [stay]));
    expect(checkIn).not.toContain('Staying at');
    const after = await app.dayCard(trip, DAYS[4], stayPresenceForDay(DAYS[4], DAYS, [stay]));
    expect(after).not.toContain('Staying at');
  });
});
