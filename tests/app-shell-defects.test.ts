import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { todayIso } from '../src/core/time';
import { undoReflow } from '../src/core/reflow';
import type { Branch, Day, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Regression tests for code pass slice 9's three verified app shell
// defects (files/code-pass-01-slice-09-record-2026-11-30.md, claims
// 1, 2, and 6):
//
// 1. Running late used to drop every visible planned bench item in
//    one tap, with no reflow and no undo. It now routes through
//    reflowDay with the behind schedule assessment's measured delay,
//    so only what no longer fits drops, and the change is recorded
//    in the persistent unified undo history.
// 2. The Today detail host existed only when a next anchor existed,
//    so showDetail silently returned for an untimed carried item.
//    The host is now unconditional (pinned at the source segment:
//    the suite has no DOM pattern for a full Today render).
// 3. createTrip never disabled its submit button and never checked
//    that the end date is on or after the start date. The reversed
//    range refusal is exercised through createTrip itself; the
//    submit disable lives in the form listener and is pinned at the
//    source segment, as other shell wiring is in this suite.

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

type AppActions = {
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
  createTrip(data: FormData): Promise<void>;
};

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Shell defects trip',
  startDate: '2027-01-01',
  endDate: '2027-01-01',
  destinations: [],
  createdBy: 'user_1',
  createdAtISO: '2026-11-30T00:00:00Z',
};

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: TRIP.id,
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
    createdAtISO: '2026-11-30T00:00:00Z',
    ...over,
  };
}

let repo: Repo;
let views: AppActions;

beforeEach(async () => {
  // Only the clock is faked: the running late handler reads the real
  // instant, and the scenario is stated in wall clock minutes.
  vi.useFakeTimers({ toFake: ['Date'] });
  const d = new Date();
  d.setHours(15, 0, 0, 0); // 15:00 local, minute 900 of the day
  vi.setSystemTime(d);
  (globalThis as { location?: unknown }).location = { hash: '#/' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  const app = new App(
    new StubRoot() as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  views = app as unknown as AppActions;
});

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
});

async function seedDay(items: Item[], branches: Branch[] = []): Promise<Day> {
  const day: Day = { id: 'day_1', tripId: TRIP.id, date: todayIso(), title: '', note: '' };
  await repo.saveTrip(TRIP);
  await repo.saveDay(day);
  for (const i of items) await repo.saveItem(i);
  for (const b of branches) await repo.saveBranch(b);
  return day;
}

async function statusOf(id: string): Promise<string | undefined> {
  const items = await repo.listItems('day_1');
  return items.find((i) => i.id === id)?.status;
}

describe('running late reflows the day instead of dropping the whole bench', () => {
  it('drops only the bench idea that no longer fits, keeps the one that fits, and records undo', async () => {
    // At 15:00 the morning anchor was due to end at 13:30 and is not
    // marked done: the traveler is 90 minutes behind. The later
    // anchor and the fixed booking leave two free stretches (120 and
    // 60 minutes) between them, and no stretch after the last
    // blocker. The 600 minute idea fits nowhere; the 30 minute idea
    // fits the first stretch.
    await seedDay(
      [
        item({ id: 'overrun', title: 'Morning museum', startMin: 660, endMin: 810 }),
        item({ id: 'later', title: 'Afternoon anchor', startMin: 930, endMin: 990 }),
        item({
          id: 'booking',
          kind: 'booking',
          title: 'Fixed train',
          startMin: 1050,
          endMin: 1110,
          booking: { subtype: 'transport', provider: '', reference: '', address: '', cutoffs: [] },
        }),
        item({ id: 'too_big', kind: 'bench', title: 'All day excursion idea', durationMin: 600 }),
        item({ id: 'fits', kind: 'bench', title: 'Coffee idea', durationMin: 30 }),
        item({
          id: 'unchosen',
          kind: 'bench',
          title: 'Unchosen option idea',
          durationMin: 600,
          branchId: 'branch_1',
          branchOptionId: 'opt_b',
        }),
      ],
      [
        {
          id: 'branch_1',
          tripId: TRIP.id,
          dayId: 'day_1',
          label: 'Afternoon fork',
          scope: 'day',
          options: [
            { id: 'opt_a', label: 'Chosen' },
            { id: 'opt_b', label: 'Not chosen' },
          ],
          selectedOptionId: 'opt_a',
          createdBy: 'user_1',
        },
      ],
    );

    await views.handleAction({ action: 'running-late', day: 'day_1', trip: TRIP.id }, null);

    expect(await statusOf('too_big')).toBe('dropped');
    // The old blanket drop took this one too; the fit gate keeps it.
    expect(await statusOf('fits')).toBe('planned');
    // Branch hidden items are not part of the day being lived.
    expect(await statusOf('unchosen')).toBe('planned');
    expect(await statusOf('overrun')).toBe('planned');
    expect(await statusOf('booking')).toBe('planned');

    // The drop is logged by the engine, in its own words.
    const events = await repo.listEvents(TRIP.id);
    const drop = events.find((e) => e.itemId === 'too_big' && e.type === 'dropped');
    expect(drop).toBeDefined();
    expect(events.some((e) => e.itemId === 'fits' && e.type === 'dropped')).toBe(false);

    // The undo is in the persistent unified history for this day,
    // and applying it restores the dropped idea exactly.
    const recorded = await repo.undoHistory().latestReflow(TRIP.id, 'day_1');
    expect(recorded).not.toBeNull();
    expect(recorded?.entry.label).toBe('Running late');
    const current = await repo.listItems('day_1');
    const { items: restored } = undoReflow(current, recorded!.undo);
    expect(restored.find((i) => i.id === 'too_big')?.status).toBe('planned');
  });

  it('changes nothing and records no undo when the traveler is not behind', async () => {
    // Nothing has ended yet at 15:00, so there is no measured delay
    // and the reflow is a no op. The old handler dropped both bench
    // ideas on this tap regardless.
    await seedDay([
      item({ id: 'later', title: 'Afternoon anchor', startMin: 930, endMin: 990 }),
      item({ id: 'too_big', kind: 'bench', title: 'All day excursion idea', durationMin: 600 }),
      item({ id: 'fits', kind: 'bench', title: 'Coffee idea', durationMin: 30 }),
    ]);

    await views.handleAction({ action: 'running-late', day: 'day_1', trip: TRIP.id }, null);

    expect(await statusOf('too_big')).toBe('planned');
    expect(await statusOf('fits')).toBe('planned');
    expect(await repo.undoHistory().latestReflow(TRIP.id, 'day_1')).toBeNull();
    const events = await repo.listEvents(TRIP.id);
    expect(events.some((e) => e.type === 'dropped')).toBe(false);
  });
});

describe('createTrip date validation', () => {
  function formData(start: string, end: string): FormData {
    const fd = new FormData();
    fd.set('title', 'Reversed trip');
    fd.set('start', start);
    fd.set('end', end);
    fd.set('destinations', '');
    return fd;
  }

  it('refuses an end date before the start date and saves nothing', async () => {
    await views.createTrip(formData('2027-06-10', '2027-06-05'));
    expect(await repo.listTrips()).toEqual([]);
  });

  it('saves the trip and every day of an on or after range', async () => {
    await views.createTrip(formData('2027-06-10', '2027-06-12'));
    const trips = await repo.listTrips();
    expect(trips).toHaveLength(1);
    const days = await repo.listDays(trips[0].id);
    expect(days.map((d) => d.date)).toEqual(['2027-06-10', '2027-06-11', '2027-06-12']);
  });

  it('accepts a same day range as a one day trip', async () => {
    await views.createTrip(formData('2027-06-10', '2027-06-10'));
    const trips = await repo.listTrips();
    expect(trips).toHaveLength(1);
    const days = await repo.listDays(trips[0].id);
    expect(days.map((d) => d.date)).toEqual(['2027-06-10']);
  });
});

describe('app shell source pins for the DOM only halves of the fixes', () => {
  const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');

  it('renders the Today detail host unconditionally', () => {
    // The old conditional host, present only when a next anchor
    // existed, is gone; the host is its own template segment now.
    expect(appSource).not.toContain("s.nextDetail + '</h3><div id=\"today-next-detail\"></div>' : '')");
    expect(appSource).toContain("'<div id=\"today-next-detail\"></div>' +");
  });

  it('disables the trip form submit button on first submit, builder style', () => {
    const formSegment = appSource.slice(
      appSource.indexOf('id="trip-form"'),
      appSource.indexOf('private async createTrip'),
    );
    expect(formSegment).toContain('if (submitBtn?.disabled) return;');
    expect(formSegment).toContain('if (submitBtn) submitBtn.disabled = true;');
    expect(formSegment).toContain('id="trip-form-error"');
  });
});
