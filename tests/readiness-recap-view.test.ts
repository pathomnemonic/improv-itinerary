import { beforeAll, describe, expect, it } from 'vitest';
import { buildDayRecap } from '../src/core/recap';
import { buildReadinessNext, type ReadinessBundleLike } from '../src/core/readiness-next';
import { mount, type EveningRecapOptions } from '../src/ui/evening-recap';
import { FakeElement, installFakeDocument } from './fake-dom';
import type { Check, Day, Item, Trip } from '../src/core/types';

// View tests for the Ready for tomorrow section of the evening recap
// card: misses named, due checks listed, the first commitment shown,
// and the quiet one line case when everything is saved and nothing
// is due. All data fictional.

beforeAll(() => {
  installFakeDocument();
});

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
];

const day = days[0];

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'i1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Castle visit',
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'done',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'traveler',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function bundle(o: Partial<ReadinessBundleLike> = {}): ReadinessBundleLike {
  return { ticketsSaved: 2, ticketsTotal: 2, photosSaved: 1, photosTotal: 1, missing: [], ...o };
}

function options(o: {
  bundle?: ReadinessBundleLike;
  checks?: Check[];
  tomorrowItems?: Item[];
  now?: string;
} = {}): EveningRecapOptions {
  const recap = buildDayRecap({ day, items: [makeItem()], events: [], checks: [] });
  const readiness = buildReadinessNext({
    trip,
    days,
    items: o.tomorrowItems ?? [],
    checks: o.checks ?? [],
    bundle: o.bundle ?? bundle(),
    now: o.now ?? '2027-03-12T20:00:00Z',
    currentDayId: 'day_1',
  });
  return { recap, line: '1 thing done.', readiness };
}

function byClass(root: FakeElement, className: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if ((el.className ?? '').split(' ').includes(className)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

function texts(root: FakeElement, className: string): string[] {
  return byClass(root, className).map((e) => e.textContent ?? '');
}

describe('evening recap view: Ready for tomorrow', () => {
  it('renders the readiness line, the named misses, due checks, first commitment, and prep line', () => {
    const container = new FakeElement('div');
    mount(
      container as unknown as HTMLElement,
      options({
        bundle: bundle({
          ticketsSaved: 1,
          ticketsTotal: 2,
          missing: [{ label: 'Train to Coimbra' }],
        }),
        checks: [
          {
            id: 'c1',
            tripId: 'trip_1',
            dayId: null,
            itemId: null,
            title: 'Book the sample museum entry',
            deadline: '2027-03-13',
            done: false,
            createdBy: 'traveler',
            createdAtISO: '2027-03-01T00:00:00Z',
          },
        ],
        tomorrowItems: [
          makeItem({ id: 't1', dayId: 'day_2', title: 'Train to Coimbra', kind: 'booking', startMin: 540, status: 'planned' }),
        ],
      }),
    );
    expect(texts(container, 'evening-recap__readiness-line')).toEqual([
      'Ready for tomorrow: 2 of 3 saved',
    ]);
    expect(texts(container, 'evening-recap__readiness-missing-item')).toEqual([
      'Not saved: Train to Coimbra',
    ]);
    expect(texts(container, 'evening-recap__readiness-due-item')).toEqual([
      'Due tomorrow: Book the sample museum entry',
    ]);
    expect(texts(container, 'evening-recap__readiness-first')).toEqual([
      'First tomorrow: Train to Coimbra at 9:00 AM',
    ]);
    expect(texts(container, 'evening-recap__readiness-prep')).toEqual([
      'Charge the phone and pack a power bank tonight.',
    ]);
  });

  it('when everything is saved and nothing is due, still shows the first commitment and the prep line', () => {
    const container = new FakeElement('div');
    mount(
      container as unknown as HTMLElement,
      options({
        tomorrowItems: [
          makeItem({ id: 't1', dayId: 'day_2', title: 'River walk', startMin: 600, status: 'planned' }),
        ],
      }),
    );
    expect(texts(container, 'evening-recap__readiness-line')).toEqual([
      'Ready for tomorrow: 3 of 3 saved',
    ]);
    expect(byClass(container, 'evening-recap__readiness-missing')).toEqual([]);
    expect(byClass(container, 'evening-recap__readiness-due')).toEqual([]);
    expect(texts(container, 'evening-recap__readiness-first')).toEqual([
      'First tomorrow: River walk at 10:00 AM',
    ]);
    expect(texts(container, 'evening-recap__readiness-prep')).toEqual([
      'Charge the phone and pack a power bank tonight.',
    ]);
  });

  it('on the last day, the section is the trip ends line alone', () => {
    const container = new FakeElement('div');
    const opts = options({ now: '2027-03-13T20:00:00Z' });
    // Render for day_2, the trip's last day in this fixture.
    opts.readiness = buildReadinessNext({
      trip,
      days,
      items: [],
      checks: [],
      bundle: bundle(),
      now: '2027-03-13T20:00:00Z',
      currentDayId: 'day_2',
    });
    mount(container as unknown as HTMLElement, opts);
    expect(texts(container, 'evening-recap__readiness-line')).toEqual([
      'This is the last day of the trip.',
    ]);
    expect(byClass(container, 'evening-recap__readiness-missing')).toEqual([]);
    expect(byClass(container, 'evening-recap__readiness-due')).toEqual([]);
  });

  it('without readiness data, the card has no readiness section', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      recap: buildDayRecap({ day, items: [makeItem()], events: [], checks: [] }),
      line: '1 thing done.',
    });
    expect(byClass(container, 'evening-recap__readiness')).toEqual([]);
  });
});
