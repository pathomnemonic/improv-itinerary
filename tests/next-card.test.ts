// Unit tests for the Next card's pure state helper. The view itself is a
// thin textContent shell over nextState, following the repo pattern of
// testing the logic and not the DOM.

import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import {
  NEXT_CARD_STRINGS,
  NEXT_CARD_TEXT_COLOR,
  mount as mountNextCard,
  nextCardCushionLine,
  nextCardFlightLine,
  nextState,
  nextStateText,
  shouldAnnounceState,
} from '../src/ui/next-card';
import type { LeaveByBreakdown } from '../src/core/leaveby';
import { contrastRatio } from '../src/ui/journey';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1',
    tripId: 'trip-1',
    dayId: 'day-1',
    kind: 'anchor',
    title: 'Santo Domingo Convent',
    notes: '',
    startMin: 660, // 11:00 AM
    endMin: 720,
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
    createdBy: 'maya',
    visibility: 'private',
    createdAtISO: '2026-11-28T00:00:00Z',
    ...overrides,
  };
}

const LEAVE_BY = 600; // 10:00 AM for an 11:00 AM start

describe('nextState', () => {
  it('is done when there is no next item', () => {
    expect(nextState(null, LEAVE_BY, 500)).toEqual({ kind: 'done', minutes: 0 });
    expect(nextState(null, null, 500)).toEqual({ kind: 'done', minutes: 0 });
  });

  it('is done when the item is already done', () => {
    const item = makeItem({ status: 'done' });
    expect(nextState(item, LEAVE_BY, 500)).toEqual({ kind: 'done', minutes: 0 });
  });

  it('counts down to the leave by time', () => {
    expect(nextState(makeItem(), LEAVE_BY, 570)).toEqual({ kind: 'leave-in', minutes: 30 });
    expect(nextState(makeItem(), LEAVE_BY, 599)).toEqual({ kind: 'leave-in', minutes: 1 });
  });

  it('is leave-now exactly at the leave by time', () => {
    expect(nextState(makeItem(), LEAVE_BY, LEAVE_BY)).toEqual({ kind: 'leave-now', minutes: 0 });
  });

  it('is late by 1 one minute past the leave by time', () => {
    expect(nextState(makeItem(), LEAVE_BY, LEAVE_BY + 1)).toEqual({ kind: 'late', minutes: 1 });
  });

  it('accumulates lateness', () => {
    expect(nextState(makeItem(), LEAVE_BY, LEAVE_BY + 45)).toEqual({ kind: 'late', minutes: 45 });
  });

  it('is started the moment the item starts, even though leave by has passed', () => {
    expect(nextState(makeItem(), LEAVE_BY, 660)).toEqual({ kind: 'started', minutes: 0 });
  });

  it('stays started past any window, reporting whole minutes since start', () => {
    expect(nextState(makeItem(), LEAVE_BY, 660 + 10)).toEqual({ kind: 'started', minutes: 10 });
    // Panel 19: at minute 16 the card used to flip to "36 min late"
    // against a leave by that stopped mattering once the stop began.
    expect(nextState(makeItem(), LEAVE_BY, 676)).toEqual({ kind: 'started', minutes: 16 });
    expect(nextState(makeItem(), LEAVE_BY, 960)).toEqual({ kind: 'started', minutes: 300 });
  });

  it('handles a fractional nowMin in whole minutes', () => {
    const item = makeItem({ startMin: 600 });
    expect(nextState(item, 580, 578.5)).toEqual({ kind: 'leave-in', minutes: 2 });
    expect(nextState(item, 580, 579.7)).toEqual({ kind: 'leave-now', minutes: 0 });
    expect(nextState(item, 580, 580)).toEqual({ kind: 'leave-now', minutes: 0 });
    expect(nextState(item, 580, 581)).toEqual({ kind: 'late', minutes: 1 });
    expect(nextState(item, 580, 616.9)).toEqual({ kind: 'started', minutes: 16 });
  });

  it('does not call a done item started even inside the window', () => {
    const item = makeItem({ status: 'done' });
    expect(nextState(item, LEAVE_BY, 665)).toEqual({ kind: 'done', minutes: 0 });
  });

  describe('unknown travel time (leaveByMin is null)', () => {
    it('counts down to the start time instead of inventing a leave by', () => {
      expect(nextState(makeItem(), null, 600)).toEqual({ kind: 'leave-in', minutes: 60 });
    });

    it('is started at the start, not leave-now against a fabricated time', () => {
      expect(nextState(makeItem(), null, 660)).toEqual({ kind: 'started', minutes: 0 });
    });

    it('stays started long after the start when travel time is unknown', () => {
      expect(nextState(makeItem(), null, 660 + 20)).toEqual({ kind: 'started', minutes: 20 });
    });
  });

  it('is untimed for an item with no start and no leave by', () => {
    const item = makeItem({ startMin: null, endMin: null });
    expect(nextState(item, null, 800)).toEqual({ kind: 'untimed', minutes: 0 });
  });

  it('uses the leave by time for an untimed item when one is supplied', () => {
    const item = makeItem({ startMin: null, endMin: null });
    expect(nextState(item, LEAVE_BY, LEAVE_BY + 3)).toEqual({ kind: 'late', minutes: 3 });
  });
});

describe('nextStateText', () => {
  it('uses leave by wording only when a leave by time is actually known', () => {
    expect(nextStateText({ kind: 'leave-in', minutes: 30 }, true)).toBe('Leave in 30 minutes');
    expect(nextStateText({ kind: 'late', minutes: 20 }, true)).toBe(
      'You are running 20 minutes late',
    );
  });

  it('names the start as its reference when travel time is unknown', () => {
    // No lateness is claimed against a leave by nobody computed.
    expect(nextStateText({ kind: 'leave-in', minutes: 30 }, false)).toBe('Starts in 30 minutes');
    expect(nextStateText({ kind: 'late', minutes: 20 }, false)).toBe(
      'Scheduled start was 20 minutes ago',
    );
  });

  it('says Leave now only when a real leave by is known', () => {
    expect(nextStateText({ kind: 'leave-now', minutes: 0 }, true)).toBe('Leave now');
  });

  it('says Happening now when leave by is not known (fix/next-card-leave-now-wording)', () => {
    // The card never issues a leave instruction against a leave by time
    // nobody computed. When leaveByKnown is false, the leave-now case
    // states that the start is now instead of saying "Leave now".
    expect(nextStateText({ kind: 'leave-now', minutes: 0 }, false)).toBe(
      'Happening now, per the plan',
    );
  });

  it('keeps started, untimed, and done wording in both modes', () => {
    expect(nextStateText({ kind: 'started', minutes: 5 }, false)).toBe('Started 5 minutes ago');
    expect(nextStateText({ kind: 'untimed', minutes: 0 }, false)).toBe('');
    expect(nextStateText({ kind: 'done', minutes: 0 }, true)).toBe('Nothing scheduled next');
  });
});

describe('shouldAnnounceState', () => {
  it('announces the first state and every change of kind, never a repeat', () => {
    expect(shouldAnnounceState(null, 'leave-in')).toBe(true);
    expect(shouldAnnounceState('leave-in', 'leave-in')).toBe(false);
    expect(shouldAnnounceState('leave-in', 'leave-now')).toBe(true);
    expect(shouldAnnounceState('started', 'late')).toBe(true);
  });
});

describe('NEXT_CARD_TEXT_COLOR', () => {
  it('passes 4.5 to 1 at both ends of the coral gradient', () => {
    expect(contrastRatio(NEXT_CARD_TEXT_COLOR, '#c93f13')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(NEXT_CARD_TEXT_COLOR, '#ae310c')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('NEXT_CARD_STRINGS', () => {
  it('labels an empty or completed next slot as nothing scheduled, never day over', () => {
    expect(NEXT_CARD_STRINGS.nothingNext).toBe('Nothing scheduled next');
  });

  it('frames the action line as a departure, matching the leave by time', () => {
    expect(NEXT_CARD_STRINGS.moveTo('Santo Domingo Convent')).toBe('Leave for Santo Domingo Convent');
    expect(NEXT_CARD_STRINGS.moveToItem).toBe('Leave for your next stop');
  });

  it('labels the started state by elapsed time, never as presence', () => {
    expect(NEXT_CARD_STRINGS.startedAgo(0)).toBe('Started 0 minutes ago');
    expect(NEXT_CARD_STRINGS.startedAgo(12)).toBe('Started 12 minutes ago');
  });
});

function byClass(root: FakeElement, cls: string): FakeElement | undefined {
  if (root.className.split(' ').includes(cls)) return root;
  for (const child of root.children) {
    const found = byClass(child, cls);
    if (found) return found;
  }
  return undefined;
}

describe('next card mount (panel 19)', () => {
  it('turns the action line into a directions link only for https URLs', () => {
    installFakeDocument();
    const item = makeItem();
    const ok = new FakeElement('div');
    mountNextCard(ok as unknown as HTMLElement, {
      next: item,
      leaveByMin: LEAVE_BY,
      nowMin: 500,
      directionsUrl: (place) => 'https://maps.example/dir?to=' + encodeURIComponent(place),
    });
    const action = byClass(ok, 'next-card__action');
    const links = findAll(ok, 'a');
    expect(links.length).toBe(1);
    expect((links[0] as unknown as { href: string }).href).toContain(
      'https://maps.example/dir?to=',
    );
    expect(action?.textContent).toContain('Leave for');

    const bad = new FakeElement('div');
    mountNextCard(bad as unknown as HTMLElement, {
      next: item,
      leaveByMin: LEAVE_BY,
      nowMin: 500,
      directionsUrl: () => 'javascript:alert(1)',
    });
    expect(findAll(bad, 'a').length).toBe(0);
    expect(byClass(bad, 'next-card__action')?.textContent).toContain('Leave for');
  });

  it('says Started with a location line too, and hides the leave by once started', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountNextCard(container as unknown as HTMLElement, {
      next: makeItem(),
      leaveByMin: LEAVE_BY,
      nowMin: 663,
      locationLine: 'Based on where you are: 12 min away',
    });
    expect(byClass(container, 'next-card__destination')?.textContent).toContain('Started');
    expect(byClass(container, 'next-card__leave-by')?.textContent).toBe('');
  });

  it('does not announce on mount, then announces state changes only', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const handle = mountNextCard(container as unknown as HTMLElement, {
      next: makeItem(),
      leaveByMin: LEAVE_BY,
      nowMin: 570,
    });
    const announcer = byClass(container, 'next-card__announcer');
    expect(announcer?.textContent).toBe('');
    handle.update({ next: makeItem(), leaveByMin: LEAVE_BY, nowMin: 571 });
    expect(announcer?.textContent).toBe('');
    handle.update({ next: makeItem(), leaveByMin: LEAVE_BY, nowMin: LEAVE_BY });
    expect(announcer?.textContent).toBe('Leave now');
  });

  it('announces Happening now when leave-now is reached without a leave by (fix/next-card-leave-now-wording)', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    // Item starts at 660; no leave by. State measured against start.
    // At nowMin 600 the reference is 660, diff = 60 → leave-in.
    const handle = mountNextCard(container as unknown as HTMLElement, {
      next: makeItem(),
      leaveByMin: null,
      nowMin: 600,
    });
    const announcer = byClass(container, 'next-card__announcer');
    expect(announcer?.textContent).toBe('');
    // Advance to the minute before the start: still leave-in, no announcement change.
    handle.update({ next: makeItem(), leaveByMin: null, nowMin: 659 });
    // Now hit the start reference band (660 - 659.5 = 0.5, within
    // the leave-now band) while 'started' has not fired yet.
    handle.update({ next: makeItem(), leaveByMin: null, nowMin: 659.5 });
    // The announcer should say "Happening now, per the plan", not "Leave now".
    expect(announcer?.textContent).toBe('Happening now, per the plan');
  });

  it('shows Happening now on the destination line at the start reference with no leave by (fix/next-card-leave-now-wording)', () => {
    installFakeDocument();
    // Item with startMin 600 (so the leave-now band is reachable before
    // the 'started' takeover at 600).
    const item = makeItem({ startMin: 600 });
    const container = new FakeElement('div');
    mountNextCard(container as unknown as HTMLElement, {
      next: item,
      leaveByMin: null,
      // nowMin = 599.5: diff = 600 - 599.5 = 0.5 → leave-now,
      // and 599.5 < 600 so 'started' doesn't fire.
      nowMin: 599.5,
    });
    const dest = byClass(container, 'next-card__destination');
    // The destination line should contain the happening-now text, not "Leave now".
    expect(dest?.textContent).toContain('Happening now, per the plan');
    expect(dest?.textContent).not.toContain('Leave now');
  });
});

describe('next card leave by honesty and calm state (iteration 3)', () => {
  const breakdownNull: LeaveByBreakdown = {
    travelMin: null,
    bufferMin: 10,
    bufferKind: 'default',
    profileName: 'standard buffer',
    pacing: 'balanced',
  };
  const breakdownKnown: LeaveByBreakdown = { ...breakdownNull, travelMin: 25 };

  it('exports the cushion only line', () => {
    expect(nextCardCushionLine(breakdownNull)).toBe('Travel time is not yet verified. A buffer of 10 minutes is added.');
    expect(NEXT_CARD_STRINGS.checkTravelTime).toBe('Check the travel time');
  });

  it('shows Check the travel time and the cushion line when travel is not counted', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountNextCard(container as unknown as HTMLElement, {
      next: makeItem(),
      leaveByMin: LEAVE_BY,
      leaveByBreakdown: breakdownNull,
      nowMin: 500,
    });
    expect(byClass(container, 'next-card__leave-by')?.textContent).toBe('Check the travel time');
    expect(byClass(container, 'next-card__why')?.textContent).toBe('Travel time is not yet verified. A buffer of 10 minutes is added.');
    // Start based state text: starts in 2 hours 40 minutes (660 minus 500), never leave by wording.
    expect(byClass(container, 'next-card__destination')?.textContent).toContain('Starts in 2 hours 40 minutes');
    expect(byClass(container, 'next-card__destination')?.textContent).not.toContain('Leave in');
    // The start time follows as the bare label, never a second
    // "Starts": "Starts in 2 hours 40 minutes · Starts 11:00 AM" duplicated
    // the word for one fact (set G frame 17).
    expect(byClass(container, 'next-card__destination')?.textContent).toBe(
      'Starts in 2 hours 40 minutes · 11:00 AM',
    );
  });

  it('shows Leave by as before when travel time is set', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountNextCard(container as unknown as HTMLElement, {
      next: makeItem(),
      leaveByMin: LEAVE_BY,
      leaveByBreakdown: breakdownKnown,
      nowMin: 500,
    });
    expect(byClass(container, 'next-card__leave-by')?.textContent).toContain('Leave by');
    expect(byClass(container, 'next-card__why')?.textContent).toContain('25 minutes to get there');
  });

  it('done state carries the calm class and no inline background', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountNextCard(container as unknown as HTMLElement, {
      next: null,
      leaveByMin: null,
      nowMin: 500,
    });
    const root = container.children[0];
    expect(root.className).toContain('next-card--calm');
    expect((root.style as unknown as Record<string, string>).background).toBe('');
    expect((root.style as unknown as Record<string, string>).color).toBe('');
    // A live next item restores the gradient and has no calm class.
    const live = new FakeElement('div');
    mountNextCard(live as unknown as HTMLElement, {
      next: makeItem(),
      leaveByMin: LEAVE_BY,
      nowMin: 500,
    });
    const liveRoot = live.children[0];
    expect(liveRoot.className).not.toContain('next-card--calm');
    expect((liveRoot.style as unknown as Record<string, string>).background).toContain('linear-gradient');
  });
});

describe('nextCardFlightLine (UI phase 3)', () => {
  it('reads flight number, route, seat, and reference at a glance', () => {
    const item = makeItem({
      kind: 'booking',
      booking: {
        subtype: 'flight',
        provider: 'ZZ Airways',
        reference: 'ZZBUF1',
        address: '',
        cutoffs: [],
        carrier: 'ZZ',
        flightNumber: '370',
        fromCity: 'Lima',
        toCity: 'Cusco',
        fromCode: 'LIM',
        toCode: 'CUZ',
        seat: '14A',
      },
    });
    expect(nextCardFlightLine(item)).toBe('ZZ 370 · Lima → Cusco · Seat 14A · Ref ZZBUF1');
  });

  it('falls back to airport codes and omits absent fields', () => {
    const item = makeItem({
      kind: 'booking',
      booking: {
        subtype: 'flight',
        provider: 'ZZ Airways',
        reference: '',
        address: '',
        cutoffs: [],
        flightNumber: '370',
        fromCode: 'LIM',
        toCode: 'CUZ',
      },
    });
    expect(nextCardFlightLine(item)).toBe('370 · LIM → CUZ');
  });

  it('is null for non flight stops', () => {
    expect(nextCardFlightLine(makeItem())).toBeNull();
    const stay = makeItem({
      kind: 'booking',
      booking: { subtype: 'hotel', provider: 'Inn', reference: 'H1', address: '', cutoffs: [] },
    });
    expect(nextCardFlightLine(stay)).toBeNull();
  });
});

describe('fix/next-card-untimed-title', () => {
  it('names the item in the destination line for an untimed item', () => {
    installFakeDocument();
    const item = makeItem({ title: 'Grand Palace', startMin: null, endMin: null });
    const container = new FakeElement('div');
    mountNextCard(container as unknown as HTMLElement, {
      next: item,
      leaveByMin: null,
      nowMin: 800,
    });
    const dest = byClass(container, 'next-card__destination');
    // The destination line must contain the item's title.
    expect(dest?.textContent).toContain('Grand Palace');
    // 'No set time' is carried as the secondary fact.
    expect(dest?.textContent).toContain('No set time');
    // The composed line is "Title · No set time".
    expect(dest?.textContent).toBe('Grand Palace · No set time');
  });

  it('carries No set time as secondary, not as the whole destination', () => {
    installFakeDocument();
    const item = makeItem({ title: 'Santo Domingo Convent', startMin: null, endMin: null });
    const container = new FakeElement('div');
    mountNextCard(container as unknown as HTMLElement, {
      next: item,
      leaveByMin: null,
      nowMin: 800,
    });
    const dest = byClass(container, 'next-card__destination');
    // Before the fix, the destination was just 'No set time' with no title.
    // After the fix, it must not be bare 'No set time'.
    expect(dest?.textContent).not.toBe('No set time');
    expect(dest?.textContent).toBe('Santo Domingo Convent · No set time');
  });

  it('leaves no leave-by or why line for an untimed item', () => {
    installFakeDocument();
    const item = makeItem({ title: 'Floating Market', startMin: null, endMin: null });
    const container = new FakeElement('div');
    mountNextCard(container as unknown as HTMLElement, {
      next: item,
      leaveByMin: null,
      nowMin: 800,
    });
    expect(byClass(container, 'next-card__leave-by')?.textContent).toBe('');
    expect(byClass(container, 'next-card__why')?.textContent).toBe('');
    expect(byClass(container, 'next-card__sub')?.textContent).toBe('');
  });

  it('still shows the action line for an untimed item', () => {
    installFakeDocument();
    const item = makeItem({ title: 'Gamarra Market', startMin: null, endMin: null });
    const container = new FakeElement('div');
    mountNextCard(container as unknown as HTMLElement, {
      next: item,
      leaveByMin: null,
      nowMin: 800,
    });
    const action = byClass(container, 'next-card__action');
    // The action line should say "Leave for" the place or the generic fallback.
    expect(action?.textContent).toContain('Leave for');
  });
});
