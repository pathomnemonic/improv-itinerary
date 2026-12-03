import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChangedConfirmationResult } from '../src/parse/apply';
import type { ParsedBooking } from '../src/parse/tier1';
import type { Item, Trip } from '../src/core/types';

// Regression test for fix/changed-apply-queue-removal: the
// parse-apply-changed handler claimed the booking object in
// changedApplyInFlight (identity) but removed it from this.parsed by
// the index captured before the apply await. Two concurrent applies
// of different bookings interleave: the first to finish shifts every
// later index, so the second to finish removed the wrong queue entry
// (or none, leaving its own entry queued forever). The handler now
// removes the applied booking by object identity.
//
// applyChangedConfirmation is gated per booking below so the finish
// order of the two concurrent applies is deterministic; everything
// else in the handler (repo, replan offer, render) runs for real.

type Deferred = {
  promise: Promise<ChangedConfirmationResult>;
  resolve: (result: ChangedConfirmationResult) => void;
};

const gates = vi.hoisted(() => ({
  byBooking: new Map<unknown, Deferred>(),
  called: [] as unknown[],
}));

vi.mock('../src/parse/apply', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/parse/apply')>();
  return {
    ...actual,
    applyChangedConfirmation: (
      _repo: unknown,
      _trip: unknown,
      booking: unknown,
    ): Promise<ChangedConfirmationResult> => {
      gates.called.push(booking);
      let resolve!: (result: ChangedConfirmationResult) => void;
      const promise = new Promise<ChangedConfirmationResult>((res) => {
        resolve = res;
      });
      gates.byBooking.set(booking, { promise, resolve });
      return promise;
    },
  };
});

import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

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
  parsed: ParsedBooking[];
  parseTripId: string | null;
};

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Changed apply queue trip',
  startDate: '2027-06-11',
  endDate: '2027-06-11',
  destinations: [],
  createdBy: 'user_1',
  createdAtISO: '2026-12-01T00:00:00Z',
};

function booking(label: string): ParsedBooking {
  return { label } as unknown as ParsedBooking;
}

function resultFor(label: string): ChangedConfirmationResult {
  const item = {
    id: 'item_' + label,
    dayId: 'day_1',
    title: 'Booking ' + label,
  } as unknown as Item;
  return {
    item,
    previous: item,
    previousDayId: 'day_1',
    dayChanged: false,
    replanDeltaMin: null,
  };
}

let repo: Repo;
let views: AppActions;

beforeEach(async () => {
  (globalThis as { location?: unknown }).location = { hash: '#/' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  gates.byBooking.clear();
  gates.called.length = 0;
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
  views.parseTripId = null;
  await repo.saveTrip(TRIP);
});

afterEach(() => {
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
});

function fireApply(index: number): Promise<void> {
  return views.handleAction(
    { action: 'parse-apply-changed', trip: TRIP.id, index: String(index) },
    null,
  );
}

async function untilCalled(count: number): Promise<void> {
  for (let i = 0; i < 200 && gates.called.length < count; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  expect(gates.called.length).toBe(count);
}

describe('parse-apply-changed queue removal', () => {
  it('removes each applied booking itself when two applies interleave', async () => {
    const a = booking('a');
    const b = booking('b');
    const c = booking('c');
    const d = booking('d');
    const e = booking('e');
    views.parsed = [a, b, c, d, e];
    // Click B (index 1) and D (index 3) together; B finishes first.
    // With index based removal, D's finish then removed index 3 of
    // the shortened queue, which is E, and D stayed queued.
    const appliedB = fireApply(1);
    const appliedD = fireApply(3);
    await untilCalled(2);
    gates.byBooking.get(b)!.resolve(resultFor('b'));
    await appliedB;
    expect(views.parsed).toEqual([a, c, d, e]);
    gates.byBooking.get(d)!.resolve(resultFor('d'));
    await appliedD;
    expect(views.parsed).toEqual([a, c, e]);
  });

  it('still removes the booking when an earlier apply shrank the queue past its index', async () => {
    const a = booking('a');
    const b = booking('b');
    const c = booking('c');
    views.parsed = [a, b, c];
    // Click A (index 0) and C (index 2) together; A finishes first,
    // leaving a queue of length 2, so C's captured index 2 named no
    // entry at all and C stayed queued under index based removal.
    const appliedA = fireApply(0);
    const appliedC = fireApply(2);
    await untilCalled(2);
    gates.byBooking.get(a)!.resolve(resultFor('a'));
    await appliedA;
    expect(views.parsed).toEqual([b, c]);
    gates.byBooking.get(c)!.resolve(resultFor('c'));
    await appliedC;
    expect(views.parsed).toEqual([b]);
  });
});
