import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { addDays, dateLabel, todayIso } from '../src/core/time';
import type { Day, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// The Today peek chain, pinned end to end at the seams the suite
// supports. The report "changing the date at the top of the day view
// does not change what is on screen" did not reproduce against this
// chain (the only date control on the day view is the peek in the
// quick bar under the header, and the swipe and arrow keys drive the
// same buttons): the action sets dayPreview from the button's date,
// and renderToday picks that day, header, banner, and all. The chain
// had no test coverage before this file; this pins it so a future
// break is caught here first.

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

type AppSeams = {
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
  renderToday(tripId: string): Promise<void>;
  render(): Promise<void>;
  dayPreview: { tripId: string; date: string } | null;
};

const TODAY = todayIso();
const TOMORROW = addDays(TODAY, 1);
const YESTERDAY = addDays(TODAY, -1);

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Peek repro trip',
  startDate: YESTERDAY,
  endDate: TOMORROW,
  destinations: [],
  createdBy: 'user_1',
  createdAtISO: '2026-11-30T00:00:00Z',
};

function day(id: string, date: string): Day {
  return { id, tripId: TRIP.id, date, title: '', note: '' };
}

function item(id: string, dayId: string, title: string): Item {
  return {
    id,
    tripId: TRIP.id,
    dayId,
    kind: 'anchor',
    title,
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
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2026-11-30T00:00:00Z',
  };
}

let repo: Repo;
let root: StubRoot;
let app: App;
let seams: AppSeams;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const d = new Date();
  d.setHours(15, 0, 0, 0);
  vi.setSystemTime(d);
  (globalThis as { location?: unknown }).location = { hash: '#/trip/trip_1/today' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const store = new MemoryStore();
  await store.init();
  repo = new Repo(store);
  root = new StubRoot();
  app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    { list: async () => [] } as unknown as VaultService,
  );
  seams = app as unknown as AppSeams;
  await repo.saveTrip(TRIP);
  await repo.saveDay(day('day_y', YESTERDAY));
  await repo.saveDay(day('day_t', TODAY));
  await repo.saveDay(day('day_tm', TOMORROW));
  await repo.saveItem(item('i_y', 'day_y', 'Yesterday stop'));
  await repo.saveItem(item('i_t', 'day_t', 'Today stop'));
  await repo.saveItem(item('i_tm', 'day_tm', 'Tomorrow stop'));
});

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
});

describe('today peek reproduction', () => {
  it('shows today first, then the peeked day after the peek action', async () => {
    await seams.renderToday(TRIP.id);
    expect(root.innerHTML).toContain(dateLabel(TODAY));
    // The day's items mount into slots the stub root does not
    // provide; the static HTML's own day marker is the Running late
    // button's data-day.
    expect(root.innerHTML).toContain('data-day="day_t"');
    expect(root.innerHTML).not.toContain('Looking ahead');
    expect(root.innerHTML).toContain('data-action="today-peek"');
    expect(root.innerHTML).toContain('data-date="' + TOMORROW + '"');

    // Isolate the action seam: the full render() needs a real DOM,
    // which this suite does not have; the handler's own work is
    // setting dayPreview from the button's data.
    const realRender = seams.render;
    seams.render = async () => undefined;
    await seams.handleAction({ action: 'today-peek', date: TOMORROW }, null);
    seams.render = realRender;
    expect(seams.dayPreview).toEqual({ tripId: TRIP.id, date: TOMORROW });

    await seams.renderToday(TRIP.id);
    expect(root.innerHTML).toContain(dateLabel(TOMORROW));
    expect(root.innerHTML).toContain('Looking ahead at ' + dateLabel(TOMORROW));
    expect(root.innerHTML).toContain('data-day="day_tm"');
    expect(root.innerHTML).not.toContain('data-day="day_t"');
  });
});
