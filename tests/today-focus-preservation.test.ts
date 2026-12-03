// Code pass round 2, slice 1, fix/today-focus-preservation
// (record claim 9; GPT findings 9, 10, 11, 25, all confirmed):
// focus must survive the Today mounts' re renders.
//   Header:  no focus preservation existed; its action buttons
//            are now named by their action and focus returns to
//            the same action after a tick.
//   Checks:  the restore keyed on the check id alone, so Cancel's
//            focus came back on Keep, and it called focus() on the
//            disabled pending button, losing the place entirely.
//            The intent is now id plus action, and while an action
//            is in flight focus parks on the status line.
//   Day view: mountDayView destroyed and remounted its child on
//            every update, bypassing the Journey's own restore;
//            it now calls the child's update on same mode updates.
//   List:    no focus preservation existed; it gains the Journey's
//            restore, keyed on the row's item id.
// All data fictional.

import { beforeAll, describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item } from '../src/core/types';
import { visibleUnderBranch } from '../src/core/derive';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import {
  buildTodayHeader,
  mount as mountTodayHeader,
  type TodayHeaderInput,
} from '../src/ui/today-header';
import { mount as mountTodayChecks } from '../src/ui/today-checks';
import { mount as mountDayList, mountDayView } from '../src/ui/day-list';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

beforeAll(() => {
  installFakeDocument();
  const g = globalThis as { Element?: unknown; HTMLButtonElement?: unknown };
  g.Element = FakeElement;
  g.HTMLButtonElement = FakeElement;
});

function doc(): { activeElement?: unknown } {
  return (globalThis as { document?: { activeElement?: unknown } }).document ?? {};
}

function activeEl(): FakeElement | null {
  return (doc().activeElement as FakeElement | undefined) ?? null;
}

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

// --- Fixtures ---------------------------------------------------------------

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

const listDay: Day = { id: 'd', tripId: 't', date: '2027-06-11', title: 'Lisbon', note: '' };

function headerInput(partial: Partial<TodayHeaderInput>): TodayHeaderInput {
  const fixture = buildSampleLisbonPorto();
  const day = fixture.days.find((d) => d.date === '2027-05-15') as Day;
  const items = fixture.items.filter((i) => i.dayId === day.id);
  const selections = new Map(fixture.branches.map((b) => [b.id, b.selectedOptionId] as const));
  return {
    day,
    items,
    visibleItems: visibleUnderBranch(items, selections),
    branches: fixture.branches,
    nowMin: 560,
    travelMin: null,
    defaultBufferMin: 30,
    pacing: 'balanced',
    ...partial,
  };
}

function check(over: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'chk_' + seq,
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: 'Check ' + seq,
    deadline: '2027-04-01',
    done: false,
    createdBy: 'user_1',
    createdAtISO: new Date(Date.UTC(2027, 2, 1) + seq * 1000).toISOString(),
    ...over,
  };
}

function bookingItem(): Item {
  seq += 1;
  const details: BookingDetails = {
    subtype: 'hotel',
    provider: 'Fictional Stays',
    reference: 'FICT-123',
    address: '1 Invented Street',
    cutoffs: [],
    checkInDate: '2027-04-10',
    checkOutDate: '2027-04-12',
    nights: 2,
    cancellationDeadlineISO: '2027-04-01',
    cancellationPolicy: 'FICTIONAL POLICY SNIPPET never rendered',
  };
  return {
    id: 'itm_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Hotel Fictional',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: details,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: 240,
    costCurrency: 'EUR',
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00.000Z',
  };
}

function cancelCheckFor(it: Item): Check {
  return check({
    dayId: it.dayId,
    itemId: it.id,
    title: 'Cancellation deadline: ' + it.title,
    deadline: '2027-04-01',
    generated: true,
    sourceRef: it.id,
  });
}

const NOW = '2027-04-01T12:00:00Z';

function deferred(): {
  promise: Promise<void>;
  resolve: () => void;
  reject: (err: Error) => void;
} {
  let resolve: () => void = () => {};
  let reject: (err: Error) => void = () => {};
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

// --- Header -----------------------------------------------------------------

describe('today header focus preservation', () => {
  it('returns focus to the same action button after a tick', () => {
    const container = new FakeElement('div');
    const handle = mountTodayHeader(container as unknown as HTMLElement, {
      facts: buildTodayHeader(headerInput({ nowMin: 560, travelMin: null })),
      onAction: () => {},
    });
    const before = findAll(container, 'button').find(
      (b) => b.textContent === 'Check the travel time',
    )!;
    expect(before.dataset.action).toBe('check-travel-time');
    before.focus();
    expect(activeEl()).toBe(before);
    handle.update({
      facts: buildTodayHeader(headerInput({ nowMin: 561, travelMin: null })),
      onAction: () => {},
    });
    const after = activeEl();
    expect(after).not.toBe(before);
    expect(after?.tagName).toBe('BUTTON');
    expect(after?.dataset.action).toBe('check-travel-time');
    expect(after?.textContent).toBe('Check the travel time');
    expect(container.contains(after)).toBe(true);
    handle.destroy();
  });

  it('distinguishes the two Leave by actions: focus on Work it out again returns there, not to Skip', () => {
    const container = new FakeElement('div');
    const handle = mountTodayHeader(container as unknown as HTMLElement, {
      facts: buildTodayHeader(headerInput({ nowMin: 590, travelMin: 25 })),
      onAction: () => {},
    });
    const again = findAll(container, 'button').find(
      (b) => b.textContent === 'Work it out again',
    )!;
    expect(again.dataset.action).toBe('recalculate');
    again.focus();
    handle.update({
      facts: buildTodayHeader(headerInput({ nowMin: 591, travelMin: 25 })),
      onAction: () => {},
    });
    const after = activeEl();
    expect(after?.dataset.action).toBe('recalculate');
    expect(after?.textContent).toBe('Work it out again');
    handle.destroy();
  });
});

// --- Checks -----------------------------------------------------------------

describe('today checks focus preservation', () => {
  it('keeps focus on Keep across an update, on the replacement button', () => {
    const booking = bookingItem();
    const decision = cancelCheckFor(booking);
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [decision],
      items: [booking],
      now: NOW,
      onComplete: () => {},
      onCancelBooking: () => {},
    });
    const keep = findAll(container, 'button').find((b) => b.textContent === 'Keep it')!;
    keep.focus();
    handle.update({ checks: [decision], items: [booking], now: '2027-04-01T12:01:00Z' });
    const after = activeEl();
    expect(after).not.toBe(keep);
    expect(after?.dataset.checkId).toBe(decision.id);
    expect(after?.dataset.cancelCheckId).toBeUndefined();
    expect(after?.textContent).toBe('Keep it');
    expect(container.contains(after)).toBe(true);
    handle.destroy();
  });

  it('parks focus on the status line while Cancel is pending, then returns it to Cancel, never Keep', async () => {
    const booking = bookingItem();
    const decision = cancelCheckFor(booking);
    const gate = deferred();
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [decision],
      items: [booking],
      now: NOW,
      onComplete: () => {},
      onCancelBooking: () => gate.promise,
    });
    const body = container.children[0].children[1];
    const cancel = findAll(container, 'button').find((b) => b.textContent === 'Cancel now')!;
    cancel.focus();
    body.dispatch('click', { target: cancel });
    // The cancel is in flight: its button is disabled, so focus is
    // parked on the status line instead of being lost.
    const parked = activeEl();
    expect(parked?.className).toBe('today-checks__status');
    gate.reject(new Error('nope'));
    await tick();
    const after = activeEl();
    expect(after?.dataset.cancelCheckId).toBe(decision.id);
    expect(after?.dataset.checkId).toBeUndefined();
    expect(after?.textContent).toBe('Cancel now');
    expect((after as FakeElement).disabled).toBe(false);
    expect(container.contains(after)).toBe(true);
    handle.destroy();
  });

  it('parks and returns focus for an ordinary Done button the same way', async () => {
    const due = check({ dayId: 'day_1', deadline: '2027-04-01', title: 'Charge the camera' });
    const gate = deferred();
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [due],
      items: [],
      days: [{ id: 'day_1', tripId: 'trip_1', date: '2027-04-01', title: '', note: '' }],
      now: NOW,
      onComplete: () => gate.promise,
    });
    const body = container.children[0].children[1];
    const done = findAll(container, 'button').find((b) => b.textContent === 'Done')!;
    done.focus();
    body.dispatch('click', { target: done });
    expect(activeEl()?.className).toBe('today-checks__status');
    gate.reject(new Error('nope'));
    await tick();
    const after = activeEl();
    expect(after?.dataset.checkId).toBe(due.id);
    expect(after?.textContent).toBe('Done');
    handle.destroy();
  });
});

// --- List -------------------------------------------------------------------

describe('day list focus preservation', () => {
  it('returns focus to the same stop select button across an update', () => {
    const first = item({ title: 'Harbor museum', startMin: 540, endMin: 600 });
    const second = item({ title: 'Old town walk', startMin: 660, endMin: 720 });
    const container = new FakeElement('div');
    const handle = mountDayList(container as unknown as HTMLElement, {
      day: listDay,
      items: [first, second],
      nowMin: 480,
      onSelect: () => {},
    });
    const before = findAll(container, 'button')[0];
    before.focus();
    expect(activeEl()).toBe(before);
    handle.update({ day: listDay, items: [first, second], nowMin: 481, onSelect: () => {} });
    const after = activeEl();
    expect(after).not.toBe(before);
    expect(after?.tagName).toBe('BUTTON');
    expect(container.contains(after)).toBe(true);
    const holder = after?.closest('[data-item-id]');
    expect(holder?.dataset.itemId).toBe(first.id);
    handle.destroy();
  });
});

// --- Day view wrapper ---------------------------------------------------------

describe('day view wrapper update path', () => {
  function installStorage(): void {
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
  }

  it('updates the standing child on a same mode update and rebuilds only on a mode switch', () => {
    installFakeDocument();
    installStorage();
    const first = item({ title: 'Harbor museum', startMin: 540, endMin: 600 });
    const second = item({ title: 'Old town walk', startMin: 660, endMin: 720 });
    const container = new FakeElement('div');
    const handle = mountDayView(container as unknown as HTMLElement, {
      day: listDay,
      items: [first, second],
      nowMin: 480,
      initialMode: 'journey',
    });
    const journeyRoot = findByClass(container, 'journey')[0];
    expect(journeyRoot).toBeDefined();
    handle.update({ day: listDay, items: [first, second], nowMin: 481 });
    // Same mode: the very same child root stands; nothing remounted.
    expect(findByClass(container, 'journey')[0]).toBe(journeyRoot);
    const listBtn = findAll(container, 'button').find((b) => b.dataset.mode === 'list')!;
    listBtn.dispatch('click', {});
    expect(handle.mode()).toBe('list');
    expect(findByClass(container, 'journey').length).toBe(0);
    const listRoot = findByClass(container, 'day-list')[0];
    expect(listRoot).toBeDefined();
    handle.update({ day: listDay, items: [first, second], nowMin: 482 });
    expect(findByClass(container, 'day-list')[0]).toBe(listRoot);
    handle.destroy();
  });

  it('carries List focus through a wrapper update, which a remount would drop', () => {
    installFakeDocument();
    installStorage();
    const first = item({ title: 'Harbor museum', startMin: 540, endMin: 600 });
    const second = item({ title: 'Old town walk', startMin: 660, endMin: 720 });
    const container = new FakeElement('div');
    const handle = mountDayView(container as unknown as HTMLElement, {
      day: listDay,
      items: [first, second],
      nowMin: 480,
      initialMode: 'list',
      onSelect: () => {},
    });
    const before = findByClass(container, 'day-list__row-select')[0];
    expect(before).toBeDefined();
    before.focus();
    handle.update({
      day: listDay,
      items: [first, second],
      nowMin: 481,
      onSelect: () => {},
    });
    const after = activeEl();
    expect(after).not.toBe(before);
    expect(container.contains(after)).toBe(true);
    expect(after?.closest('[data-item-id]')?.dataset.itemId).toBe(first.id);
    handle.destroy();
  });
});
