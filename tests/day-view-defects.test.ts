// Code pass round 1, slice 10 fix legs: the four plain defects the
// slice 10 record named ready to scope.
//   Claim 5:  the Today header stated a measured remainder for an
//             unknown duration stop, computed from the layout's
//             display only start plus 30 fallback.
//   Claim 6:  list mode ignored the non today guard the Journey
//             and the header both apply.
//   Claim 10: fork members were unmarkable in the List view, and a
//             failed markChangedItem lookup cleared the standing
//             highlight before returning null.
//   Claim 11: today checks Keep and Cancel pended under different
//             keys and neither disabled the other.
// All data fictional.

import { beforeAll, describe, expect, it } from 'vitest';
import type { BookingDetails, Branch, Check, Day, Item } from '../src/core/types';
import { buildDayList, mount as mountDayList } from '../src/ui/day-list';
import { buildTodayHeader, type TodayHeaderInput } from '../src/ui/today-header';
import { CHANGED_CARD_CLASS, markChangedItem } from '../src/ui/changed-mark';
import { mount as mountTodayChecks } from '../src/ui/today-checks';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

beforeAll(() => {
  installFakeDocument();
  const g = globalThis as { Element?: unknown; HTMLButtonElement?: unknown };
  g.Element = FakeElement;
  g.HTMLButtonElement = FakeElement;
});

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'anchor',
    title: 'Item ' + seq,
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
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...patch,
  };
}

const day: Day = { id: 'd', tripId: 't', date: '2027-06-11', title: 'Lisbon', note: '' };

// --- Claim 5 ---------------------------------------------------------------

describe('claim 5: header Now remainder only against a measured span', () => {
  function headerInput(items: Item[], nowMin: number): TodayHeaderInput {
    return {
      day,
      items,
      visibleItems: items,
      branches: [],
      nowMin,
      travelMin: null,
      defaultBufferMin: 30,
      pacing: 'balanced',
    };
  }

  it('states no remainder for a stop with no end, no leave by, and no duration', () => {
    const open = item({ title: 'Open ended wander', startMin: 540 });
    const facts = buildTodayHeader(headerInput([open], 550));
    expect(facts.now?.item.id).toBe(open.id);
    expect(facts.now?.remainingMin).toBeNull();
    expect(facts.now?.text).toBe('Open ended wander');
    expect(facts.rows.map((r) => r.text)).not.toContainEqual(
      expect.stringContaining('left'),
    );
  });

  it('still states the remainder for a stop with a real end', () => {
    const timed = item({ title: 'Timed visit', startMin: 540, endMin: 600 });
    const facts = buildTodayHeader(headerInput([timed], 550));
    expect(facts.now?.remainingMin).toBe(50);
    expect(facts.now?.text).toBe('Timed visit · 50 minutes left');
  });
});

// --- Claim 6 ---------------------------------------------------------------

describe('claim 6: the list honors the non today guard', () => {
  const stop = () => item({ title: 'Morning museum', startMin: 600, endMin: 660 });

  it('a future day in list mode wears no live clock state', () => {
    const data = buildDayList({ day, items: [stop()], nowMin: 700, isToday: false });
    const row = data.rows.find((r) => r.type === 'stop');
    expect(row?.type).toBe('stop');
    if (row?.type === 'stop') {
      expect(row.stateText).toBe('');
      expect(row.text).not.toContain('ended');
    }
  });

  it('the same day as today still wears its ended state (control)', () => {
    const data = buildDayList({ day, items: [stop()], nowMin: 700, isToday: true });
    const row = data.rows.find((r) => r.type === 'stop');
    if (row?.type === 'stop') {
      expect(row.stateText).toContain('ended');
    } else {
      throw new Error('expected a stop row');
    }
  });
});

// --- Claim 10 --------------------------------------------------------------

function branchFixture(): { branch: Branch; members: Item[] } {
  const branch: Branch = {
    id: 'b1',
    tripId: 't',
    dayId: 'd',
    label: 'Afternoon, by weather',
    scope: 'block',
    options: [
      { id: 'walk', label: 'Riverside walk (if dry)' },
      { id: 'museum', label: 'MAAT museum (if wet)' },
    ],
    selectedOptionId: 'museum',
    createdBy: 'tester',
  };
  const members = [
    item({
      id: 'walk-member',
      title: 'Riverside walk to the tower',
      startMin: 840,
      endMin: 900,
      branchId: 'b1',
      branchOptionId: 'walk',
    }),
    item({
      id: 'museum-member',
      title: 'MAAT museum visit',
      startMin: 840,
      endMin: 900,
      branchId: 'b1',
      branchOptionId: 'museum',
    }),
  ];
  return { branch, members };
}

describe('claim 10: the change mark reaches fork members and survives a failed lookup', () => {
  it('marks a fork member element in the list form', () => {
    const { branch, members } = branchFixture();
    const plain = item({ id: 'plain-stop', title: 'Harbor museum', startMin: 540, endMin: 600 });
    const container = new FakeElement('div');
    const handle = mountDayList(container as unknown as HTMLElement, {
      day,
      items: [plain, ...members],
      branches: [branch],
      nowMin: 480,
    });
    const marked = markChangedItem(container as unknown as HTMLElement, 'museum-member');
    expect(marked).not.toBeNull();
    expect(marked!.dataset.itemId).toBe('museum-member');
    expect(marked!.className.split(/\s+/)).toContain(CHANGED_CARD_CLASS);
    expect(marked!.getAttribute('data-changed')).toBe('true');
    handle.destroy();
  });

  it('a failed lookup returns null and leaves the standing mark in place', () => {
    const { branch, members } = branchFixture();
    const plain = item({ id: 'plain-stop', title: 'Harbor museum', startMin: 540, endMin: 600 });
    const container = new FakeElement('div');
    const handle = mountDayList(container as unknown as HTMLElement, {
      day,
      items: [plain, ...members],
      branches: [branch],
      nowMin: 480,
    });
    const first = markChangedItem(container as unknown as HTMLElement, 'plain-stop');
    expect(first).not.toBeNull();
    expect(markChangedItem(container as unknown as HTMLElement, 'not-on-this-day')).toBeNull();
    expect(first!.className.split(/\s+/)).toContain(CHANGED_CARD_CLASS);
    expect(first!.getAttribute('data-changed')).toBe('true');
    handle.destroy();
  });
});

// --- Claim 11 --------------------------------------------------------------

function bookingDetails(over: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'hotel',
    provider: 'Fictional Stays',
    reference: 'FICT-123',
    address: '1 Invented Street',
    cutoffs: [],
    checkInDate: '2027-04-10',
    checkOutDate: '2027-04-12',
    nights: 2,
    cancellationDeadlineISO: '2027-04-01',
    cancellationPolicy: 'fictional',
    ...over,
  };
}

function decisionFixture() {
  const booking: Item = {
    ...item({}),
    id: 'booking-1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Hotel Fictional',
    booking: bookingDetails(),
    costAmount: 240,
    costCurrency: 'EUR',
  };
  const decision: Check = {
    id: 'chk-decision',
    tripId: 'trip_1',
    dayId: 'day_1',
    itemId: booking.id,
    title: 'Cancellation deadline: Hotel Fictional',
    deadline: '2027-04-01',
    done: false,
    generated: true,
    sourceRef: booking.id,
    createdBy: 'user_1',
    createdAtISO: '2027-03-01T00:00:00.000Z',
  };
  return { booking, decision };
}

function bodyOf(container: FakeElement): FakeElement {
  return container.children[0].children[1];
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('claim 11: Keep and Cancel pend exclusively', () => {
  it('while Keep is in flight, Cancel is disabled and its click does nothing', async () => {
    const { booking, decision } = decisionFixture();
    const keepGate = deferred();
    let cancels = 0;
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [decision],
      items: [booking],
      now: '2027-04-01T12:00:00Z',
      onComplete: () => keepGate.promise,
      onCancelBooking: () => {
        cancels += 1;
      },
    });
    const keep = findAll(container, 'button').find((b) => b.dataset.checkId === decision.id);
    expect(keep).toBeDefined();
    bodyOf(container).dispatch('click', { target: keep });
    const cancel = findAll(container, 'button').find(
      (b) => b.dataset.cancelCheckId === decision.id,
    );
    expect(cancel).toBeDefined();
    expect(cancel!.disabled).toBe(true);
    bodyOf(container).dispatch('click', { target: cancel });
    expect(cancels).toBe(0);
    keepGate.resolve();
    await Promise.resolve();
    handle.destroy();
  });

  it('while Cancel is in flight, Keep is disabled and its click does nothing', async () => {
    const { booking, decision } = decisionFixture();
    const cancelGate = deferred();
    let completes = 0;
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [decision],
      items: [booking],
      now: '2027-04-01T12:00:00Z',
      onComplete: () => {
        completes += 1;
      },
      onCancelBooking: () => cancelGate.promise,
    });
    const cancel = findAll(container, 'button').find(
      (b) => b.dataset.cancelCheckId === decision.id,
    );
    expect(cancel).toBeDefined();
    bodyOf(container).dispatch('click', { target: cancel });
    const keep = findAll(container, 'button').find((b) => b.dataset.checkId === decision.id);
    expect(keep).toBeDefined();
    expect(keep!.disabled).toBe(true);
    bodyOf(container).dispatch('click', { target: keep });
    expect(completes).toBe(0);
    cancelGate.resolve();
    await Promise.resolve();
    handle.destroy();
  });
});

// --- Round 2 slice 1: Now requires containment ---------------------------
// GPT 4 and 18: a gap under 25 minutes is drawn as no segment, and
// the placement fell into the next stop, so at 10:05 in a 10 minute
// gap the header stated the 10:10 stop as Now with 55 minutes left.
// GPT 17: segments stand in start order and the track end was the
// last segment's end, so an overlapping long stop's day finished
// when its shorter nested stop did.

describe('round 2 slice 1: header Now requires a containing segment', () => {
  function headerInput(items: Item[], nowMin: number): TodayHeaderInput {
    return {
      day,
      items,
      visibleItems: items,
      branches: [],
      nowMin,
      travelMin: null,
      defaultBufferMin: 30,
      pacing: 'balanced',
    };
  }

  it('states no Now at 10:05 in the 10 minute gap before a 10:10 stop', () => {
    const a = item({ title: 'First stop', startMin: 540, endMin: 600 });
    const b = item({ title: 'Second stop', startMin: 610, endMin: 670 });
    const facts = buildTodayHeader(headerInput([a, b], 605));
    expect(facts.now).toBeNull();
    expect(facts.rows.map((r) => r.key)).not.toContain('now');
  });

  it('states Now once the second stop actually starts', () => {
    const a = item({ title: 'First stop', startMin: 540, endMin: 600 });
    const b = item({ title: 'Second stop', startMin: 610, endMin: 670 });
    const facts = buildTodayHeader(headerInput([a, b], 615));
    expect(facts.now?.item.id).toBe(b.id);
    expect(facts.now?.remainingMin).toBe(55);
  });

  it('keeps Now on the long stop at 10:45 while it runs to noon', () => {
    const long = item({ title: 'Long exhibit', startMin: 540, endMin: 720 });
    const nested = item({ title: 'Nested talk', startMin: 600, endMin: 630 });
    const facts = buildTodayHeader(headerInput([long, nested], 645));
    expect(facts.now?.item.id).toBe(long.id);
    expect(facts.now?.remainingMin).toBe(75);
    expect(facts.now?.text).toBe('Long exhibit · 1 hour 15 minutes left');
  });
});
