// tests/navigation-homes.test.ts
// Gate: one home per feature (navigation redundancy, fix round
// Defect 16). A second entry point stays only where it serves that
// page's own job. The assertions are the six named in the panel
// build's hand back (d), run against the real rendered HTML through
// the render generation harness (a recording root: querySelector
// finds nothing, every mount is skipped, and the observable effect
// is the innerHTML), the same pattern as
// tests/itinerary-simple-view.test.ts and tests/today-peek.test.ts.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { addDays, todayIso } from '../src/core/time';
import type { Day, Expense, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

class RecordingRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

// A minimal document for the two render paths that touch one even
// under a recording root: the render tail's scroll to day lookup
// (returns null, so nothing scrolls) and the Money view's budget
// forecast card, which is built with createElement and then never
// appended because the recording root finds no host. The same fake
// document pattern as tests/balance-due.test.ts.
class FakeElement {
  className = '';
  textContent = '';
  value = '';
  type = '';
  inputMode = '';
  placeholder = '';
  children: unknown[] = [];
  appendChild(child: unknown): unknown {
    this.children.push(child);
    return child;
  }
  append(...nodes: unknown[]): void {
    this.children.push(...nodes);
  }
  addEventListener(): void {}
  setAttribute(): void {}
}

function installFakeDocument(): void {
  (globalThis as { document?: unknown }).document = {
    createElement: () => new FakeElement(),
    createElementNS: () => new FakeElement(),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    activeElement: null,
    addEventListener: () => undefined,
  };
}

const TODAY = todayIso();
const TOMORROW = addDays(TODAY, 1);

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Navigation Homes Trip',
  startDate: TODAY,
  endDate: TOMORROW,
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY_1: Day = { id: 'day_1', tripId: TRIP.id, date: TODAY, title: 'Arrival', note: '' };
const DAY_2: Day = { id: 'day_2', tripId: TRIP.id, date: TOMORROW, title: 'Old town', note: '' };

function makeItem(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: TRIP.id,
    dayId: DAY_1.id,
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
    createdAtISO: '2026-11-01T00:00:00Z',
    ...over,
  };
}

const EXPENSE: Expense = {
  id: 'exp_1',
  tripId: TRIP.id,
  dayId: null,
  date: TODAY,
  title: 'Dinner',
  category: 'food',
  amountCents: 4200,
  currency: 'EUR',
  paidById: 'owner',
  shareMode: 'equal',
  shares: [{ memberId: 'owner' }, { memberId: 'ana' }],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

let repo: Repo;
let root: RecordingRoot;
let app: App;

async function renderAt(hash: string): Promise<string> {
  (globalThis as { location?: { hash: string } }).location = { hash };
  await app.render();
  // The first paint can be superseded: a mount that re renders during
  // the first pass leaves the loading skeleton behind (renderToday
  // detects the newer render generation and does not write). The
  // second render is the settled paint the traveler ends up seeing,
  // so assertions run against it.
  await app.render();
  return root.innerHTML;
}

function block(html: string, startMarker: string, endMarker: string): string {
  const start = html.indexOf(startMarker);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = html.indexOf(endMarker, start);
  expect(end).toBeGreaterThan(start);
  return html.slice(start, end);
}

beforeEach(async () => {
  installFakeDocument();
  (globalThis as { location?: unknown }).location = { hash: '#/trip/trip_1/today' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const backing = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: (k: string) => {
      backing.delete(k);
    },
  };
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  await repo.saveTrip(TRIP);
  await repo.saveDay(DAY_1);
  await repo.saveDay(DAY_2);
  await repo.saveItem(makeItem({ id: 'item_1', title: 'Morning anchor', startMin: 540, endMin: 600 }));
  await repo.saveExpense(EXPENSE);
  root = new RecordingRoot();
  app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    { list: async () => [] } as unknown as VaultService,
  );
});

afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('Navigation homes: no double dipping', () => {
  it('the Today quickbar carries no Documents, Essentials, or Money entry', async () => {
    const html = await renderAt('#/trip/trip_1/today');
    const quickbar = block(html, '<nav class="today-quickbar"', '</nav>');
    expect(quickbar).toContain('Simple view');
    expect(quickbar).not.toContain('/vault');
    expect(quickbar).not.toContain('/essentials');
    expect(quickbar).not.toContain('/money');
    expect(quickbar).not.toContain('Documents');
    expect(quickbar).not.toContain('Essentials');
  }, 30000);

  it('Plan tools carry no calendar export button', async () => {
    const html = await renderAt('#/trip/trip_1');
    const tools = block(html, '<div class="plan-tools plan-tools--collapsed">', '</main>');
    expect(tools).not.toContain('data-action="export-calendar"');
  });

  it('Plan tools carry no expenses CSV export button', async () => {
    const html = await renderAt('#/trip/trip_1');
    const tools = block(html, '<div class="plan-tools plan-tools--collapsed">', '</main>');
    expect(tools).not.toContain('data-action="export-expenses"');
  });

  it('the Kit home links to Documents, Essentials, and Money', async () => {
    const html = await renderAt('#/trip/trip_1/kit');
    expect(html).toContain('#/trip/trip_1/vault');
    expect(html).toContain('#/trip/trip_1/essentials');
    expect(html).toContain('#/trip/trip_1/money');
  });

  it('the Trip hub Calendar section carries the calendar export', async () => {
    const html = await renderAt('#/trip/trip_1/trip');
    const calendar = block(html, 'data-sec="calendar"', '</section>');
    expect(calendar).toContain('data-action="export-calendar"');
  });

  // The Money render is the slowest in this file (it builds the
  // whole budget view); like the repo's other slow by construction
  // tests it carries a longer timeout so full suite load on a small
  // machine does not turn it into a timing failure.
  it('the Money view carries the expenses export', async () => {
    const html = await renderAt('#/trip/trip_1/money');
    expect(html).toContain('data-action="export-expenses"');
  }, 30000);
});
