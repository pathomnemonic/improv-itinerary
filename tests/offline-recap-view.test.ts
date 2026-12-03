import { beforeAll, describe, expect, it } from 'vitest';
import { buildDayRecap } from '../src/core/recap';
import { buildOfflineContract } from '../src/core/offline-contract';
import { mount, type EveningRecapOptions } from '../src/ui/evening-recap';
import { FakeElement, installFakeDocument } from './fake-dom';
import type { Day, Item, Trip } from '../src/core/types';

// Evening recap view: the Download tonight action and the offline
// contract lists. When the manifest verifies, the confirmation line
// is exactly "Tomorrow is ready offline"; when it does not, the
// misses are named. All data fictional.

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
    id: 'i1', tripId: 'trip_1', dayId: 'day_1', kind: 'anchor', title: 'Castle visit',
    notes: '', startMin: 600, endMin: 660, durationMin: null, leaveByBufferMin: null,
    conditions: null, booking: null, branchId: null, branchOptionId: null,
    status: 'done', sortOrder: 0, costAmount: null, costCurrency: null,
    createdBy: 'traveler', visibility: 'shared', createdAtISO: '2027-05-01T00:00:00Z',
    ...overrides,
  };
}

function contractWith(missing: { kind?: string; refId?: string; label: string }[]) {
  return buildOfflineContract({
    trip,
    days,
    items: [],
    bundle: {
      dayId: 'day_2', tripId: 'trip_1', date: '2027-03-13',
      ticketsSaved: missing.length === 0 ? 1 : 0, ticketsTotal: 1,
      photosSaved: 0, photosTotal: 0, missing,
      complete: missing.length === 0,
    },
    phrasePack: null,
    emergency: null,
    now: '2027-03-12T20:00:00Z',
    currentDayId: 'day_1',
  });
}

function options(o: Partial<EveningRecapOptions> = {}): EveningRecapOptions {
  return {
    recap: buildDayRecap({ day, items: [makeItem()], events: [], checks: [] }),
    line: '1 thing done.',
    ...o,
  };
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

describe('evening recap view: download tonight and offline contract', () => {
  it('fires the download tonight callback from its button', () => {
    let calls = 0;
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, options({
      offlineContract: contractWith([]),
      onDownloadTonight: () => { calls += 1; },
    }));
    const button = byClass(container, 'evening-recap__offline-download')[0];
    expect(button).toBeDefined();
    expect(button.textContent).toBe('Download tonight');
    button.dispatch('click', {});
    expect(calls).toBe(1);
  });

  it('shows exactly "Tomorrow is ready offline" when the manifest verifies, with both lists', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, options({
      offlineContract: contractWith([]),
      onDownloadTonight: () => {},
    }));
    expect(texts(container, 'evening-recap__offline-confirmation')).toEqual(['Tomorrow is ready offline']);
    expect(texts(container, 'evening-recap__offline-on-device-item').length).toBeGreaterThan(0);
    expect(texts(container, 'evening-recap__offline-needs-connection-item')).toContain(
      'Maps, directions and travel times: needs a connection',
    );
    expect(container.textContent).toContain('On this device (works with no connection)');
    expect(container.textContent).toContain('Needs a connection');
  });

  it('names what is missing when the manifest does not verify', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, options({
      offlineContract: contractWith([{ kind: 'ticket', refId: 'item_train', label: 'Train to Coimbra' }]),
      onDownloadTonight: () => {},
    }));
    expect(texts(container, 'evening-recap__offline-confirmation')).toEqual([
      'Tomorrow is not ready offline: not saved: Train to Coimbra',
    ]);
    expect(texts(container, 'evening-recap__offline-needs-connection-item')).toContain(
      'Ticket not saved offline: Train to Coimbra',
    );
    expect(container.textContent).not.toContain('Tomorrow is ready offline');
  });

  it('without offline data and no callback, the card has no offline section', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, options({}));
    expect(byClass(container, 'evening-recap__offline')).toEqual([]);
  });
});
