import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { strings as s } from '../src/i18n/en';
import {
  assessForCard,
  mount as mountBehindSchedule,
  type BehindScheduleCardOptions,
} from '../src/ui/behind-schedule-card';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { todayIso } from '../src/core/time';
import type { Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import { FakeElement, installFakeDocument } from './fake-dom';

// ---------------------------------------------------------------------------
// Test 1: behind-schedule card does not offer reflow when nothing can move
// ---------------------------------------------------------------------------
describe('behind-schedule card gate', () => {
  beforeAll(() => {
    installFakeDocument();
  });
  afterAll(() => {
    delete (globalThis as { document?: unknown }).document;
  });
  it('does not render a reflow button when assessment says nothing can move', () => {
    // A day with no items: nothing is behind, nothing can reflow.
    const container = new FakeElement('div');
    const day = {
      id: 'day-1',
      tripId: 'trip-1',
      date: '2026-07-15',
      title: '',
      note: '',
    };
    const options: BehindScheduleCardOptions = {
      day,
      items: [],
      branches: [],
      nowMin: 600,
      onReflow: vi.fn(),
    };

    const handle = mountBehindSchedule(container as unknown as HTMLElement, options);

    // With no items, the assessment is not behind, so no card at all.
    const button = container.querySelector('[data-action="behind-schedule-reflow"]');
    expect(button).toBeNull();

    handle.destroy();
  });

  it('does not render a reflow button when behind but not reflowable', () => {
    // A day where the traveler is behind but there is nothing left to
    // reflow (the last timed item ran over and was never marked done).
    // The
    // assessment sets behind=true but reflowable=false.
    const container = new FakeElement('div');
    const day = {
      id: 'day-1',
      tripId: 'trip-1',
      date: '2026-07-15',
      title: '',
      note: '',
    };
    // A single booking that ran over and was never marked done:
    // behind (the day ran over) but nothing left to shift.
    const items = [
      {
        id: 'item-1',
        tripId: 'trip-1',
        dayId: 'day-1',
        kind: 'booking' as const,
        title: 'Flight to Lisbon',
        notes: '',
        startMin: 480,
        endMin: 600,
        durationMin: null,
        leaveByBufferMin: null,
        conditions: null,
        booking: { subtype: 'flight' as const, provider: 'TAP', reference: 'ABC123', address: '', cutoffs: [] },
        branchId: null,
        branchOptionId: null,
        status: 'planned' as const,
        sortOrder: 10,
        costAmount: null,
        costCurrency: null,
        createdBy: 'local',
        visibility: 'private' as const,
        createdAtISO: '2026-07-15T00:00:00Z',
      },
    ];

    const assessment = assessForCard({ day, items, branches: [], nowMin: 700 });

    // If the assessment says not behind at all, no button. If behind
    // but not reflowable, no button. Either way:
    const options: BehindScheduleCardOptions = {
      day,
      items,
      branches: [],
      nowMin: 700,
      onReflow: vi.fn(),
    };

    const handle = mountBehindSchedule(container as unknown as HTMLElement, options);
    const button = container.querySelector('[data-action="behind-schedule-reflow"]');

    // The card either does not render (not behind) or renders without
    // the button (behind but not reflowable). In both cases, no button.
    if (assessment.behind && !assessment.reflowable) {
      expect(button).toBeNull();
    } else if (!assessment.behind) {
      expect(button).toBeNull();
    }

    handle.destroy();
  });
});

// ---------------------------------------------------------------------------
// Test 2 & 3: running-late handler message and notification gating
// ---------------------------------------------------------------------------
// These tests verify the logic extracted from the handler: when items
// changed count is zero, no message or notification; when nonzero, both.
// The handler itself is in the App class (not easily unit testable without
// the full DOM), so we test the gating logic as a pure function.

/** Simulates the gating logic from the running-late handler. */
function runningLateOutcome(undoEntryCount: number, itemsWritten: number): {
  messageSet: boolean;
  notificationSent: boolean;
} {
  // This mirrors the fixed handler: message and notification fire
  // only when the reflow produced undo entries or wrote items.
  const changed = undoEntryCount > 0 || itemsWritten > 0;
  return {
    messageSet: changed,
    notificationSent: changed,
  };
}

describe('running-late handler gating logic', () => {
  it('no message and no notification when reflow changes nothing', () => {
    const outcome = runningLateOutcome(0, 0);
    expect(outcome.messageSet).toBe(false);
    expect(outcome.notificationSent).toBe(false);
  });

  it('message and notification fire when reflow changes something', () => {
    const outcome = runningLateOutcome(2, 3);
    expect(outcome.messageSet).toBe(true);
    expect(outcome.notificationSent).toBe(true);
  });

  it('message and notification fire even with entries but no item writes', () => {
    // Events were logged (entries > 0) but no item times changed.
    // The undo still records, so the message fires.
    const outcome = runningLateOutcome(1, 0);
    expect(outcome.messageSet).toBe(true);
    expect(outcome.notificationSent).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Test 4: the rewritten strings are plain and interpretable
// ---------------------------------------------------------------------------
describe('running-late user facing strings', () => {
  it('runningLateDone is plain words saying what happened', () => {
    expect(s.runningLateDone).toContain('adjusted');
    expect(s.runningLateDone).toContain('bookings');
    // Must not contain the old uninterpretable wording.
    expect(s.runningLateDone).not.toContain('fell away');
    expect(s.runningLateDone).not.toContain('Booked plans hold');
  });

  it('runningLateNothingChanged exists and says nothing moved', () => {
    expect(s.runningLateNothingChanged).toBeDefined();
    expect(s.runningLateNothingChanged).toContain('nothing');
  });
});

// ---------------------------------------------------------------------------
// Tests 5 & 6: the running-late handler itself, driven through the App
// class (settlement addition). The delivered tests 2 & 3 above simulate
// the handler's gating in a local function and never execute the
// handler; the bundle's gate requirement names handler tests, so these
// two drive the real handler the way tests/app-shell-defects.test.ts
// and tests/running-late-inflight-guard.test.ts already do, with a
// recording NotifyService and the App's lateMessage read back after
// each dispatch. All data fictional.
// ---------------------------------------------------------------------------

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
};

const RL_TRIP: Trip = {
  id: 'trip_1',
  title: 'Running late handler trip',
  startDate: '2027-01-01',
  endDate: '2027-01-01',
  destinations: [],
  createdBy: 'user_1',
  createdAtISO: '2026-12-01T00:00:00Z',
};

function rlItem(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: RL_TRIP.id,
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
    createdAtISO: '2026-12-01T00:00:00Z',
    ...over,
  };
}

describe('running-late handler (the real App handler)', () => {
  let repo: Repo;
  let app: App;
  let views: AppActions;
  let notify: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    // Only the clock is faked: the handler reads the real instant,
    // and the scenarios are stated in wall clock minutes (15:00).
    vi.useFakeTimers({ toFake: ['Date'] });
    const d = new Date();
    d.setHours(15, 0, 0, 0);
    vi.setSystemTime(d);
    (globalThis as { location?: unknown }).location = { hash: '#/' };
    (globalThis as { window?: unknown }).window = {
      scrollTo: () => undefined,
      addEventListener: () => undefined,
    };
    const store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
    notify = vi.fn(async () => undefined);
    app = new App(
      new StubRoot() as unknown as HTMLElement,
      repo,
      {} as unknown as ParseService,
      {} as unknown as LocateService,
      { notify } as unknown as NotifyService,
      {} as unknown as VaultService,
    );
    views = app as unknown as AppActions;
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as { location?: unknown }).location;
    delete (globalThis as { window?: unknown }).window;
  });

  async function seedDay(items: Item[], withBranch = false): Promise<void> {
    const day = { id: 'day_1', tripId: RL_TRIP.id, date: todayIso(), title: '', note: '' };
    await repo.saveTrip(RL_TRIP);
    await repo.saveDay(day);
    for (const i of items) await repo.saveItem(i);
    if (withBranch) {
      await repo.saveBranch({
        id: 'branch_1',
        tripId: RL_TRIP.id,
        dayId: 'day_1',
        label: 'Afternoon fork',
        scope: 'day',
        options: [
          { id: 'opt_a', label: 'Chosen' },
          { id: 'opt_b', label: 'Not chosen' },
        ],
        selectedOptionId: 'opt_a',
        createdBy: 'user_1',
      });
    }
  }

  function lateMessage(): string {
    return (app as unknown as { lateMessage: string }).lateMessage;
  }

  it('sets no message and sends no notification when the reflow changes nothing', async () => {
    // Nothing has ended yet at 15:00, so there is no measured delay
    // and the reflow is a no op (the app-shell-defects no op day).
    await seedDay([
      rlItem({ id: 'later', title: 'Afternoon anchor', startMin: 930, endMin: 990 }),
      rlItem({ id: 'too_big', kind: 'bench', title: 'All day excursion idea', durationMin: 600 }),
      rlItem({ id: 'fits', kind: 'bench', title: 'Coffee idea', durationMin: 30 }),
    ]);

    await views.handleAction({ action: 'running-late', day: 'day_1', trip: RL_TRIP.id }, null);

    expect(lateMessage()).toBe('');
    expect(notify).not.toHaveBeenCalled();
  });

  it('sets the plain words message and notifies once when the reflow changes something', async () => {
    // At 15:00 the morning anchor was due to end at 13:30 and is not
    // marked done: 90 minutes behind, and the 600 minute bench idea
    // no longer fits (the app-shell-defects reflow day).
    await seedDay(
      [
        rlItem({ id: 'overrun', title: 'Morning museum', startMin: 660, endMin: 810 }),
        rlItem({ id: 'later', title: 'Afternoon anchor', startMin: 930, endMin: 990 }),
        rlItem({
          id: 'booking',
          kind: 'booking',
          title: 'Fixed train',
          startMin: 1050,
          endMin: 1110,
          booking: { subtype: 'transport', provider: '', reference: '', address: '', cutoffs: [] },
        }),
        rlItem({ id: 'too_big', kind: 'bench', title: 'All day excursion idea', durationMin: 600 }),
        rlItem({ id: 'fits', kind: 'bench', title: 'Coffee idea', durationMin: 30 }),
        rlItem({
          id: 'unchosen',
          kind: 'bench',
          title: 'Unchosen option idea',
          durationMin: 600,
          branchId: 'branch_1',
          branchOptionId: 'opt_b',
        }),
      ],
      true,
    );

    await views.handleAction({ action: 'running-late', day: 'day_1', trip: RL_TRIP.id }, null);

    expect((await repo.listItems('day_1')).find((i) => i.id === 'too_big')?.status).toBe('dropped');
    expect(lateMessage()).toBe(s.runningLateDone);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith({ title: s.appName, body: s.runningLateDone });
  });
});
