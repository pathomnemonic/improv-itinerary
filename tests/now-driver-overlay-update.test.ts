import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import { buildNowView } from '../src/core/now-mode';
import { mount as mountNowScreen } from '../src/ui/now-screen';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// fix/now-driver-overlay-update: the driver overlay must close when
// update() delivers a view whose driver card identity has changed or
// is absent, instead of re-rendering the overlay over new facts or
// as an empty full-screen card.

const trip: Trip = {
  id: 'trip_1',
  title: 'Fictional Iberia trip',
  startDate: '2027-04-10',
  endDate: '2027-04-10',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2027-01-01T00:00:00Z',
};
const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-04-10', title: 'Lisbon', note: '' };

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + over.id,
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
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...over,
  };
}

const trainToPorto = item({
  id: 'item_train',
  kind: 'booking',
  title: 'Train to Porto',
  startMin: 660,
  endMin: 780,
  booking: {
    subtype: 'transport',
    provider: 'Fictional Rail',
    reference: 'FR-TEST-123',
    address: 'Praça Fictícia 1, Lisboa',
    cutoffs: [],
  },
});

const trainToFaro = item({
  id: 'item_train_faro',
  kind: 'booking',
  title: 'Train to Faro',
  startMin: 660,
  endMin: 780,
  booking: {
    subtype: 'transport',
    provider: 'Fictional Rail',
    reference: 'FR-TEST-456',
    address: 'Estação Fictícia, Faro',
    cutoffs: [],
  },
});

const walkAnchor = item({
  id: 'item_walk',
  kind: 'anchor',
  title: 'Walk to the miradouro',
  startMin: 660,
  endMin: 720,
});

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: () => null,
    length: 0,
  } as Storage;
}

function buttonByText(root: FakeElement, text: string): FakeElement {
  const found = findAll(root, 'BUTTON').find((b) => b.textContent === text);
  if (!found) throw new Error('no button with text ' + text);
  return found;
}

function hasDriverOverlay(root: FakeElement): boolean {
  return findAll(root, 'DIV').some((d) => d.className === 'now-screen__driver');
}

function viewWith(anchor: Item, hour: number) {
  return buildNowView({
    trip,
    days: [day],
    items: [anchor],
    now: new Date(2027, 3, 10, hour, 0),
    leaveByMin: 600,
  });
}

beforeEach(() => {
  (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
  installFakeDocument();
});

describe('fix/now-driver-overlay-update', () => {
  it('update() with the same view keeps the driver overlay open', () => {
    const container = new FakeElement('div');
    const view1 = viewWith(trainToPorto, 9);
    const handle = mountNowScreen(container as unknown as HTMLElement, { view: view1 });

    // Open the driver overlay.
    buttonByText(container, 'Show to driver').dispatch('click', {});
    expect(hasDriverOverlay(container)).toBe(true);
    expect(container.textContent).toContain('Praça Fictícia 1, Lisboa');

    // update() with the same view: the overlay stays open.
    handle.update({ view: view1 });
    expect(hasDriverOverlay(container)).toBe(true);
    expect(container.textContent).toContain('Praça Fictícia 1, Lisboa');

    handle.destroy();
  });

  it('update() closes the driver overlay when the anchor changes to a different booking', () => {
    const container = new FakeElement('div');
    const view1 = viewWith(trainToPorto, 9);
    const handle = mountNowScreen(container as unknown as HTMLElement, { view: view1 });

    // Open the driver overlay on the Porto train.
    buttonByText(container, 'Show to driver').dispatch('click', {});
    expect(hasDriverOverlay(container)).toBe(true);
    expect(container.textContent).toContain('Train to Porto');

    // update() delivers a view whose anchor is a different booking.
    const view2 = viewWith(trainToFaro, 9);
    handle.update({ view: view2 });

    // The overlay must be closed: the traveler sees the normal
    // screen for the new anchor, not the old driver card or a
    // driver card built from the new anchor's data.
    expect(hasDriverOverlay(container)).toBe(false);
    expect(container.textContent).toContain('Train to Faro');
    expect(container.textContent).not.toContain('Praça Fictícia 1, Lisboa');

    handle.destroy();
  });

  it('update() closes the driver overlay when the new view has no driver card', () => {
    const container = new FakeElement('div');
    const view1 = viewWith(trainToPorto, 9);
    const handle = mountNowScreen(container as unknown as HTMLElement, { view: view1 });

    // Open the driver overlay.
    buttonByText(container, 'Show to driver').dispatch('click', {});
    expect(hasDriverOverlay(container)).toBe(true);

    // update() delivers a view whose anchor has no driver card
    // (a plain anchor, not a booking).
    const view2 = viewWith(walkAnchor, 9);
    handle.update({ view: view2 });

    // The overlay must be closed: no empty full-screen card.
    expect(hasDriverOverlay(container)).toBe(false);
    expect(container.textContent).toContain('Walk to the miradouro');

    handle.destroy();
  });

  it('update() closes the driver overlay when the new view has no anchor at all (rest)', () => {
    const container = new FakeElement('div');
    const view1 = viewWith(trainToPorto, 9);
    const handle = mountNowScreen(container as unknown as HTMLElement, { view: view1 });

    // Open the driver overlay.
    buttonByText(container, 'Show to driver').dispatch('click', {});
    expect(hasDriverOverlay(container)).toBe(true);

    // update() delivers a rest view (no anchor, after the day is done).
    const restView = buildNowView({
      trip,
      days: [day],
      items: [trainToPorto],
      now: new Date(2027, 3, 10, 15, 0),
    });
    handle.update({ view: restView });

    // The overlay must be closed.
    expect(hasDriverOverlay(container)).toBe(false);
    expect(container.textContent).toContain('Nothing left today');

    handle.destroy();
  });

  it('after update() closes the overlay, the driver card can be reopened on the new view', () => {
    const container = new FakeElement('div');
    const view1 = viewWith(trainToPorto, 9);
    const handle = mountNowScreen(container as unknown as HTMLElement, { view: view1 });

    // Open and then close via update with a different anchor.
    buttonByText(container, 'Show to driver').dispatch('click', {});
    expect(hasDriverOverlay(container)).toBe(true);

    const view2 = viewWith(trainToFaro, 9);
    handle.update({ view: view2 });
    expect(hasDriverOverlay(container)).toBe(false);

    // The new view's driver card is available: open it.
    buttonByText(container, 'Show to driver').dispatch('click', {});
    expect(hasDriverOverlay(container)).toBe(true);
    expect(container.textContent).toContain('Train to Faro');
    expect(container.textContent).toContain('Estação Fictícia, Faro');
    // It must not show the old anchor's data.
    expect(container.textContent).not.toContain('Praça Fictícia 1, Lisboa');

    handle.destroy();
  });

  it('update() with a rebuilt but identity-same view keeps the overlay open', () => {
    // A timer tick rebuilds the view from the same input: the
    // anchor and driver card are the same item, so the overlay
    // must stay open even though the view object is a new instance.
    const container = new FakeElement('div');
    const view1 = viewWith(trainToPorto, 9);
    const handle = mountNowScreen(container as unknown as HTMLElement, { view: view1 });

    buttonByText(container, 'Show to driver').dispatch('click', {});
    expect(hasDriverOverlay(container)).toBe(true);

    // Rebuild the view from the same data (simulating a countdown tick).
    const view1b = viewWith(trainToPorto, 9);
    handle.update({ view: view1b });
    expect(hasDriverOverlay(container)).toBe(true);
    expect(container.textContent).toContain('Train to Porto');

    handle.destroy();
  });
});
