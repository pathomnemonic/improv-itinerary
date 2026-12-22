// Pins for audit spot fixes batch 13 (slice 68: S68-1 to S68-5).
// Each pin fails on the pre fix tree (negative controls run at
// settlement, one file at a time) and passes with its fix in place.
//
// S68-1 is behavioral on the pure emailForwardingSectionHtml().
// S68-5 is behavioral against the shared fake DOM, in the pattern
// of tests/evening-recap-view.test.ts. S68-3's removal half is
// behavioral against a fake localStorage; its app.ts call site is a
// source pin in the pattern of tests/autofill-sweep.test.ts,
// because the trip deletion commit lives inside the App class; the
// behaviour the call site reaches (the stored map losing exactly
// the deleted trip's entry) is the behavioral half here. S68-2 and
// S68-4 are source pins: the count query and the wiring handlers
// run only against a live Supabase client, which no test in this
// repo constructs; the query shape the fix mirrors is pinned by
// tests/email-inbox.test.ts on the hub side, and the handlers'
// outcomes are pinned by tests/email-forwarding-settings.test.ts.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildDayRecap } from '../src/core/recap';
import type { Day, DayRecapRecord, Item } from '../src/core/types';
import { DISCOVER_SELECTION_KEY, removeDiscoverSelection } from '../src/ui/discover';
import {
  emailForwardingSectionHtml,
  type EmailForwardingState,
} from '../src/ui/email-forwarding-settings';
import { mount, type EveningRecapOptions } from '../src/ui/evening-recap';
import type { ProState } from '../src/services/pro';
import { FakeElement, installFakeDocument } from './fake-dom';

const SRC = (p: string): string => readFileSync(join(__dirname, '..', p), 'utf8');

const PRO_INACTIVE: ProState = { active: false, signedIn: true, until: null, plan: null, source: null };
const CONFIGURED_DOMAIN = 'trips.example.org';
const STATUS_ELEMENT = '<p id="email-settings-status" class="muted" role="status"></p>';

// ----------------------------------------------------------------
// S68-1: both pre enabled layouts render the status element, so a
// failed enable or turn back on has somewhere to land.

describe('S68-1: the status element exists in both pre enabled layouts', () => {
  it('the no token layout renders the status element beside the Enable button', () => {
    const state: EmailForwardingState = { signedIn: true, token: null, enabled: false, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('data-action="email-enable"');
    expect(html).toContain(STATUS_ELEMENT);
  });

  it('the disabled layout renders the status element beside the Turn it back on button', () => {
    const state: EmailForwardingState = { signedIn: true, token: '2'.repeat(32), enabled: false, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('Turn it back on');
    expect(html).toContain(STATUS_ELEMENT);
  });
});

// ----------------------------------------------------------------
// S68-2: the Settings waiting count carries the hub list's expiry
// filter, so Settings and the import hub count the same rows.

describe('S68-2: the waiting count query excludes expired rows', () => {
  it('the count query in getEmailForwardingState applies .gt on expires_at', () => {
    const src = SRC('src/ui/email-forwarding-settings.ts');
    const countAt = src.indexOf(".from('improv_email_inbox')");
    expect(countAt).toBeGreaterThan(-1);
    const query = src.slice(countAt, countAt + 400);
    expect(query).toContain(".gt('expires_at', new Date().toISOString())");
  });
});

// ----------------------------------------------------------------
// S68-3: removeDiscoverSelection deletes exactly the trip's entry,
// and the trip deletion commit calls it beside saveTripBudget.

describe('S68-3: removeDiscoverSelection', () => {
  function withStore(run: (mem: Map<string, string>) => void): void {
    const g = globalThis as { localStorage?: unknown };
    const real = g.localStorage;
    const mem = new Map<string, string>();
    g.localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    try {
      run(mem);
    } finally {
      g.localStorage = real;
    }
  }

  it('removes the named trip entry and leaves the other trip standing', () => {
    withStore((mem) => {
      mem.set(
        DISCOVER_SELECTION_KEY,
        JSON.stringify({
          'trip-1': { city: 'Lisbon', kind: null, dayId: 'day_1' },
          'trip-2': { city: 'Porto', kind: null, dayId: 'day_9' },
        }),
      );
      removeDiscoverSelection('trip-1');
      const all = JSON.parse(mem.get(DISCOVER_SELECTION_KEY) ?? '{}') as Record<string, unknown>;
      expect(all['trip-1']).toBeUndefined();
      expect(all['trip-2']).toEqual({ city: 'Porto', kind: null, dayId: 'day_9' });
    });
  });

  it('leaves the stored map untouched when the trip has no entry', () => {
    withStore((mem) => {
      const before = JSON.stringify({ 'trip-2': { city: 'Porto', kind: null, dayId: 'day_9' } });
      mem.set(DISCOVER_SELECTION_KEY, before);
      removeDiscoverSelection('trip-1');
      expect(mem.get(DISCOVER_SELECTION_KEY)).toBe(before);
    });
  });

  it('app.ts calls it in the deletion commit, after saveTripBudget(tripId, null)', () => {
    const src = SRC('src/ui/app.ts');
    expect(src).toContain("import { mount as mountDiscover, removeDiscoverSelection } from './discover';");
    const budgetAt = src.indexOf('saveTripBudget(tripId, null);');
    expect(budgetAt).toBeGreaterThan(-1);
    const after = src.slice(budgetAt, budgetAt + 600);
    expect(after).toContain('removeDiscoverSelection(tripId);');
  });
});

// ----------------------------------------------------------------
// S68-4: one in flight guard across the four email RPC handlers.

describe('S68-4: the in flight guard', () => {
  it('all four RPC handlers check, set, and clear the one flag', () => {
    const src = SRC('src/ui/email-forwarding-settings.ts');
    expect(src).toContain('let inFlight = false;');
    expect(src.match(/if \(inFlight\) return;/g)).toHaveLength(4);
    expect(src.match(/inFlight = true;/g)).toHaveLength(4);
    // The declaration plus one finally per handler.
    expect(src.match(/inFlight = false;/g)).toHaveLength(5);
    expect(src.match(/} finally {/g)).toHaveLength(4);
  });
});

// ----------------------------------------------------------------
// S68-5: a picked photo that is missing, or carries no url, renders
// a plain no longer available note in place of the bare figure.

beforeAll(() => {
  installFakeDocument();
});

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };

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
    createdAtISO: '2027-05-01T00:00:00Z',
    ...overrides,
  };
}

function record(o: Partial<DayRecapRecord> = {}): DayRecapRecord {
  return {
    id: 'recap_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    journalLine: '',
    photoId: null,
    createdBy: 'traveler',
    createdAtISO: '2027-05-10T21:00:00Z',
    updatedAtISO: '2027-05-10T21:00:00Z',
    ...o,
  };
}

function recapOptions(o: Partial<EveningRecapOptions> & { rec?: DayRecapRecord | null }): EveningRecapOptions {
  const recap = buildDayRecap({
    day,
    items: [makeItem()],
    events: [],
    checks: [],
    record: o.rec ?? null,
    photos: [{ id: 'photo_a', dayId: 'day_1' }],
  });
  return { recap, line: '1 thing done.', ...o };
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

describe('S68-5: the picked photo is no longer available', () => {
  it('a picked photo missing from the list renders the note, not the bare figure', () => {
    const container = new FakeElement('div');
    mount(
      container as unknown as HTMLElement,
      recapOptions({ rec: record({ photoId: 'photo_a' }), photos: [] }),
    );
    expect(byClass(container, 'evening-recap__photo')).toEqual([]);
    const notes = byClass(container, 'evening-recap__photo-unavailable');
    expect(notes).toHaveLength(1);
    expect(notes[0].textContent).toBe('That photo is no longer available.');
    expect(container.textContent ?? '').not.toContain("Today's photo is today's photo.");
  });

  it('a picked photo with no url renders the note, not the bare figure', () => {
    const container = new FakeElement('div');
    mount(
      container as unknown as HTMLElement,
      recapOptions({
        rec: record({ photoId: 'photo_a' }),
        photos: [{ id: 'photo_a', name: 'castle.jpg', url: '' }],
      }),
    );
    expect(byClass(container, 'evening-recap__photo')).toEqual([]);
    expect(byClass(container, 'evening-recap__photo-unavailable')).toHaveLength(1);
  });

  it('a picked photo with a url still renders the figure, and no note', () => {
    const container = new FakeElement('div');
    mount(
      container as unknown as HTMLElement,
      recapOptions({
        rec: record({ photoId: 'photo_a' }),
        photos: [{ id: 'photo_a', name: 'castle.jpg', url: 'blob:castle' }],
      }),
    );
    expect(byClass(container, 'evening-recap__photo')).toHaveLength(1);
    expect(byClass(container, 'evening-recap__photo-caption')[0].textContent).toContain('castle.jpg');
    expect(byClass(container, 'evening-recap__photo-unavailable')).toEqual([]);
  });
});
