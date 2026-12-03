import { describe, expect, it } from 'vitest';
import type { Branch, Day, Item } from '../src/core/types';
import { planAlerts } from '../src/core/alerts';

// Alerts (vision gap 2). Fictional Lisbon day throughout, in the
// fixture style of tests/behind-schedule.test.ts. The core only
// plans: behind, leave by, and cutoff candidates in that order,
// deduped by stable keys, capped at 3.

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-05-10', title: 'Lisbon', note: '' };

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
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
    createdAtISO: '2025-05-01T00:00:00.000Z',
    ...over,
  };
}

function booking(over: Partial<Item> & Pick<Item, 'id' | 'title'>, cutoffs: { label: string; atISO: string }[] = []): Item {
  return item({
    kind: 'booking',
    booking: { subtype: 'transport', provider: 'CP', reference: 'TEST9', address: '', cutoffs },
    ...over,
  });
}

// Museum 10:00 to 11:00, gallery 12:00 to 1:10 PM, train 2:00 PM with
// boarding closing 1:20 PM. At 11:35 AM the museum is 35 minutes
// overrun and the train is at risk on its cutoff.
function mainFixture(): Item[] {
  return [
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 790, sortOrder: 2 }),
    booking(
      { id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 3 },
      [{ label: 'Boarding closes', atISO: '2025-05-10T13:20' }],
    ),
  ];
}

describe('planAlerts: behind', () => {
  it('fires with the summary and the at risk lines in the body', () => {
    const alerts = planAlerts({ day, items: mainFixture(), nowMin: 695 });
    const behind = alerts.find((a) => a.kind === 'behind');
    expect(behind).toBeDefined();
    expect(behind?.title).toBe('Running behind');
    expect(behind?.body).toContain(
      'The plan shows a possible overrun of 35 minutes: Museum was due to end at 11:00 AM and is not marked done.',
    );
    expect(behind?.body).toContain('Train to Porto');
    expect(behind?.body).toContain('Boarding closes');
    expect(behind?.why).toContain('Museum');
    expect(behind?.why).toContain('35 minutes behind');
    expect(behind?.atISO).toBeUndefined();
  });

  it('keeps a stable dedupeKey as the delay grows', () => {
    const at35 = planAlerts({ day, items: mainFixture(), nowMin: 695 }).find((a) => a.kind === 'behind');
    const at40 = planAlerts({ day, items: mainFixture(), nowMin: 700 }).find((a) => a.kind === 'behind');
    expect(at35?.dedupeKey).toBe('alert:behind:day_1:museum');
    expect(at40?.dedupeKey).toBe('alert:behind:day_1:museum');
    expect(at40?.id).toBe(at40?.dedupeKey);
  });

  it('fires on reflowable alone, with no booking at risk', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 790, sortOrder: 2 }),
    ];
    const alerts = planAlerts({ day, items, nowMin: 695 });
    // The behind candidate is the subject here. The gallery anchor
    // also earns a leave by candidate (anchors are leave by
    // candidates on the same terms as bookings; its 11:30 AM leave
    // by has just passed at 11:35 AM), which the bookings only rule
    // used to suppress.
    expect(alerts.map((a) => a.kind)).toEqual(['behind', 'leaveby']);
    expect(alerts[1].dedupeKey).toBe('alert:leaveby-late:2025-05-10:gallery');
  });

  it('does not fire when nothing is at risk and nothing is left to reflow', () => {
    const items = [
      booking({ id: 'dinner', title: 'Fado dinner', startMin: 1230, endMin: 1350, sortOrder: 1 }),
    ];
    // 15 minutes past the dinner's planned end, never marked done:
    // behind per the assessment, but it was the last thing today.
    expect(planAlerts({ day, items, nowMin: 1365 })).toEqual([]);
  });

  it('does not fire when the traveler is not behind', () => {
    const alerts = planAlerts({ day, items: mainFixture(), nowMin: 630 });
    expect(alerts.find((a) => a.kind === 'behind')).toBeUndefined();
  });
});

describe('planAlerts: leave by', () => {
  function trainOnly(): Item[] {
    return [booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 1 })];
  }

  it('schedules a candidate at the exact leave by minute', () => {
    const alerts = planAlerts({ day, items: trainOnly(), nowMin: 600 });
    expect(alerts).toHaveLength(1);
    const lb = alerts[0];
    expect(lb.kind).toBe('leaveby');
    // 2:00 PM start minus the default 30 minute buffer is 1:30 PM.
    expect(lb.atISO).toBe('2025-05-10T13:30:00');
    expect(lb.body).toBe('Leave by 1:30 PM for Train to Porto.');
    expect(lb.dedupeKey).toBe('alert:leaveby:2025-05-10:train');
  });

  it('honors the booking’s own buffer and a caller default', () => {
    const own = [
      booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 1, leaveByBufferMin: 60 }),
    ];
    expect(planAlerts({ day, items: own, nowMin: 600 })[0].atISO).toBe('2025-05-10T13:00:00');
    expect(planAlerts({ day, items: trainOnly(), nowMin: 600, defaultLeaveBufferMin: 45 })[0].atISO).toBe(
      '2025-05-10T13:15:00',
    );
  });

  it('takes only the earliest upcoming booking', () => {
    const items = [
      booking({ id: 'late', title: 'Late ferry', startMin: 1080, endMin: 1140, sortOrder: 2 }),
      booking({ id: 'early', title: 'Early train', startMin: 840, endMin: 930, sortOrder: 1 }),
    ];
    const alerts = planAlerts({ day, items, nowMin: 600 });
    expect(alerts.filter((a) => a.kind === 'leaveby')).toHaveLength(1);
    expect(alerts[0].dedupeKey).toBe('alert:leaveby:2025-05-10:early');
  });

  it('is immediate once the leave by minute has passed but the booking has not started', () => {
    const alerts = planAlerts({ day, items: trainOnly(), nowMin: 820 });
    expect(alerts).toHaveLength(1);
    const lb = alerts[0];
    expect(lb.kind).toBe('leaveby');
    expect(lb.atISO).toBeUndefined();
    expect(lb.body).toContain('Leave now for Train to Porto');
    expect(lb.dedupeKey).toBe('alert:leaveby-late:2025-05-10:train');
  });

  it('produces nothing once the booking has started', () => {
    expect(planAlerts({ day, items: trainOnly(), nowMin: 850 })).toEqual([]);
  });
});

describe('planAlerts: cutoffs', () => {
  function cutoffFixture(): Item[] {
    return [
      booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 1 }, [
        { label: 'Boarding closes', atISO: '2025-05-10T13:20' },
      ]),
    ];
  }

  it('fires inside the window with the JIT identity, alert prefixed', () => {
    const alerts = planAlerts({ day, items: cutoffFixture(), nowMin: 720 });
    const cutoff = alerts.find((a) => a.kind === 'cutoff');
    expect(cutoff).toBeDefined();
    expect(cutoff?.dedupeKey).toBe('alert:time:train:Boarding closes:2025-05-10T13:20');
    expect(cutoff?.title).toBe('Boarding closes');
    expect(cutoff?.body).toContain('Train to Porto');
    expect(cutoff?.why).toContain('in 80 minutes');
    expect(cutoff?.atISO).toBeUndefined();
  });

  it('does not fire outside the window', () => {
    const alerts = planAlerts({ day, items: cutoffFixture(), nowMin: 600 });
    expect(alerts.find((a) => a.kind === 'cutoff')).toBeUndefined();
  });

  it('does not fire once the cutoff has passed', () => {
    const alerts = planAlerts({ day, items: cutoffFixture(), nowMin: 810 });
    expect(alerts.find((a) => a.kind === 'cutoff')).toBeUndefined();
  });

  it('counts a date only cutoff on the day as the end of its day', () => {
    const items = [
      booking({ id: 'train', title: 'Night train', startMin: 1435, endMin: 1495, sortOrder: 1 }, [
        { label: 'Check in closes', atISO: '2025-05-10' },
      ]),
    ];
    const alerts = planAlerts({ day, items, nowMin: 1400 });
    const cutoff = alerts.find((a) => a.kind === 'cutoff');
    expect(cutoff).toBeDefined();
    expect(cutoff?.body).toContain('at the end of today');
  });

  it('ignores cutoffs dated on another day', () => {
    const items = [
      booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 1 }, [
        { label: 'Boarding closes', atISO: '2025-05-11T13:20' },
      ]),
    ];
    const alerts = planAlerts({ day, items, nowMin: 720 });
    expect(alerts.find((a) => a.kind === 'cutoff')).toBeUndefined();
  });
});

describe('planAlerts: branch visibility', () => {
  // A weather fork on the day: the dry option was picked, the wet
  // option was not.
  function weatherBranch(over: Partial<Branch> = {}): Branch {
    return {
      id: 'branch_1',
      tripId: 'trip_1',
      dayId: 'day_1',
      label: 'Weather fork',
      scope: 'day',
      options: [
        { id: 'dry', label: 'Dry day' },
        { id: 'wet', label: 'Wet day' },
      ],
      selectedOptionId: 'dry',
      createdBy: 'user_1',
      ...over,
    };
  }

  function wetTrain(): Item[] {
    return [
      booking(
        {
          id: 'wet-train',
          title: 'Wet day train',
          startMin: 840,
          endMin: 930,
          sortOrder: 1,
          branchId: 'branch_1',
          branchOptionId: 'wet',
        },
        [{ label: 'Boarding closes', atISO: '2025-05-10T13:20' }],
      ),
    ];
  }

  it('earns no leave by or cutoff alert for a booking on the unchosen pivot option', () => {
    // At noon the train's cutoff is 80 minutes out and its leave by
    // (1:30 PM) is ahead, so without branch filtering this booking
    // earns both a leaveby and a cutoff alert.
    expect(planAlerts({ day, items: wetTrain(), nowMin: 720 }).map((a) => a.kind)).toEqual([
      'leaveby',
      'cutoff',
    ]);
    expect(planAlerts({ day, items: wetTrain(), nowMin: 720, branches: [weatherBranch()] })).toEqual([]);
  });

  it('still alerts for a booking on the chosen option, and for every option while undecided', () => {
    const chosen = wetTrain().map((i) => ({ ...i, branchOptionId: 'dry' }));
    expect(
      planAlerts({ day, items: chosen, nowMin: 720, branches: [weatherBranch()] }).map((a) => a.kind),
    ).toEqual(['leaveby', 'cutoff']);
    expect(
      planAlerts({
        day,
        items: wetTrain(),
        nowMin: 720,
        branches: [weatherBranch({ selectedOptionId: null })],
      }).map((a) => a.kind),
    ).toEqual(['leaveby', 'cutoff']);
  });

  it('earns no leave by for an anchor on the unchosen pivot option', () => {
    const items = [
      item({
        id: 'wet-tour',
        kind: 'anchor',
        title: 'Wet day tour',
        startMin: 700,
        endMin: 790,
        sortOrder: 1,
        branchId: 'branch_1',
        branchOptionId: 'wet',
      }),
    ];
    expect(planAlerts({ day, items, nowMin: 600, branches: [weatherBranch()] })).toEqual([]);
  });
});

describe('planAlerts: leave by for anchors', () => {
  it('fires for an anchor earlier than the next booking, naming the anchor', () => {
    const items = [
      item({ id: 'tour', kind: 'anchor', title: 'Old town walking tour', startMin: 700, endMin: 790, sortOrder: 1 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 2 }),
    ];
    const alerts = planAlerts({ day, items, nowMin: 600 });
    expect(alerts.filter((a) => a.kind === 'leaveby')).toHaveLength(1);
    const lb = alerts.find((a) => a.kind === 'leaveby');
    expect(lb?.dedupeKey).toBe('alert:leaveby:2025-05-10:tour');
    // 11:40 AM start minus the default 30 minute buffer is 11:10 AM.
    expect(lb?.atISO).toBe('2025-05-10T11:10:00');
    expect(lb?.body).toBe('Leave by 11:10 AM for Old town walking tour.');
  });

  it('fires for an anchor on its own, and goes immediate once its leave by passes', () => {
    const items = [
      item({ id: 'tour', kind: 'anchor', title: 'Old town walking tour', startMin: 700, endMin: 790, sortOrder: 1 }),
    ];
    const scheduled = planAlerts({ day, items, nowMin: 600 });
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].kind).toBe('leaveby');
    const late = planAlerts({ day, items, nowMin: 680 });
    expect(late).toHaveLength(1);
    expect(late[0].dedupeKey).toBe('alert:leaveby-late:2025-05-10:tour');
    expect(late[0].body).toContain('Leave now for Old town walking tour');
    expect(late[0].atISO).toBeUndefined();
  });
});

describe('planAlerts: dedupe, order, cap, purity', () => {
  it('suppresses candidates whose dedupeKey was already sent', () => {
    const items = [booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 1 })];
    const key = 'alert:leaveby:2025-05-10:train';
    expect(planAlerts({ day, items, nowMin: 600, sentKeys: [key] })).toEqual([]);
    expect(planAlerts({ day, items, nowMin: 600, sentKeys: new Set([key]) })).toEqual([]);
  });

  it('orders behind, leaveby, cutoff and caps at 3, soonest cutoff first', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 720, endMin: 790, sortOrder: 2 }),
      booking({ id: 'train', title: 'Train to Porto', startMin: 840, endMin: 930, sortOrder: 3 }, [
        { label: 'Boarding closes', atISO: '2025-05-10T13:20' },
        { label: 'Check in closes', atISO: '2025-05-10T13:00' },
      ]),
    ];
    const alerts = planAlerts({ day, items, nowMin: 695 });
    expect(alerts).toHaveLength(3);
    expect(alerts.map((a) => a.kind)).toEqual(['behind', 'leaveby', 'cutoff']);
    // Both cutoffs are in the window; the cap keeps the soonest.
    expect(alerts[2].dedupeKey).toBe('alert:time:train:Check in closes:2025-05-10T13:00');
  });

  it('a sent key does not consume a cap slot', () => {
    const alerts = planAlerts({
      day,
      items: mainFixture(),
      nowMin: 695,
      sentKeys: ['alert:behind:day_1:museum'],
    });
    expect(alerts.map((a) => a.kind)).toEqual(['leaveby', 'cutoff']);
  });

  it('does not mutate its input and is deterministic', () => {
    const items = mainFixture();
    const before = JSON.parse(JSON.stringify(items));
    const first = planAlerts({ day, items, nowMin: 695 });
    const second = planAlerts({ day, items, nowMin: 695 });
    expect(items).toEqual(before);
    expect(second).toEqual(first);
  });
});
