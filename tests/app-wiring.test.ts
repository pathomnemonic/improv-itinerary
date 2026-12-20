import { beforeEach, describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { App, buildReadinessNextForTomorrow } from '../src/ui/app';
import { buildMoneyView } from '../src/core/money';
import { makeFxRate, withRate, type FxSettings } from '../src/core/fx';
import type { BookingDetails, Branch, Check, Day, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Smoke tests for the persistence adapters the app shell wiring relies
// on: readiness retire (removeCheck) and just in time dismissal storage.
// The suite has no DOM pattern for the App class itself, so the wiring
// is covered at the repo seam it is built on.

let repo: Repo;

beforeEach(async () => {
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
});

function makeCheck(overrides: Partial<Check> = {}): Check {
  return {
    id: 'check_1',
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: 'Thailand TDAC: window opens Mar 9, due by arrival Mar 12',
    deadline: '2027-03-12',
    done: false,
    createdBy: 'user_1',
    createdAtISO: '2026-11-28T00:00:00Z',
    generated: true,
    sourceRef: 'th-tdac',
    country: 'Thailand',
    ...overrides,
  };
}

describe('readiness retire through the repo', () => {
  it('removeCheck deletes the check and leaves the others', async () => {
    await repo.saveCheck(makeCheck());
    await repo.saveCheck(makeCheck({ id: 'check_2', title: 'Book the airport taxi' }));
    await repo.removeCheck('check_1');
    const remaining = await repo.listChecks('trip_1');
    expect(remaining.map((c) => c.id)).toEqual(['check_2']);
  });

  it('removing a missing check is not an error', async () => {
    await expect(repo.removeCheck('nope')).resolves.toBeUndefined();
    expect(await repo.listChecks('trip_1')).toEqual([]);
  });
});

type AppRenderers = {
  dayCard(trip: Trip, day: Day): Promise<string>;
  moneyOverviewHtml(view: ReturnType<typeof buildMoneyView>, fx?: FxSettings): string;
  moneySplitSection(trip: Trip, items: Item[]): Promise<string>;
};

function makeRenderers(): AppRenderers {
  return new App(
    {} as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  ) as unknown as AppRenderers;
}

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'other',
    provider: '',
    reference: '',
    address: '',
    cutoffs: [],
    ...overrides,
  };
}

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
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

describe('app Plan and Money renderers', () => {
  const trip: Trip = {
    id: 'trip_1',
    title: 'Renderer Trip',
    startDate: '2027-05-14',
    endDate: '2027-05-14',
    destinations: ['Lisbon'],
    createdBy: 'user_1',
    createdAtISO: '2026-11-01T00:00:00Z',
  };
  const day: Day = {
    id: 'day_1',
    tripId: trip.id,
    date: '2027-05-14',
    title: 'Arrival',
    note: '',
  };

  it('formats the Plan flight departure in the origin airport zone', async () => {
    await repo.saveItem(
      makeItem({
        kind: 'booking',
        title: 'ZZ214 London Heathrow to Lisbon',
        startMin: 520,
        endMin: 680,
        booking: makeBooking({
          subtype: 'flight',
          provider: 'Sample Air',
          reference: 'SAMPLE-LIS-F001',
          flightNumber: 'ZZ214',
          fromCode: 'LHR',
          toCode: 'LIS',
          fromCity: 'London',
          toCity: 'Lisbon',
          departureUtc: '2027-05-14T07:40:00.000Z',
        }),
      }),
    );

    const html = await makeRenderers().dayCard(trip, day);
    // The title already leads with the flight number, so the detail
    // line starts at the route instead of repeating it.
    expect(html).toContain('LHR to LIS · departs Fri, May 14 · 8:40 AM');
    expect(html).not.toContain('ref SAMPLE-LIS-F001');
    expect(html).not.toContain('ZZ214 · LHR');
    expect(html).not.toContain('2027-05-14T07:40:00.000Z');
    expect(html).not.toContain('UTC</div>');
  });

  it('branch option cards carry a radio mark and pressed state from the real selection', async () => {
    const branch: Branch = {
      id: 'branch_1',
      tripId: trip.id,
      dayId: day.id,
      label: 'Belém afternoon, by weather',
      scope: 'block',
      options: [
        { id: 'river', label: 'Riverside walk (if dry)' },
        { id: 'museum', label: 'MAAT museum (if wet)' },
      ],
      selectedOptionId: 'museum',
      createdBy: 'user_1',
    };
    await repo.saveBranch(branch);

    const html = await makeRenderers().dayCard(trip, day);
    // The chosen option: chosen card, pressed button, radio mark.
    expect(html).toContain('branch__option chosen');
    expect(html).toContain('data-option="museum" aria-pressed="true"');
    // The unchosen option: unpressed, but the radio mark is still
    // there, so the card reads as a choice before it is chosen.
    expect(html).toContain('data-option="river" aria-pressed="false"');
    expect(html.match(/branch__option-radio/g)).toHaveLength(2);
    expect(html).toContain('data-action="branch-select"');
  });

  it('an open branch presses neither option', async () => {
    const branch: Branch = {
      id: 'branch_1',
      tripId: trip.id,
      dayId: day.id,
      label: 'Belém afternoon, by weather',
      scope: 'block',
      options: [
        { id: 'river', label: 'Riverside walk (if dry)' },
        { id: 'museum', label: 'MAAT museum (if wet)' },
      ],
      selectedOptionId: null,
      createdBy: 'user_1',
    };
    await repo.saveBranch(branch);

    const html = await makeRenderers().dayCard(trip, day);
    expect(html).not.toContain('aria-pressed="true"');
    expect(html).not.toContain('branch__option chosen');
    expect(html.match(/branch__option-radio/g)).toHaveLength(2);
  });

  it('labels Money hero, still due, stay, and day amounts with currencies', () => {
    const stay = makeItem({
      kind: 'booking',
      title: 'Sample Guesthouse',
      costAmount: 539,
      costCurrency: 'EUR',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Sample Stays',
        reference: 'SAMPLE-LIS-H001',
        checkInDate: '2027-05-14',
        checkOutDate: '2027-05-15',
        nights: 1,
        balanceDueAmount: 100,
        balanceDueCurrency: 'EUR',
      }),
    });
    const view = buildMoneyView({ trip, days: [day], items: [stay] });
    const html = makeRenderers().moneyOverviewHtml(view);

    expect(html).toContain('Bookings EUR 539.00 · Other EUR 0.00');
    expect(html).toContain('money__total-status">Total spend</span>');
    expect(html).toContain('money__due-amount">100.00 EUR</span>');
    expect(html).toContain('Balance due at property: 100.00 EUR');
    expect(html).toContain('money__day-totals">539.00 EUR</span>');
  });

  it('labels the stay figure as its cost with the nights it covers', () => {
    const stay = makeItem({
      kind: 'booking',
      title: 'Sample Guesthouse',
      costAmount: 390,
      costCurrency: 'EUR',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Sample Stays',
        reference: 'SAMPLE-LIS-H002',
        checkInDate: '2027-05-14',
        checkOutDate: '2027-05-17',
        nights: 3,
      }),
    });
    const view = buildMoneyView({ trip, days: [day], items: [stay] });
    const html = makeRenderers().moneyOverviewHtml(view);
    expect(html).toContain('Stay cost 390.00 EUR · 3 nights');
    // No balance recorded: no balance wording is invented for the row.
    expect(html).not.toContain('Balance due at property');
  });

  it('leads Money with the home currency bottom line and opens the Other lump', () => {
    const stay = makeItem({
      kind: 'booking',
      title: 'Sample Guesthouse',
      costAmount: 539,
      costCurrency: 'EUR',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Sample Stays',
        reference: 'SAMPLE-LIS-H003',
        checkInDate: '2027-05-14',
        nights: 1,
      }),
    });
    const tour = makeItem({
      kind: 'anchor',
      title: 'River tour',
      costAmount: 61,
      costCurrency: 'EUR',
    });
    const fx = withRate(
      { homeCurrency: null, rates: {} },
      makeFxRate('EUR', 'USD', 1.08, '2026-11-20')!,
    );
    const view = buildMoneyView({ trip, days: [day], items: [stay, tour] });
    const html = makeRenderers().moneyOverviewHtml(view, fx);
    // The headline is the one home currency figure: 600 EUR at 1.08.
    expect(html).toContain('money__bottomline-amount">648.00</span>');
    expect(html).toContain('Total spend in your home currency');
    expect(html.indexOf('money__bottomline')).toBeLessThan(html.indexOf('money__total-amount'));
    // The EUR total opens to its items; the Other 61.00 is the tour,
    // named, not a lump.
    expect(html).toContain('What this adds up from');
    expect(html).toContain('Sample Guesthouse');
    expect(html).toContain('River tour');
    expect(html).toContain('61.00 EUR');
  });

  it('renders a cost free day as a No costs logged row, not a missing day', () => {
    const stay = makeItem({
      kind: 'booking',
      title: 'Sample Guesthouse',
      costAmount: 390,
      costCurrency: 'EUR',
      booking: makeBooking({
        subtype: 'hotel',
        provider: 'Sample Stays',
        reference: 'SAMPLE-LIS-H002',
        nights: 3,
      }),
    });
    const quietDay: Day = { ...day, id: 'day_2', date: '2027-05-15', title: 'Quiet day' };
    const view = buildMoneyView({ trip, days: [day, quietDay], items: [stay] });
    const html = makeRenderers().moneyOverviewHtml(view);
    expect(html).toContain('money__day-totals">390.00 EUR</span>');
    expect(html).toContain('No costs logged');
  });

  it('drops the derived times note from the day card', async () => {
    const html = await makeRenderers().dayCard(trip, day);
    expect(html).not.toContain('derived from the timed items');
    expect(html).not.toContain('Day times:');
  });

  it('makes the split empty state an action to the Trip tab, not a dead end', async () => {
    const html = await makeRenderers().moneySplitSection(trip, []);
    expect(html).toContain('data-action="goto-companions"');
    expect(html).toContain('href="#/trip/trip_1/trip"');
    expect(html).toContain('>Add companions</a>');
    expect(html).not.toContain('Add companions in the trip view to split costs with them.');
  });
});

type AppChrome = {
  tabBar(tripId: string, active: 'today' | 'plan' | 'wallet' | 'explore' | 'trip'): string;
  planStrip(tripId: string, active: 'bench' | 'learn' | 'discover' | 'guide'): string;
  kitStrip(tripId: string, active: 'documents' | 'essentials' | 'money'): string;
  tripStrip(tripId: string, active: 'tasks' | 'packing'): string;
  groupVotesHtml(trip: Trip): Promise<string>;
};

function makeChrome(): AppChrome {
  return new App(
    {} as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  ) as unknown as AppChrome;
}

describe('app navigation chrome (six tabs)', () => {
  const trip: Trip = {
    id: 'trip_1',
    title: 'Chrome Trip',
    startDate: '2027-05-14',
    endDate: '2027-05-15',
    destinations: ['Lisbon'],
    createdBy: 'user_1',
    createdAtISO: '2026-11-01T00:00:00Z',
  };

  it('renders the six tabs: Trips, Today, Itinerary, Wallet, Explore, Trip', () => {
    const html = makeChrome().tabBar('trip_1', 'plan');
    expect(html).toContain('href="#/"');
    expect(html).toContain('href="#/trip/trip_1/today"');
    expect(html).toContain('href="#/trip/trip_1/kit"');
    expect(html).toContain('href="#/trip/trip_1/highlights"');
    expect(html).toContain('href="#/trip/trip_1/trip"');
    for (const label of ['Trips', 'Today', 'Itinerary', 'Wallet', 'Explore', 'Trip']) {
      expect(html).toContain('>' + label + '</a>');
    }
    expect(html.match(/class="tab-bar__link/g)).toHaveLength(6);
    // The active tab is marked, and only it.
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('tab-bar__link--active" href="#/trip/trip_1"');
  });

  it('presents saved ideas, Find new, Learn and the Guide as sections of Explore', () => {
    const html = makeChrome().planStrip('trip_1', 'bench');
    expect(html).toContain('href="#/trip/trip_1/highlights"');
    expect(html).toContain('>Saved ideas</a>');
    expect(html).toContain('href="#/trip/trip_1/discover"');
    expect(html).toContain('>Find new</a>');
    expect(html).toContain('href="#/trip/trip_1/learn"');
    expect(html).toContain('>Learn</a>');
    expect(html).toContain('href="#/trip/trip_1/guide"');
    expect(html).toContain('>Guide</a>');
  });

  it('groups Documents, Essentials and Money inside Wallet', () => {
    const html = makeChrome().kitStrip('trip_1', 'documents');
    expect(html).toContain('href="#/trip/trip_1/vault"');
    expect(html).toContain('>Documents</a>');
    expect(html).toContain('href="#/trip/trip_1/essentials"');
    expect(html).toContain('>Essentials</a>');
    expect(html).toContain('href="#/trip/trip_1/money"');
    expect(html).toContain('>Money</a>');
    expect(html).not.toContain('/checks');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it('keeps the Checklist and Packing lists under the Trip tab', () => {
    const html = makeChrome().tripStrip('trip_1', 'packing');
    expect(html).toContain('href="#/trip/trip_1/checks"');
    expect(html).toContain('>Checklist</a>');
    expect(html).toContain('href="#/trip/trip_1/packing"');
    expect(html).toContain('>Packing</a>');
  });

  it('summarizes group votes on branches for the Trip tab', async () => {
    const chrome = makeChrome();
    expect(await chrome.groupVotesHtml(trip)).toContain('No votes yet');
    await repo.saveTrip(trip);
    await repo.saveDay({
      id: 'day_1',
      tripId: 'trip_1',
      date: '2027-05-14',
      title: '',
      note: '',
    });
    await repo.saveBranch({
      id: 'branch_1',
      tripId: 'trip_1',
      dayId: 'day_1',
      label: 'Evening plan',
      scope: 'evening',
      options: [
        { id: 'opt_a', label: 'Fado night' },
        { id: 'opt_b', label: 'River walk' },
      ],
      selectedOptionId: null,
      createdBy: 'user_1',
    });
    await repo.saveVote({
      id: 'vote_1',
      tripId: 'trip_1',
      subjectKind: 'branchOption',
      subjectId: 'branch_1:opt_a',
      companionId: 'owner',
      choice: 'up',
      atISO: '2026-11-28T00:00:00Z',
    });
    const html = await chrome.groupVotesHtml(trip);
    expect(html).toContain('Evening plan');
    expect(html).toContain('Fado night');
    expect(html).toContain('1 up · 0 down');
    expect(html).toContain('Group pick');
  });
});

describe('readiness assembly in Today (tomorrow branches wiring)', () => {
  // The full renderToday mount is not reachable in this suite (no
  // DOM), so the wiring is pinned at the seam renderToday calls:
  // buildReadinessNextForTomorrow in src/ui/app.ts. The repo double
  // records every listBranches call, so the test proves the assembly
  // loads the branches of the NEXT day, never today's.
  const trip: Trip = {
    id: 'trip_1',
    title: 'Readiness Trip',
    startDate: '2027-03-12',
    endDate: '2027-03-13',
    destinations: ['Lisbon', 'Porto'],
    createdBy: 'user_1',
    createdAtISO: '2026-11-01T00:00:00Z',
  };
  const todayDay: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-03-12', title: 'Lisbon', note: '' };
  const tomorrowDay: Day = { id: 'day_2', tripId: 'trip_1', date: '2027-03-13', title: 'Porto', note: '' };

  const tomorrowBranch: Branch = {
    id: 'br_tomorrow',
    tripId: 'trip_1',
    dayId: 'day_2',
    label: 'Tomorrow plan',
    scope: 'day',
    options: [
      { id: 'opt_a', label: 'Museum option' },
      { id: 'opt_b', label: 'Gallery option' },
    ],
    selectedOptionId: 'opt_b',
    createdBy: 'user_1',
  };

  it('loads branches for tomorrow and names the chosen option item as first commitment', async () => {
    const calls: string[] = [];
    const repoDouble = {
      listBranches: async (dayId: string): Promise<Branch[]> => {
        calls.push(dayId);
        return dayId === 'day_2' ? [tomorrowBranch] : [];
      },
    };
    const readiness = await buildReadinessNextForTomorrow(
      repoDouble,
      {
        trip,
        days: [todayDay, tomorrowDay],
        items: [
          makeItem({
            id: 'unchosen',
            dayId: 'day_2',
            title: 'Unchosen branch museum',
            startMin: 480,
            branchId: 'br_tomorrow',
            branchOptionId: 'opt_a',
          }),
          makeItem({
            id: 'chosen',
            dayId: 'day_2',
            title: 'Chosen branch gallery',
            startMin: 540,
            branchId: 'br_tomorrow',
            branchOptionId: 'opt_b',
          }),
        ],
        checks: [],
        bundle: null,
        now: '2027-03-12T20:00:00Z',
        currentDayId: 'day_1',
      },
      tomorrowDay,
    );
    expect(calls).toEqual(['day_2']);
    expect(readiness.firstCommitment?.itemId).toBe('chosen');
    expect(readiness.firstCommitmentLine).toBe('First tomorrow: Chosen branch gallery at 9:00 AM');
  });

  it('with no next day, loads no branches and reports the trip ends', async () => {
    const calls: string[] = [];
    const repoDouble = {
      listBranches: async (dayId: string): Promise<Branch[]> => {
        calls.push(dayId);
        return [tomorrowBranch];
      },
    };
    const readiness = await buildReadinessNextForTomorrow(
      repoDouble,
      {
        trip,
        days: [todayDay],
        items: [],
        checks: [],
        bundle: null,
        now: '2027-03-12T20:00:00Z',
        currentDayId: 'day_1',
      },
      undefined,
    );
    expect(calls).toEqual([]);
    expect(readiness.tripEnds).toBe(true);
    expect(readiness.firstCommitment).toBeNull();
  });
});

describe('just in time dismissals through the repo', () => {
  it('starts empty, records a dismissal once, and keeps trips separate', async () => {
    expect(await repo.listJitDismissed('trip_1')).toEqual([]);
    await repo.dismissJitCard('trip_1', 'border:check_1');
    await repo.dismissJitCard('trip_1', 'border:check_1');
    await repo.dismissJitCard('trip_1', 'place:lisbon');
    expect(await repo.listJitDismissed('trip_1')).toEqual([
      'border:check_1',
      'place:lisbon',
    ]);
    expect(await repo.listJitDismissed('trip_2')).toEqual([]);
  });
});

describe('chores notice dismissal through the repo', () => {
  it('starts undismissed, records the dismissal, and keeps trips separate', async () => {
    expect(await repo.isChoresNoticeDismissed('trip_1')).toBe(false);
    await repo.dismissChoresNotice('trip_1');
    await repo.dismissChoresNotice('trip_1');
    expect(await repo.isChoresNoticeDismissed('trip_1')).toBe(true);
    expect(await repo.isChoresNoticeDismissed('trip_2')).toBe(false);
  });
});
