import { beforeAll, describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item } from '../src/core/types';
import {
  cancellationDecisions,
  isCancellationDeadlineCheck,
  splitChecks,
} from '../src/core/checks';
import { mount as mountTodayChecks } from '../src/ui/today-checks';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Round 2, item 9a: cancellation deadline decisions and the
// Before you go / Today checks split. All data fictional.

let seq = 0;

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
    cancellationPolicy: 'FICTIONAL POLICY SNIPPET never rendered',
    ...over,
  };
}

function bookingItem(over: Partial<Item> = {}, details: Partial<BookingDetails> = {}): Item {
  seq += 1;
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
    booking: bookingDetails(details),
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: 240,
    costCurrency: 'EUR',
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00.000Z',
    ...over,
  };
}

function cancelCheckFor(item: Item, over: Partial<Check> = {}): Check {
  return check({
    dayId: item.dayId,
    itemId: item.id,
    title: 'Cancellation deadline: ' + item.title,
    deadline: '2027-04-01',
    generated: true,
    sourceRef: item.id,
    ...over,
  });
}

const NOW = '2027-04-01T12:00:00Z'; // the deadline day itself

describe('cancellationDecisions', () => {
  it('presents a decision on the deadline day, with the balance due as the keep cost', () => {
    const item = bookingItem({}, { balanceDueAmount: 90, balanceDueCurrency: 'EUR' });
    const c = cancelCheckFor(item);
    const out = cancellationDecisions([c], [item], NOW);
    expect(out).toHaveLength(1);
    expect(out[0].check.id).toBe(c.id);
    expect(out[0].item.id).toBe(item.id);
    expect(out[0].deadline).toBe('2027-04-01');
    expect(out[0].keepCost).toEqual({ amount: 90, currency: 'EUR', basis: 'balance-due' });
  });

  it('still presents the decision after the deadline day has passed', () => {
    const item = bookingItem();
    const c = cancelCheckFor(item);
    expect(cancellationDecisions([c], [item], '2027-04-03T09:00:00Z')).toHaveLength(1);
  });

  it('does not present a decision before the deadline day', () => {
    const item = bookingItem();
    const c = cancelCheckFor(item);
    expect(cancellationDecisions([c], [item], '2027-03-31T23:59:59Z')).toEqual([]);
  });

  it('falls back to the total as printed when there is no balance due', () => {
    const item = bookingItem();
    const out = cancellationDecisions([cancelCheckFor(item)], [item], NOW);
    expect(out[0].keepCost).toEqual({ amount: 240, currency: 'EUR', basis: 'total' });
  });

  it('reports no keep cost when the booking printed neither number', () => {
    const item = bookingItem({ costAmount: null, costCurrency: null });
    const out = cancellationDecisions([cancelCheckFor(item)], [item], NOW);
    expect(out[0].keepCost).toBeNull();
  });

  it('never surfaces the policy snippet or a refund verdict', () => {
    const item = bookingItem({}, { balanceDueAmount: 90, balanceDueCurrency: 'EUR' });
    const out = cancellationDecisions([cancelCheckFor(item)], [item], NOW);
    // The derived decision data (what the surface renders from) carries
    // no snippet and no verdict; the stored item record itself is the
    // traveler's own booking data and is not a payload.
    const derived = JSON.stringify(out.map((d) => ({ deadline: d.deadline, keepCost: d.keepCost })));
    expect(derived).not.toContain('FICTIONAL POLICY SNIPPET');
    expect(derived.toLowerCase()).not.toContain('refund');
  });

  it('skips a dropped booking, a done check, and a missing booking', () => {
    const dropped = bookingItem({ status: 'dropped' });
    expect(cancellationDecisions([cancelCheckFor(dropped)], [dropped], NOW)).toEqual([]);
    const live = bookingItem();
    expect(cancellationDecisions([cancelCheckFor(live, { done: true })], [live], NOW)).toEqual([]);
    expect(cancellationDecisions([cancelCheckFor(live)], [], NOW)).toEqual([]);
  });

  it('produces no decision when the booking printed deadline is a different day than the check deadline', () => {
    const item = bookingItem({}, { cancellationDeadlineISO: '2027-04-02' });
    const c = cancelCheckFor(item); // check deadline stays 2027-04-01
    expect(cancellationDecisions([c], [item], NOW)).toEqual([]);
  });

  it('accepts a booking deadline printed as a datetime on the same calendar day', () => {
    const item = bookingItem({}, { cancellationDeadlineISO: '2027-04-01T23:59:00' });
    const c = cancelCheckFor(item);
    const out = cancellationDecisions([c], [item], NOW);
    expect(out).toHaveLength(1);
    expect(out[0].item.id).toBe(item.id);
  });

  it('keeps current behavior when the booking carries no cancellation deadline', () => {
    const item = bookingItem({}, { cancellationDeadlineISO: undefined });
    const c = cancelCheckFor(item);
    expect(cancellationDecisions([c], [item], NOW)).toHaveLength(1);
  });

  it('resolves a diverging itemId and sourceRef to the itemId booking', () => {
    const byItemId = bookingItem({ title: 'Hotel ItemId' });
    const bySourceRef = bookingItem({ title: 'Hotel SourceRef' });
    const c = check({
      dayId: byItemId.dayId,
      itemId: byItemId.id,
      sourceRef: bySourceRef.id,
      title: 'Cancellation deadline: Hotel ItemId',
      deadline: '2027-04-01',
      generated: true,
    });
    const out = cancellationDecisions([c], [byItemId, bySourceRef], NOW);
    expect(out).toHaveLength(1);
    expect(out[0].item.id).toBe(byItemId.id);
  });

  it('falls back to sourceRef when itemId is absent', () => {
    const item = bookingItem();
    const c = cancelCheckFor(item, { itemId: null });
    const out = cancellationDecisions([c], [item], NOW);
    expect(out).toHaveLength(1);
    expect(out[0].item.id).toBe(item.id);
  });

  it('ignores checks that are not generated cancellation deadline checks', () => {
    const item = bookingItem();
    const handWritten = cancelCheckFor(item, { generated: false });
    const other = check({ itemId: item.id, deadline: '2027-04-01', generated: true, sourceRef: item.id });
    expect(isCancellationDeadlineCheck(handWritten)).toBe(false);
    expect(cancellationDecisions([handWritten, other], [item], NOW)).toEqual([]);
  });
});

describe('splitChecks', () => {
  const FIRST_DAY = '2027-04-03';

  it('groups pre trip and trip level checks into Before you go, due today into Today', () => {
    const preTrip = check({ dayId: 'day_0', deadline: '2027-04-02' });
    const tripLevel = check({ dayId: null, deadline: '2027-04-05' });
    const dueNow = check({ dayId: 'day_1', deadline: '2027-04-01' });
    const split = splitChecks([preTrip, tripLevel, dueNow], NOW, FIRST_DAY);
    expect(split.beforeYouGo.map((c) => c.id)).toEqual(
      expect.arrayContaining([preTrip.id, tripLevel.id]),
    );
    expect(split.today.map((c) => c.id)).toEqual([dueNow.id]);
    expect(split.doneForToday).toBe(false);
  });

  it('puts overdue checks in Today, not Before you go', () => {
    const late = check({ dayId: null, deadline: '2027-03-30' });
    const split = splitChecks([late], NOW, FIRST_DAY);
    expect(split.today.map((c) => c.id)).toEqual([late.id]);
    expect(split.beforeYouGo).toEqual([]);
  });

  it('hides tomorrow day checks from both lists', () => {
    const tomorrow = check({ dayId: 'day_2', deadline: '2027-04-02' });
    const later = check({ dayId: 'day_3', deadline: '2027-04-10' });
    const split = splitChecks([tomorrow, later], '2027-04-01T12:00:00Z', '2027-04-01');
    expect(split.today).toEqual([]);
    expect(split.beforeYouGo).toEqual([]);
    expect(split.unscheduled).toEqual([]);
    expect(split.doneForToday).toBe(true);
  });

  // Code pass round 2, slice 2, GPT 2: a day linked check whose
  // deadline cannot be parsed lands in the unscheduled group
  // instead of vanishing from the split.
  it('puts day linked checks with unparseable deadlines in unscheduled', () => {
    const onToday = check({ dayId: 'day_1', deadline: 'not a date' });
    const onLaterDay = check({ dayId: 'day_3', deadline: '2027-04-01 garbage' });
    const split = splitChecks([onToday, onLaterDay], NOW, FIRST_DAY);
    expect(split.unscheduled.map((c) => c.id)).toEqual(
      expect.arrayContaining([onToday.id, onLaterDay.id]),
    );
    expect(split.today).toEqual([]);
    expect(split.beforeYouGo).toEqual([]);
    expect(split.doneForToday).toBe(true);
  });

  it('keeps a trip level check with an unparseable deadline in Before you go', () => {
    const tripLevel = check({ dayId: null, deadline: 'whenever' });
    const split = splitChecks([tripLevel], NOW, FIRST_DAY);
    expect(split.beforeYouGo.map((c) => c.id)).toEqual([tripLevel.id]);
    expect(split.unscheduled).toEqual([]);
  });

  it('excludes a completed day linked check from unscheduled', () => {
    const done = check({ dayId: 'day_1', deadline: 'not a date', done: true });
    const split = splitChecks([done], NOW, FIRST_DAY);
    expect(split.unscheduled).toEqual([]);
  });

  it('is done for today when today checks are completed', () => {
    const done = check({ dayId: 'day_1', deadline: '2027-04-01', done: true });
    const split = splitChecks([done], NOW, FIRST_DAY);
    expect(split.today).toEqual([]);
    expect(split.doneForToday).toBe(true);
  });

  it('excludes completed checks everywhere', () => {
    const donePre = check({ dayId: null, deadline: '2027-04-02', done: true });
    const split = splitChecks([donePre], NOW, FIRST_DAY);
    expect(split.beforeYouGo).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Today checks surface.
// ---------------------------------------------------------------------------

beforeAll(() => {
  installFakeDocument();
  const g = globalThis as { Element?: unknown; HTMLButtonElement?: unknown };
  g.Element = FakeElement;
  g.HTMLButtonElement = FakeElement;
});

function bodyOf(container: FakeElement): FakeElement {
  return container.children[0].children[1];
}

describe('today checks surface', () => {
  it('renders Before you go and Today groups, hides tomorrow, and shows the decision with its keep cost', async () => {
    const item = bookingItem({}, { balanceDueAmount: 90, balanceDueCurrency: 'EUR' });
    const decision = cancelCheckFor(item);
    const preTrip = check({ dayId: 'day_0', deadline: '2027-04-02', title: 'Buy travel insurance' });
    const dueNow = check({ dayId: 'day_1', deadline: '2027-04-01', title: 'Charge the camera' });
    const tomorrow = check({ dayId: 'day_2', deadline: '2027-04-04', title: 'Tomorrow only task' });
    const days: Day[] = [
      { id: 'day_1', tripId: 'trip_1', date: '2027-04-03', title: '', note: '' },
      { id: 'day_2', tripId: 'trip_1', date: '2027-04-04', title: '', note: '' },
    ];
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [decision, preTrip, dueNow, tomorrow],
      items: [item],
      days,
      now: NOW,
      onComplete: () => {},
      onCancelBooking: () => {},
    });
    const text = container.textContent;
    expect(text).toContain('Cancel now, or keep it');
    expect(text).toContain('Hotel Fictional');
    expect(text).toContain('90.00 EUR');
    expect(text).not.toContain('FICTIONAL POLICY SNIPPET');
    expect(text).toContain('Before you go');
    expect(text).toContain('Buy travel insurance');
    expect(text).toContain('Do now');
    expect(text).toContain('Charge the camera');
    // Tomorrow's day check is hidden, and the decision check is not
    // duplicated in the Today group.
    expect(text).not.toContain('Tomorrow only task');
    expect(text.match(/Hotel Fictional/g)).toHaveLength(1);
    handle.destroy();
  });

  it('action system: Keep it, Done and Cancel now are all secondary (clutter budget: Today has one primary)', () => {
    const item = bookingItem();
    const decision = cancelCheckFor(item);
    const dueNow = check({ dayId: 'day_1', deadline: '2027-04-01', title: 'Charge the camera' });
    const days: Day[] = [
      { id: 'day_1', tripId: 'trip_1', date: '2027-04-03', title: '', note: '' },
      { id: 'day_2', tripId: 'trip_1', date: '2027-04-04', title: '', note: '' },
    ];
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [decision, dueNow],
      items: [item],
      days,
      now: NOW,
      onComplete: () => {},
      onCancelBooking: () => {},
    });
    const keep = findAll(container, 'button').find((b) => b.textContent === 'Keep it');
    expect(keep?.className).toContain('btn-secondary');
    expect(keep?.className).not.toContain('btn-primary');
    const cancel = findAll(container, 'button').find((b) => b.textContent === 'Cancel now');
    expect(cancel?.className).toContain('btn-secondary');
    expect(cancel?.className).not.toContain('btn-primary');
    const done = findAll(container, 'button').find((b) => b.textContent === 'Done');
    expect(done?.className).toContain('btn-secondary');
    expect(done?.className).not.toContain('btn-primary');
    handle.destroy();
  });

  it('does not show Done for today while a cancellation decision is unresolved', () => {
    const item = bookingItem();
    const decision = cancelCheckFor(item);
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [decision],
      items: [item],
      now: NOW,
      onComplete: () => {},
      onCancelBooking: () => {},
    });
    const text = container.textContent;
    expect(text).toContain('Cancel now, or keep it');
    expect(text).not.toContain('Done for today.');
    handle.destroy();
  });

  it('shows Done for today as soon as the last check due today is completed, without an update', async () => {
    const dueNow = check({ dayId: 'day_1', deadline: '2027-04-01', title: 'Charge the camera' });
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [dueNow],
      now: NOW,
      onComplete: () => {},
    });
    expect(container.textContent).toContain('Charge the camera');
    expect(container.textContent).not.toContain('Done for today.');
    const done = findAll(container, 'button').find((b) => b.textContent === 'Done');
    expect(done).toBeDefined();
    bodyOf(container).dispatch('click', { target: done });
    await new Promise((r) => setTimeout(r, 0));
    // No update() call: the local completion alone settles the day.
    expect(container.textContent).not.toContain('Charge the camera');
    expect(container.textContent).toContain('Done for today.');
    expect(container.textContent).not.toContain('Nothing due today.');
    handle.destroy();
  });

  it('shows Done for today when the only check due today is already done in the data', () => {
    const settled = check({ dayId: 'day_1', deadline: '2027-04-01', title: 'Settled earlier', done: true });
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [settled],
      now: NOW,
      onComplete: () => {},
    });
    expect(container.textContent).toContain('Done for today.');
    expect(container.textContent).not.toContain('Nothing due today.');
    handle.destroy();
  });

  it('shows Nothing due today, not Done, when there are no checks at all', () => {
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [],
      now: NOW,
      onComplete: () => {},
    });
    expect(container.textContent).toContain('Nothing due today.');
    expect(container.textContent).not.toContain('Done for today.');
    handle.destroy();
  });

  it('shows Done for today when the today list is cleared', () => {
    const tomorrow = check({ dayId: 'day_2', deadline: '2027-04-02', title: 'Tomorrow only task' });
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [tomorrow],
      days: [{ id: 'day_1', tripId: 'trip_1', date: '2027-04-01', title: '', note: '' }],
      now: NOW,
      onComplete: () => {},
    });
    expect(container.textContent).toContain('Done for today.');
    expect(container.textContent).not.toContain('Tomorrow only task');
    handle.destroy();
  });

  it('Keep it completes the check and Cancel now calls back with the booking', async () => {
    const item = bookingItem();
    const decision = cancelCheckFor(item);
    const completed: string[] = [];
    const cancelled: Array<[string, string]> = [];
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [decision],
      items: [item],
      now: NOW,
      onComplete: (id) => {
        completed.push(id);
      },
      onCancelBooking: (itemId, checkId) => {
        cancelled.push([itemId, checkId]);
      },
    });
    const body = bodyOf(container);
    const keep = findAll(container, 'button').find((b) => b.textContent === 'Keep it');
    expect(keep).toBeDefined();
    body.dispatch('click', { target: keep });
    await new Promise((r) => setTimeout(r, 0));
    expect(completed).toEqual([decision.id]);

    // Fresh mount for the cancel path.
    const container2 = new FakeElement('div');
    const handle2 = mountTodayChecks(container2 as unknown as HTMLElement, {
      checks: [decision],
      items: [item],
      now: NOW,
      onComplete: () => {},
      onCancelBooking: (itemId, checkId) => {
        cancelled.push([itemId, checkId]);
      },
    });
    const cancel = findAll(container2, 'button').find((b) => b.textContent === 'Cancel now');
    expect(cancel).toBeDefined();
    bodyOf(container2).dispatch('click', { target: cancel });
    await new Promise((r) => setTimeout(r, 0));
    expect(cancelled).toEqual([[item.id, decision.id]]);
    handle.destroy();
    handle2.destroy();
  });
});

describe('today checks surface with an unusable now', () => {
  // Round 2 code pass, slice 1, claim 10 (GPT 12): an invalid now
  // string used to throw a RangeError inside render and take out
  // the whole section. The section now renders its checks as one
  // plain list with no due labels, no decisions, and no done line:
  // nothing that depends on knowing what today is.
  const days: Day[] = [
    { id: 'day_1', tripId: 'trip_1', date: '2027-04-03', title: '', note: '' },
    { id: 'day_2', tripId: 'trip_1', date: '2027-04-04', title: '', note: '' },
  ];

  function mountWith(now: string) {
    const item = bookingItem();
    const decision = cancelCheckFor(item);
    const dueNow = check({ dayId: 'day_1', deadline: '2027-04-01', title: 'Charge the camera' });
    const container = new FakeElement('div');
    const handle = mountTodayChecks(container as unknown as HTMLElement, {
      checks: [decision, dueNow],
      items: [item],
      days,
      now,
      onComplete: () => {},
      onCancelBooking: () => {},
    });
    return { container, handle };
  }

  it.each([
    ['not an instant at all', 'whenever'],
    ['a date with no time', '2027-04-01'],
    ['an instant shape no parser accepts', '2027-13-40T25:61:00Z'],
    ['an empty string', ''],
  ])('renders without throwing and without due labels: %s', (_label, now) => {
    const { container, handle } = mountWith(now);
    const text = container.textContent;
    expect(text).toContain('To do');
    // The checks themselves still render, with their Done buttons.
    expect(text).toContain('Charge the camera');
    expect(findAll(container, 'button').some((b) => b.textContent === 'Done')).toBe(true);
    // Nothing time dependent is stated: no due labels, no decision
    // card, no done for today line.
    expect(text).not.toContain('Due ');
    expect(text).not.toContain('Cancel now, or keep it');
    expect(text).not.toContain('Done for today.');
    handle.destroy();
  });

  it('an update carrying an invalid now degrades instead of throwing, and a valid one restores the split', () => {
    const { container, handle } = mountWith(NOW);
    expect(container.textContent).toContain('Cancel now, or keep it');
    const dueNow = check({ dayId: 'day_1', deadline: '2027-04-01', title: 'Charge the camera' });
    expect(() =>
      handle.update({ checks: [dueNow], now: 'not a timestamp' }),
    ).not.toThrow();
    expect(container.textContent).toContain('Charge the camera');
    expect(container.textContent).not.toContain('Due ');
    expect(() =>
      handle.update({ checks: [dueNow], now: NOW }),
    ).not.toThrow();
    expect(container.textContent).toContain('Charge the camera');
    handle.destroy();
  });
});
