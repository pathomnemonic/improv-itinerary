// tests/trips-navigation.test.ts
// Gates for Defects 36 and 37 (fix round 2026-12-18):
//   Gate 1: a "Trips" control in the persistent tab bar on every main
//           in-trip surface, linking to #/.
//   Gate 2: each trip row's delete control carries visible "Delete" text;
//           no row control whose visible text is only "⋯" remains.
//   Gate 3: deletion behavior unchanged (pinned by tests/delete-trip.test.ts;
//           this file adds the UI-level undo flow pin).
//   Gate 4: the Manage section starts hidden (positive pin), and
//           "Delete this trip" is present in the hub's rendered output.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { addDays, todayIso } from '../src/core/time';
import type { Day, Item, Trip } from '../src/core/types';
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

class FakeElement {
  className = '';
  textContent = '';
  value = '';
  type = '';
  inputMode = '';
  placeholder = '';
  title = '';
  style: Record<string, string> = {};
  isConnected = true;
  children: unknown[] = [];
  get firstElementChild(): unknown {
    return this.children[0] ?? null;
  }
  appendChild(child: unknown): unknown {
    this.children.push(child);
    return child;
  }
  append(...nodes: unknown[]): void {
    this.children.push(...nodes);
  }
  addEventListener(): void {}
  setAttribute(): void {}
  remove(): void {}
}

function installFakeDocument(): void {
  (globalThis as { document?: unknown }).document = {
    body: new FakeElement(),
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

const TRIP_A: Trip = {
  id: 'trip_nav_a',
  title: 'Amsterdam Autumn',
  startDate: TODAY,
  endDate: TOMORROW,
  destinations: ['Amsterdam'],
  createdBy: 'user_1',
  createdAtISO: '2026-12-01T00:00:00Z',
};

const TRIP_B: Trip = {
  id: 'trip_nav_b',
  title: 'Berlin Winter',
  startDate: TODAY,
  endDate: TOMORROW,
  destinations: ['Berlin'],
  createdBy: 'user_1',
  createdAtISO: '2026-12-01T00:00:00Z',
};

const DAY_A: Day = { id: 'day_a1', tripId: TRIP_A.id, date: TODAY, title: 'Day one', note: '' };
const DAY_B: Day = { id: 'day_b1', tripId: TRIP_B.id, date: TODAY, title: 'Day one', note: '' };

function makeItem(over: Partial<Item> & { id: string; tripId: string; dayId: string }): Item {
  return {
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
    createdAtISO: '2026-12-01T00:00:00Z',
    ...over,
  };
}

let repo: Repo;
let root: RecordingRoot;
let app: App;

async function renderAt(hash: string): Promise<string> {
  (globalThis as { location?: { hash: string } }).location = { hash };
  // Paint until the render settles: a mount that re renders during a
  // pass leaves the loading skeleton behind for one paint (the render
  // generation moves on and the superseded pass does not write), so a
  // fixed count of renders can stop on the skeleton. The settled paint
  // is the one that repeats unchanged.
  let prev = '';
  for (let i = 0; i < 6; i++) {
    await app.render();
    if (prev !== '' && root.innerHTML === prev) break;
    prev = root.innerHTML;
  }
  return root.innerHTML;
}

beforeEach(async () => {
  installFakeDocument();
  (globalThis as { location?: unknown }).location = { hash: '#/' };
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
  await repo.saveTrip(TRIP_A);
  await repo.saveTrip(TRIP_B);
  await repo.saveDay(DAY_A);
  await repo.saveDay(DAY_B);
  await repo.saveItem(makeItem({ id: 'ia1', tripId: TRIP_A.id, dayId: DAY_A.id, startMin: 540, endMin: 600 }));
  await repo.saveItem(makeItem({ id: 'ib1', tripId: TRIP_B.id, dayId: DAY_B.id, startMin: 540, endMin: 600 }));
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

// ---------------------------------------------------------------------------
// Gate 1: the Trips tab renders on every main in-trip surface with its
// visible label "Trips" and its href "#/", in the persistent tab bar.
// All five existing tabs still render with their labels and hrefs.
// On the unfixed code no such control exists on Today, Kit, Explore
// or the Trip hub, so this gate fails there.
// ---------------------------------------------------------------------------
describe('Gate 1: Trips control in the tab bar on every main surface', () => {
  const SURFACES: Array<{ name: string; hash: string }> = [
    { name: 'Today', hash: '#/trip/trip_nav_a/today' },
    { name: 'Plan', hash: '#/trip/trip_nav_a' },
    { name: 'Kit', hash: '#/trip/trip_nav_a/kit' },
    { name: 'Explore', hash: '#/trip/trip_nav_a/highlights' },
    { name: 'Trip hub', hash: '#/trip/trip_nav_a/trip' },
  ];

  for (const surface of SURFACES) {
    it(`${surface.name} has a "Trips" link to #/ in the tab bar`, async () => {
      const html = await renderAt(surface.hash);
      // The tab bar is rendered as <nav class="tab-bar" ...>
      const barStart = html.indexOf('<nav class="tab-bar"');
      expect(barStart, 'tab bar present on ' + surface.name).toBeGreaterThanOrEqual(0);
      const barEnd = html.indexOf('</nav>', barStart);
      expect(barEnd).toBeGreaterThan(barStart);
      const bar = html.slice(barStart, barEnd);
      // The Trips link: href="#/" with visible text "Trips"
      expect(bar).toContain('href="#/"');
      expect(bar).toContain('>Trips</a>');
    }, 30000);
  }

  it('all six tabs render with their labels on Today', async () => {
    const html = await renderAt('#/trip/trip_nav_a/today');
    const barStart = html.indexOf('<nav class="tab-bar"');
    const barEnd = html.indexOf('</nav>', barStart);
    const bar = html.slice(barStart, barEnd);
    // The six tab labels
    expect(bar).toContain('Trips</a>');
    expect(bar).toContain('Today</a>');
    expect(bar).toContain('Itinerary</a>');
    expect(bar).toContain('Wallet</a>');
    expect(bar).toContain('Explore</a>');
    expect(bar).toContain('More</a>');
    // The five existing hrefs
    expect(bar).toContain('#/trip/trip_nav_a/today');
    expect(bar).toContain('href="#/trip/trip_nav_a"');
    expect(bar).toContain('#/trip/trip_nav_a/kit');
    expect(bar).toContain('#/trip/trip_nav_a/highlights');
    expect(bar).toContain('#/trip/trip_nav_a/trip');
  }, 30000);
});

// ---------------------------------------------------------------------------
// Gate 2: delete in words on the trips list. Each trip row carries a
// delete control whose visible text includes "Delete"; no row control
// whose visible text is only "⋯" remains.
// On the unfixed code the rows carry only the dots button, so this
// gate fails there.
// ---------------------------------------------------------------------------
describe('Gate 2: delete in words on the trips list', () => {
  it('each trip row has a delete control with visible "Delete" text', async () => {
    const html = await renderAt('#/');
    // Find all trip-row__more buttons
    const morePattern = /class="trip-row__more"[^>]*>([^<]*)<\/button>/g;
    const matches = Array.from(html.matchAll(morePattern));
    expect(matches.length).toBeGreaterThanOrEqual(2);
    for (const m of matches) {
      expect(m[1]).toContain('Delete');
      expect(m[1]).not.toBe('⋯');
    }
  }, 30000);

  it('no trip row control has only "⋯" as visible text', async () => {
    const html = await renderAt('#/');
    // No button inside a trip-row should have ⋯ as its sole content
    expect(html).not.toContain('>⋯</button>');
  }, 30000);
});

// ---------------------------------------------------------------------------
// Gate 3: behavior unchanged. The pending mark, the list without the
// trip, the undo message, and the commit path are all tested in
// tests/delete-trip.test.ts (W6), which stays green. This gate adds
// a source-level pin that the handler still treats trip-delete-ask
// and trip-delete-confirm identically and shows the undo bar.
// ---------------------------------------------------------------------------
describe('Gate 3: deletion behavior unchanged (source pin)', () => {
  it('the action handler still treats trip-delete-ask and trip-delete-confirm as the same path', () => {
    const { readFileSync } = require('node:fs');
    const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
    expect(appSource).toContain(
      "action === 'trip-delete-ask' || action === 'trip-delete-confirm'",
    );
    expect(appSource).toContain("'Deleted ' + trip.title");
    expect(appSource).toContain('this.pendingTripDelete = tripId');
    expect(appSource).toContain('this.repo.deleteTrip(this.vault, tripId)');
  });
});

// ---------------------------------------------------------------------------
// Gate 4: the Manage section starts hidden (positive pin). The
// section contains "Delete this trip" with its words and btn-danger.
// On the unfixed code the section also starts hidden, so this is a
// positive pin: the test verifies the default is preserved, not
// changed. The gate also verifies that "Delete this trip" is present
// in the hub output with its labeled words.
// ---------------------------------------------------------------------------
describe('Gate 4: Manage section hidden default (positive pin)', () => {
  it('the Manage section starts hidden and contains "Delete this trip"', async () => {
    const html = await renderAt('#/trip/trip_nav_a/trip');
    // The manage section has hidden attribute
    expect(html).toContain('data-sec="manage" hidden>');
    // "Delete this trip" is present with btn-danger
    expect(html).toContain('Delete this trip</button>');
    expect(html).toContain('btn-tertiary btn-danger');
    expect(html).toContain('data-action="trip-delete-ask"');
  }, 30000);

  // Positive pin: state the purpose in the test name.
  it('positive pin: the Manage section default is hidden, preserving the deliberate-tap guard over deletion', async () => {
    const { readFileSync } = require('node:fs');
    const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
    expect(appSource).toContain('data-sec="manage" hidden>');
  });

  it('the redundant "All trips" button is removed from the Manage section', async () => {
    const html = await renderAt('#/trip/trip_nav_a/trip');
    // Find the manage section
    const manageStart = html.indexOf('data-sec="manage"');
    expect(manageStart).toBeGreaterThanOrEqual(0);
    const manageEnd = html.indexOf('</div>', html.indexOf('</section>', manageStart));
    const manage = html.slice(manageStart, manageEnd);
    // The "All trips" button that was inside the manage section is gone
    expect(manage).not.toContain('>All trips</a>');
  }, 30000);
});
