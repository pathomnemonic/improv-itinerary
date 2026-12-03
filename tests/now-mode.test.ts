import { describe, expect, it } from 'vitest';
import type { BookingDetails, Branch, Day, Item, Trip } from '../src/core/types';
import { buildNowView, suggestNowMode } from '../src/core/now-mode';

const trip: Trip = {
  id: 'trip_1',
  title: 'Fictional Iberia trip',
  startDate: '2027-04-10',
  endDate: '2027-04-11',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2027-01-01T00:00:00Z',
};

const day1: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-04-10', title: 'Lisbon', note: '' };
const day2: Day = { id: 'day_2', tripId: 'trip_1', date: '2027-04-11', title: 'Porto', note: '' };
const days = [day1, day2];

function booking(over: Partial<BookingDetails>): BookingDetails {
  return {
    subtype: 'other',
    provider: '',
    reference: '',
    address: '',
    cutoffs: [],
    ...over,
  };
}

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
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
    createdAtISO: '2027-01-01T00:00:00Z',
    ...over,
  };
}

// Local wall clock on day 1, so the derivation is timezone proof.
function at(hour: number, minute = 0): Date {
  return new Date(2027, 3, 10, hour, minute);
}

describe('suggestNowMode', () => {
  it('is rest when nothing is left today', () => {
    expect(suggestNowMode({ hasNextToday: false, nextRunning: false, leaveByMin: 600, nowMin: 500 })).toBe('rest');
  });
  it('is prepare before the leave by window, go inside it', () => {
    expect(suggestNowMode({ hasNextToday: true, nextRunning: false, leaveByMin: 600, nowMin: 599 })).toBe('prepare');
    expect(suggestNowMode({ hasNextToday: true, nextRunning: false, leaveByMin: 600, nowMin: 600 })).toBe('go');
    expect(suggestNowMode({ hasNextToday: true, nextRunning: false, leaveByMin: 600, nowMin: 650 })).toBe('go');
  });
  it('is prepare with no leave by before the start, go while running', () => {
    expect(suggestNowMode({ hasNextToday: true, nextRunning: false, leaveByMin: null, nowMin: 500 })).toBe('prepare');
    expect(suggestNowMode({ hasNextToday: true, nextRunning: true, leaveByMin: null, nowMin: 700 })).toBe('go');
  });
});

describe('buildNowView', () => {
  const train = item({
    id: 'item_train',
    kind: 'booking',
    title: 'Train to Porto',
    startMin: 660,
    endMin: 780,
    booking: booking({
      subtype: 'transport',
      provider: 'Fictional Rail',
      reference: 'FR-TEST-123',
      address: 'Praça Fictícia 1, Lisboa',
    }),
  });

  it('prepares before the leave by window, with countdowns to start and leave by', () => {
    const view = buildNowView({ trip, days, items: [train], now: at(9, 30), leaveByMin: 600 });
    expect(view.date).toBe('2027-04-10');
    expect(view.suggestedMode).toBe('prepare');
    expect(view.nextAnchor?.item.id).toBe('item_train');
    expect(view.nextAnchor?.minutesUntilStart).toBe(90);
    expect(view.nextAnchor?.minutesUntilLeaveBy).toBe(30);
    expect(view.nextAnchor?.bookingReference).toBe('FR-TEST-123');
    expect(view.nextAnchor?.address).toBe('Praça Fictícia 1, Lisboa');
    expect(view.anchorsLeftToday).toBe(1);
  });

  it('goes inside the travel window, up to the anchor', () => {
    const view = buildNowView({ trip, days, items: [train], now: at(10, 15), leaveByMin: 600 });
    expect(view.suggestedMode).toBe('go');
    expect(view.nextAnchor?.minutesUntilLeaveBy).toBe(-15);
  });

  it('also reads the leave by from a leaveby engine result', () => {
    const view = buildNowView({
      trip,
      days,
      items: [train],
      now: at(9, 0),
      leaveBy: {
        status: 'on-time',
        itemId: 'item_train',
        frame: 'local',
        bufferKind: 'station',
        bufferMin: 20,
        bufferSource: 'inferred',
        bufferProvenance: null,
        breakdown: {
          travelMin: 20,
          bufferMin: 20,
          bufferKind: 'station',
          profileName: 'station buffer',
          pacing: 'balanced',
        },
        travelMin: 20,
        leadMin: 40,
        leaveByMin: 620,
        leaveByUtc: null,
        minutesUntilLeave: 80,
        overrunMin: 0,
      },
    });
    expect(view.nextAnchor?.leaveByMin).toBe(620);
    expect(view.nextAnchor?.minutesUntilLeaveBy).toBe(80);
  });

  it('ignores a leave by result that belongs to a different item', () => {
    // Regression (cross review): a LeaveByResult carries its item id;
    // a result computed for another item must never become this
    // anchor's leave by countdown.
    const view = buildNowView({
      trip,
      days,
      items: [train],
      now: at(9, 0),
      leaveBy: {
        status: 'on-time',
        itemId: 'item_someone_else',
        frame: 'local',
        bufferKind: 'station',
        bufferMin: 20,
        bufferSource: 'inferred',
        bufferProvenance: null,
        breakdown: {
          travelMin: 20,
          bufferMin: 20,
          bufferKind: 'station',
          profileName: 'station buffer',
          pacing: 'balanced',
        },
        travelMin: 20,
        leadMin: 40,
        leaveByMin: 620,
        leaveByUtc: null,
        minutesUntilLeave: 80,
        overrunMin: 0,
      },
    });
    expect(view.nextAnchor?.leaveByMin).toBeNull();
    expect(view.nextAnchor?.minutesUntilLeaveBy).toBeNull();
  });

  it('rests after the day last anchor, and on a day with no anchors', () => {
    const after = buildNowView({ trip, days, items: [train], now: at(14, 0), leaveByMin: 600 });
    expect(after.suggestedMode).toBe('rest');
    expect(after.nextAnchor).toBeNull();
    const empty = buildNowView({ trip, days, items: [], now: at(9, 0) });
    expect(empty.suggestedMode).toBe('rest');
    expect(empty.nextAnchor).toBeNull();
  });

  it('rests when now is outside the trip days', () => {
    const view = buildNowView({ trip, days, items: [train], now: new Date(2027, 3, 15, 9, 0) });
    expect(view.date).toBeNull();
    expect(view.suggestedMode).toBe('rest');
  });

  it('skips done, dropped, and bench items, and counts a running anchor as next', () => {
    const done = item({ id: 'item_done', title: 'Done tour', startMin: 540, endMin: 600, status: 'done' });
    const dropped = item({ id: 'item_dropped', title: 'Dropped tour', startMin: 570, endMin: 630, status: 'dropped' });
    const benchItem = item({ id: 'item_bench', kind: 'bench', title: 'Bench idea', startMin: 580, endMin: 620 });
    const view = buildNowView({
      trip,
      days,
      items: [done, dropped, benchItem, train],
      now: at(11, 30),
    });
    expect(view.nextAnchor?.item.id).toBe('item_train');
    expect(view.nextAnchor?.minutesUntilStart).toBe(-30);
    expect(view.suggestedMode).toBe('go');
    expect(view.anchorsLeftToday).toBe(1);
  });

  it('carries a local script address verbatim, and never invents one', () => {
    const stay = item({
      id: 'item_stay_script',
      kind: 'booking',
      title: 'Fictional Guesthouse',
      startMin: 900,
      endMin: 960,
      booking: booking({
        subtype: 'hotel',
        provider: 'Fictional Stays',
        reference: 'FS-TEST-9',
        address: '๑๒๓ ถนนตัวอย่าง กรุงเทพฯ',
      }),
    });
    const view = buildNowView({ trip, days, items: [stay], now: at(12, 0) });
    expect(view.nextAnchor?.address).toBe('๑๒๓ ถนนตัวอย่าง กรุงเทพฯ');
    const bare = item({ id: 'item_bare', title: 'Museum', startMin: 900, endMin: 960 });
    const bareView = buildNowView({ trip, days, items: [bare], now: at(12, 0) });
    expect(bareView.nextAnchor?.address).toBeNull();
    expect(bareView.nextAnchor?.bookingReference).toBeNull();
  });

  it('takes the flight hint from the leg card content on the booking', () => {
    const flight = item({
      id: 'item_flight',
      kind: 'booking',
      title: 'Flight to Porto',
      startMin: 800,
      endMin: 900,
      booking: booking({
        subtype: 'flight',
        provider: 'Fictional Air',
        reference: 'FA-TEST-7',
        carrier: 'FA',
        carrierName: 'Fictional Air',
        flightNumber: '101',
        fromCity: 'Lisbon',
        fromCode: 'LIS',
        toCity: 'Porto',
        toCode: 'OPO',
        terminal: '2',
      }),
    });
    const view = buildNowView({ trip, days, items: [flight], now: at(12, 0) });
    expect(view.nextAnchor?.hint).toBe('Fictional Air 101 · Lisbon to Porto · Terminal 2');
  });

  it('takes the stay hint from labeled check in instructions, else the notes', () => {
    const stay = item({
      id: 'item_stay_hint',
      kind: 'booking',
      title: 'Fictional Hotel',
      notes: 'Near the fictional station. Check in instructions: Use the side door and ring the bell.',
      startMin: 900,
      endMin: 960,
      booking: booking({ subtype: 'hotel', reference: 'FH-TEST-1' }),
    });
    const view = buildNowView({ trip, days, items: [stay], now: at(12, 0) });
    expect(view.nextAnchor?.hint).toBe('Use the side door and ring the bell');
    const plain = item({ id: 'item_anchor_notes', title: 'Old town walk', notes: 'Meet by the fictional fountain.', startMin: 900, endMin: 960 });
    const plainView = buildNowView({ trip, days, items: [plain], now: at(12, 0) });
    expect(plainView.nextAnchor?.hint).toBe('Meet by the fictional fountain.');
    const silent = item({ id: 'item_silent', title: 'Quiet museum', startMin: 900, endMin: 960 });
    expect(buildNowView({ trip, days, items: [silent], now: at(12, 0) }).nextAnchor?.hint).toBeNull();
  });

  it('shows a balance due line only for a stay that carries a balance', () => {
    const stay = item({
      id: 'item_stay_balance',
      kind: 'booking',
      title: 'Fictional Hotel',
      startMin: 900,
      endMin: 960,
      booking: booking({
        subtype: 'hotel',
        reference: 'FH-TEST-2',
        balanceDueAmount: 38,
        balanceDueCurrency: 'eur',
      }),
    });
    const view = buildNowView({ trip, days, items: [stay], now: at(12, 0) });
    expect(view.nextAnchor?.balanceDueLine).toBe('38.00 EUR due at check in');
    const paid = item({
      id: 'item_stay_paid',
      kind: 'booking',
      title: 'Paid Hotel',
      startMin: 900,
      endMin: 960,
      booking: booking({ subtype: 'hotel', reference: 'FH-TEST-3' }),
    });
    expect(buildNowView({ trip, days, items: [paid], now: at(12, 0) }).nextAnchor?.balanceDueLine).toBeNull();
    // A balance recorded as exactly zero is a paid stay, not a due line.
    const zeroed = item({
      id: 'item_stay_zeroed',
      kind: 'booking',
      title: 'Zeroed Hotel',
      startMin: 900,
      endMin: 960,
      booking: booking({ subtype: 'hotel', reference: 'FH-TEST-5', balanceDueAmount: 0, balanceDueCurrency: 'eur' }),
    });
    expect(buildNowView({ trip, days, items: [zeroed], now: at(12, 0) }).nextAnchor?.balanceDueLine).toBeNull();
    // A non stay booking never gets a balance line.
    expect(buildNowView({ trip, days, items: [train], now: at(9, 0) }).nextAnchor?.balanceDueLine).toBeNull();
  });

  it('reports whether a Plan B exists for the anchor, from the trip bench', () => {
    const benchAlt = item({
      id: 'item_bench_alt',
      kind: 'bench',
      title: 'Ferry to Porto',
      booking: booking({ subtype: 'transport', provider: 'Fictional Ferries' }),
    });
    const withAlt = buildNowView({ trip, days, items: [train, benchAlt], now: at(9, 0), checks: [] });
    // A transport booking's Plan B is other transport: the bench item
    // carrying transport booking details counts.
    expect(withAlt.nextAnchor?.hasPlanB).toBe(true);
    const without = buildNowView({ trip, days, items: [train], now: at(9, 0), checks: [] });
    expect(without.nextAnchor?.hasPlanB).toBe(false);
    const anchor = item({ id: 'item_plain', title: 'Walk', startMin: 900, endMin: 960 });
    expect(buildNowView({ trip, days, items: [anchor], now: at(9, 0) }).nextAnchor?.hasPlanB).toBe(false);
  });

  describe('branch visibility (cross review finding 1)', () => {
    // Option B is chosen. An anchor on the unchosen option A sits at
    // 10:00, the chosen option B anchor at 11:40. Today hides the
    // option A anchor (derive.visibleUnderBranch); Now must too.
    const branch: Branch = {
      id: 'branch_1',
      tripId: 'trip_1',
      dayId: 'day_1',
      label: 'Morning plan',
      scope: 'day',
      options: [
        { id: 'opt_a', label: 'Option A' },
        { id: 'opt_b', label: 'Option B' },
      ],
      selectedOptionId: 'opt_b',
      createdBy: 'user_1',
    };
    const onA = item({
      id: 'item_on_a',
      title: 'Unchosen option A anchor',
      startMin: 600,
      endMin: 660,
      branchId: 'branch_1',
      branchOptionId: 'opt_a',
    });
    const onB = item({
      id: 'item_on_b',
      title: 'Chosen option B anchor',
      startMin: 700,
      endMin: 760,
      branchId: 'branch_1',
      branchOptionId: 'opt_b',
    });

    it('never picks an anchor on an unchosen branch option as the next anchor', () => {
      const view = buildNowView({
        trip,
        days,
        items: [onA, onB],
        branches: [branch],
        now: at(9, 0),
      });
      expect(view.nextAnchor?.item.id).toBe('item_on_b');
      expect(view.nextAnchor?.minutesUntilStart).toBe(160);
      expect(view.anchorsLeftToday).toBe(1);
    });

    it('shows every option while nothing is selected yet', () => {
      const undecided: Branch = { ...branch, selectedOptionId: null };
      const view = buildNowView({
        trip,
        days,
        items: [onA, onB],
        branches: [undecided],
        now: at(9, 0),
      });
      expect(view.nextAnchor?.item.id).toBe('item_on_a');
      expect(view.anchorsLeftToday).toBe(2);
    });

    it('the untimed fallback respects the same branch filter', () => {
      const untimedOnA = item({
        id: 'item_untimed_a',
        title: 'Untimed unchosen anchor',
        branchId: 'branch_1',
        branchOptionId: 'opt_a',
      });
      const hidden = buildNowView({
        trip,
        days,
        items: [untimedOnA],
        branches: [branch],
        now: at(9, 0),
      });
      expect(hidden.nextAnchor).toBeNull();
      expect(hidden.suggestedMode).toBe('rest');
      expect(hidden.anchorsLeftToday).toBe(0);
      // The same untimed anchor on the chosen option is the fallback.
      const untimedOnB = item({
        id: 'item_untimed_b',
        title: 'Untimed chosen anchor',
        branchId: 'branch_1',
        branchOptionId: 'opt_b',
      });
      const shown = buildNowView({
        trip,
        days,
        items: [untimedOnB],
        branches: [branch],
        now: at(9, 0),
      });
      expect(shown.nextAnchor?.item.id).toBe('item_untimed_b');
    });
  });

  it('falls back to an untimed booking when nothing timed remains', () => {
    const stay = item({
      id: 'item_stay_untimed',
      kind: 'booking',
      title: 'Untimed Stay',
      booking: booking({ subtype: 'hotel', reference: 'FH-TEST-4' }),
    });
    const view = buildNowView({ trip, days, items: [stay], now: at(9, 0), leaveByMin: 600 });
    expect(view.nextAnchor?.item.id).toBe('item_stay_untimed');
    expect(view.nextAnchor?.minutesUntilStart).toBeNull();
    expect(view.nextAnchor?.minutesUntilLeaveBy).toBeNull();
    expect(view.suggestedMode).toBe('prepare');
  });
});
