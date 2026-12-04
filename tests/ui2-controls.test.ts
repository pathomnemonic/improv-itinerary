import { beforeEach, describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { App, noDaysHtml, notFoundHtml } from '../src/ui/app';
import { canStayLonger, flightCutoffLabel, mount } from '../src/ui/expansion';
import { passFields } from '../src/ui/ticket';
import { buildImperative } from '../src/core/now-mode';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import { FakeElement, findAll } from './fake-dom';

// UI phase 2, controls batch: stay longer gating by kind, the bench
// (reserve) item's placement action and not scheduled note, the not
// found recovery actions, and the stay pass / flight cutoff formats.

function installFakeDom(): void {
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    activeElement: null,
  };
  (globalThis as { document?: unknown }).document = doc;
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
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
    startMin: 600,
    endMin: 660,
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

describe('canStayLonger gating by kind', () => {
  it('offers stay longer for visits, activities, restaurants, and stays', () => {
    expect(canStayLonger(makeItem({ title: 'Old Town Museum' }))).toBe(true);
    expect(canStayLonger(makeItem({ title: 'Sunset viewpoint walk' }))).toBe(true);
    expect(canStayLonger(makeItem({ title: 'Dinner at Sample Bistro' }))).toBe(true);
    expect(
      canStayLonger(
        makeItem({
          kind: 'booking',
          title: 'Sample Guesthouse',
          booking: makeBooking({ subtype: 'hotel' }),
        }),
      ),
    ).toBe(true);
  });

  it('never offers stay longer on transport legs or flights', () => {
    expect(
      canStayLonger(
        makeItem({
          kind: 'booking',
          title: 'ZZ214 to Lisbon',
          booking: makeBooking({ subtype: 'flight' }),
        }),
      ),
    ).toBe(false);
    expect(
      canStayLonger(
        makeItem({
          kind: 'booking',
          title: 'Airport shuttle',
          booking: makeBooking({ subtype: 'transport' }),
        }),
      ),
    ).toBe(false);
    // A transport leg stored as a timed anchor is still a leg.
    expect(canStayLonger(makeItem({ title: 'Train to Porto' }))).toBe(false);
    expect(canStayLonger(makeItem({ title: 'Bus to the airport' }))).toBe(false);
    expect(canStayLonger(makeItem({ title: 'Ferry to the island' }))).toBe(false);
  });

  it('never offers stay longer for bench ideas, appointments, or untimed and finished items', () => {
    expect(
      canStayLonger(makeItem({ kind: 'bench', title: 'Maybe the aquarium', startMin: null })),
    ).toBe(false);
    expect(
      canStayLonger(
        makeItem({ title: 'Interview with Sample Clinic', notes: 'Platform: Video call' }),
      ),
    ).toBe(false);
    expect(canStayLonger(makeItem({ title: 'Old Town Museum', startMin: null }))).toBe(false);
    expect(canStayLonger(makeItem({ title: 'Old Town Museum', status: 'done' }))).toBe(false);
  });
});

describe('not found recovery', () => {
  it('trip not found explains and links back to the trip list', () => {
    const html = notFoundHtml('trip');
    expect(html).toContain('Trip not found.');
    expect(html).toContain('not on this device anymore');
    expect(html).toContain('<a class="button" href="#/">Back to trips</a>');
  });

  it('today with no days says what goes here and links back to the trip', () => {
    const html = noDaysHtml('trip_9');
    expect(html).toContain('No days in this trip yet.');
    expect(html).toContain('Days appear here once you add them in Plan');
    expect(html).toContain('<a class="button" href="#/trip/trip_9">Back to the trip</a>');
    expect(html).toContain('<a class="button" href="#/">Back to trips</a>');
  });

  it('ticket not found explains and links back to its trip', () => {
    const html = notFoundHtml('ticket', 'trip_9');
    expect(html).toContain('Ticket not found.');
    expect(html).toContain('not on the trip anymore');
    expect(html).toContain('<a class="button" href="#/trip/trip_9">Back to the trip</a>');
  });
});

describe('stay pass dates', () => {
  it('formats check in and check out like the flight pass, never raw ISO', () => {
    const fields = passFields(
      makeItem({
        kind: 'booking',
        title: 'Sample Guesthouse',
        booking: makeBooking({
          subtype: 'hotel',
          checkInDate: '2027-05-14',
          checkOutDate: '2027-05-17',
          nights: 3,
        }),
      }),
    );
    const byLabel = new Map(fields.map((f) => [f.label, f.value]));
    expect(byLabel.get('Check in')).toBe('Fri, May 14');
    expect(byLabel.get('Check out')).toBe('Mon, May 17');
    expect(JSON.stringify(fields)).not.toContain('2027-05-14');
  });
});

describe('flight cutoff labels', () => {
  const booking = makeBooking({
    subtype: 'flight',
    fromCode: 'LHR',
    fromCity: 'London',
    toCode: 'LIS',
    toCity: 'Lisbon',
  });

  it('renders a timed cutoff in the origin local zone with its zone label', () => {
    // 05:40 UTC is 06:40 in London (BST) on Jun 11, 2027.
    expect(
      flightCutoffLabel({ label: 'Check in closes', atISO: '2027-06-11T05:40:00Z' }, booking),
    ).toBe('Fri, Jun 11 · 6:40 AM Europe/London');
  });

  it('returns null for a date only cutoff or an unresolvable zone', () => {
    expect(flightCutoffLabel({ label: 'Check in', atISO: '2027-06-11' }, booking)).toBeNull();
    expect(
      flightCutoffLabel(
        { label: 'Check in closes', atISO: '2027-06-11T05:40:00Z' },
        makeBooking({ subtype: 'flight', fromCode: 'ZZZ', fromCity: 'Unlisted Town' }),
      ),
    ).toBeNull();
  });

  it('the flight expansion shows the cutoff in local time, not raw UTC', () => {
    installFakeDom();
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      item: makeItem({
        kind: 'booking',
        title: 'ZZ214 to Lisbon',
        booking: makeBooking({
          subtype: 'flight',
          carrierName: 'Sample Air',
          flightNumber: 'ZZ214',
          fromCode: 'LHR',
          fromCity: 'London',
          toCode: 'LIS',
          toCity: 'Lisbon',
          departureUtc: '2027-06-11T06:40:00Z',
          arrivalUtc: '2027-06-11T09:35:00Z',
          cutoffs: [{ label: 'Check in closes', atISO: '2027-06-11T05:40:00Z' }],
        }),
      }),
    });
    const labels = findAll(container, 'dt').map((el) => el.textContent);
    const values = findAll(container, 'dd').map((el) => el.textContent);
    const idx = labels.indexOf('Check in closes');
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(values[idx]).toBe('Fri, Jun 11 · 6:40 AM Europe/London');
    expect(values[idx]).not.toContain('UTC');
  });
});

describe('needs check imperative punctuation', () => {
  it('never prints a double period when the detail already ends one', () => {
    const gated = buildImperative({
      mode: 'prepare',
      next: makeItem({ kind: 'booking', booking: makeBooking({ subtype: 'hotel' }) }),
      needsCheck: [
        {
          kind: 'date',
          field: 'Date',
          detail: 'No date is recorded for this booking.',
          highConsequence: true,
        },
      ],
    });
    expect(gated.text).toBe('Check this first: No date is recorded for this booking.');
    expect(gated.text).not.toContain('..');
  });
});

describe('bench (reserve) items on the Plan card', () => {
  let repo: Repo;

  beforeEach(async () => {
    const store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
  });

  type Renderers = { dayCard(trip: Trip, day: Day): Promise<string> };
  function makeRenderers(): Renderers {
    return new App(
      {} as HTMLElement,
      repo,
      {} as unknown as ParseService,
      {} as unknown as LocateService,
      {} as unknown as NotifyService,
      {} as unknown as VaultService,
    ) as unknown as Renderers;
  }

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

  it('leads with placement, states it is not scheduled, and offers no Done', async () => {
    await repo.saveItem(
      makeItem({
        id: 'bench_1',
        kind: 'bench',
        title: 'Aquarium visit',
        startMin: null,
        endMin: null,
        durationMin: 90,
      }),
    );
    const html = await makeRenderers().dayCard(trip, day);
    expect(html).toContain('Not scheduled yet.');
    const promoteAt = html.indexOf('data-action="item-promote"');
    expect(promoteAt).toBeGreaterThanOrEqual(0);
    // The bench row carries no Done action anywhere on the card.
    const benchRow = html.slice(html.indexOf('Aquarium visit'), html.indexOf('</li>', html.indexOf('Aquarium visit')));
    expect(benchRow).not.toContain('item-done');
    expect(benchRow).toContain('Add to the plan');
    // Its one secondary action (Remove) lives behind the row's More
    // overflow, closed by default (iteration 9): the closed row
    // carries the More control and no Drop button at all.
    expect(benchRow).toContain('data-action="item-more"');
    expect(benchRow).toContain('aria-expanded="false"');
    expect(benchRow).not.toContain('item-drop');
    expect(benchRow).not.toContain('plan-row__overflow');
  });

  it('a scheduled anchor keeps Done as its first action', async () => {
    await repo.saveItem(makeItem({ id: 'anchor_1', title: 'Old Town Museum' }));
    const html = await makeRenderers().dayCard(trip, day);
    const row = html.slice(html.indexOf('Old Town Museum'), html.indexOf('</li>', html.indexOf('Old Town Museum')));
    expect(row).toContain('data-action="item-done"');
    expect(row).not.toContain('Not scheduled yet.');
  });
});

describe('Plan card overflow and the Fixed badge (iteration 9)', () => {
  let repo: Repo;

  beforeEach(async () => {
    const store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
  });

  type Internals = {
    dayCard(trip: Trip, day: Day): Promise<string>;
    planOverflowId: string | null;
    dropArmId: string | null;
  };
  function makeInternals(): Internals {
    return new App(
      {} as HTMLElement,
      repo,
      {} as unknown as ParseService,
      {} as unknown as LocateService,
      {} as unknown as NotifyService,
      {} as unknown as VaultService,
    ) as unknown as Internals;
  }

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
  const rowOf = (html: string, title: string): string =>
    html.slice(html.indexOf(title), html.indexOf('</li>', html.indexOf(title)));

  it('a Fixed row wears the badge and keeps its secondary actions behind More, closed by default', async () => {
    await repo.saveItem(makeItem({ id: 'anchor_1', title: 'Old Town Museum' }));
    const html = await makeInternals().dayCard(trip, day);
    const row = rowOf(html, 'Old Town Museum');
    // The one Fixed treatment: the shared badge beside the title.
    expect(row).toContain('class="fixed-badge"');
    expect(row).toContain('Fixed');
    // Done stays visible; Move to Ideas and Remove sit behind the
    // overflow, which a closed row does not render at all.
    expect(row).toContain('data-action="item-done"');
    expect(row).toContain('data-action="item-more"');
    expect(row).toContain('aria-expanded="false"');
    expect(row).not.toContain('data-action="item-demote"');
    expect(row).not.toContain('data-action="item-drop"');
    expect(row).not.toContain('plan-row__overflow');
  });

  it('an open overflow holds Move to Ideas and Remove, in that order', async () => {
    await repo.saveItem(makeItem({ id: 'anchor_1', title: 'Old Town Museum' }));
    const app = makeInternals();
    app.planOverflowId = 'anchor_1';
    const html = await app.dayCard(trip, day);
    const row = rowOf(html, 'Old Town Museum');
    expect(row).toContain('aria-expanded="true"');
    const overflow = row.slice(row.indexOf('plan-row__overflow'));
    expect(overflow).toContain('data-action="item-demote"');
    expect(overflow).toContain('data-action="item-drop"');
    expect(overflow.indexOf('data-action="item-demote"')).toBeLessThan(
      overflow.indexOf('data-action="item-drop"'),
    );
    expect(overflow).toContain('Move to Ideas');
    expect(overflow).toContain('Remove from itinerary');
  });

  it('an armed Drop holds its overflow open with the Confirm removal button', async () => {
    await repo.saveItem(makeItem({ id: 'anchor_1', title: 'Old Town Museum' }));
    const app = makeInternals();
    app.dropArmId = 'anchor_1';
    const html = await app.dayCard(trip, day);
    const row = rowOf(html, 'Old Town Museum');
    expect(row).toContain('plan-row__overflow');
    expect(row).toContain('data-action="item-drop-confirm"');
    expect(row).toContain('Confirm removal');
    expect(row).toContain('btn-drop--armed');
  });

  it('a booking row wears the badge, offers no Move to Ideas, and its overflow carries the never cancels note', async () => {
    await repo.saveItem(
      makeItem({
        id: 'flight_1',
        kind: 'booking',
        title: 'ZZ214 to Lisbon',
        booking: makeBooking({ subtype: 'flight', provider: 'ZZ Air' }),
      }),
    );
    const app = makeInternals();
    app.planOverflowId = 'flight_1';
    const html = await app.dayCard(trip, day);
    const row = rowOf(html, 'ZZ214 to Lisbon');
    expect(row).toContain('class="fixed-badge"');
    expect(row).not.toContain('data-action="item-demote"');
    expect(row).toContain('data-action="item-drop"');
    expect(row).toContain(
      'Removing this takes it out of your itinerary. It never cancels the booking.',
    );
  });

  it('a bench row wears no Fixed badge', async () => {
    await repo.saveItem(
      makeItem({
        id: 'bench_1',
        kind: 'bench',
        title: 'Aquarium visit',
        startMin: null,
        endMin: null,
        durationMin: 90,
      }),
    );
    const html = await makeInternals().dayCard(trip, day);
    const row = rowOf(html, 'Aquarium visit');
    expect(row).not.toContain('fixed-badge');
  });
});

describe('bench expansion card', () => {
  it('states not scheduled yet and offers Drop without Done', () => {
    installFakeDom();
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      item: makeItem({
        kind: 'bench',
        title: 'Aquarium visit',
        startMin: null,
        endMin: null,
        durationMin: 90,
      }),
      onDone: () => {},
      onDrop: () => {},
    });
    expect(container.textContent).toContain('Not scheduled yet');
    const actions = findAll(container, 'button').map((b) => b.dataset.action);
    expect(actions).not.toContain('done');
    expect(actions).toContain('drop');
  });
});
