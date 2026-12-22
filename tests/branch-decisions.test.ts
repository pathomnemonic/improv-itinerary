import { describe, expect, it } from 'vitest';
import {
  branchDecisionFor,
  firstBranchPrompt,
  freshUnresolvedBranch,
  unresolvedBranchDecisions,
} from '../src/core/branch-decisions';
import { branchRestoredItems, flaggedBookingsNotice, resolveBranch } from '../src/core/branches';
import { buildTomorrowPack, packSummary } from '../src/core/tomorrow-pack';
import type { Branch, Day, Item } from '../src/core/types';
import { mount as mountTomorrowPack } from '../src/ui/tomorrow-pack';
import { layoutTrack, mount as mountJourney } from '../src/ui/journey';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// All data fictional.

const TRIP = 'trip_1';
const DAY = 'day_1';

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind'>): Item {
  return {
    tripId: TRIP,
    dayId: DAY,
    title: over.id,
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
    createdBy: 'u1',
    visibility: 'private',
    createdAtISO: '2025-01-01T00:00:00.000Z',
    ...over,
  };
}

const day: Day = { id: DAY, tripId: TRIP, date: '2025-05-10', title: 'Lisbon', note: '' };

function branch(over: Partial<Branch> = {}): Branch {
  return {
    id: 'br_1',
    tripId: TRIP,
    dayId: DAY,
    label: 'Evening plan',
    scope: 'evening',
    options: [
      { id: 'opt_a', label: 'Harbor walk' },
      { id: 'opt_b', label: 'Old town supper' },
    ],
    selectedOptionId: null,
    createdBy: 'u1',
    ...over,
  };
}

describe('decide by derivation', () => {
  it('uses the earliest start among the branch members, not the day start', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', startMin: 480, endMin: 600, sortOrder: 1 }),
      item({ id: 'a1', kind: 'anchor', startMin: 1140, endMin: 1200, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_a' }),
      item({ id: 'b1', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 3, branchId: 'br_1', branchOptionId: 'opt_b' }),
    ];
    const d = branchDecisionFor(day, branch(), items)!;
    expect(d.decideByMin).toBe(1080);
    expect(d.decideByLabel).toBe('6:00 PM');
  });

  it('falls back to the first timed item of the day when no member is timed', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', startMin: 570, endMin: 660, sortOrder: 1 }),
      item({ id: 'a1', kind: 'bench', durationMin: 60, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_a' }),
      item({ id: 'b1', kind: 'bench', durationMin: 45, sortOrder: 3, branchId: 'br_1', branchOptionId: 'opt_b' }),
    ];
    const d = branchDecisionFor(day, branch(), items)!;
    expect(d.decideByMin).toBe(570);
    expect(d.decideByLabel).toBe('9:30 AM');
  });

  it('is null when nothing on the day is timed', () => {
    const items = [
      item({ id: 'a1', kind: 'bench', durationMin: 60, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
      item({ id: 'b1', kind: 'bench', durationMin: 45, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_b' }),
    ];
    const d = branchDecisionFor(day, branch(), items)!;
    expect(d.decideByMin).toBeNull();
    expect(d.decideByLabel).toBeNull();
  });
});

describe('decide by respects member booking cutoffs', () => {
  const bookingItem = (over: Partial<Item>): Item =>
    item({
      id: 'b_book',
      kind: 'booking',
      title: 'Evening boat booking',
      startMin: 1140, // 7:00 PM on the branch day
      endMin: 1260,
      sortOrder: 2,
      branchId: 'br_1',
      branchOptionId: 'opt_b',
      booking: {
        subtype: 'tour',
        provider: 'Harbor Tours',
        reference: 'HT-9',
        address: '',
        cutoffs: [],
      },
      ...over,
    });
  const other = item({
    id: 'a1',
    kind: 'anchor',
    startMin: 1200,
    endMin: 1260,
    sortOrder: 1,
    branchId: 'br_1',
    branchOptionId: 'opt_a',
  });

  it('uses a cancellation deadline the evening before, labeled with its date, marked overdue', () => {
    const bk = bookingItem({});
    bk.booking!.cancellationDeadlineISO = '2025-05-09T18:00';
    const d = branchDecisionFor(day, branch(), [other, bk])!;
    expect(d.decideByLabel).toBe('Fri, May 9, 6:00 PM');
    expect(d.decideByLabel).not.toBe('7:00 PM');
    expect((d as { decideByDateISO?: string | null }).decideByDateISO).toBe('2025-05-09');
    expect((d as { decideByOverdue?: boolean }).decideByOverdue).toBe(true);
    expect(d.decideByMin).toBe(1080);
  });

  it('uses a check in cutoff instant in booking cutoffs the evening before', () => {
    const bk = bookingItem({});
    bk.booking!.cutoffs = [{ label: 'Check in closes', atISO: '2025-05-09T20:30' }];
    const d = branchDecisionFor(day, branch(), [other, bk])!;
    expect(d.decideByLabel).toBe('Fri, May 9, 8:30 PM');
    expect((d as { decideByOverdue?: boolean }).decideByOverdue).toBe(true);
  });

  it('treats a date only cancellation deadline as the end of that date, labeled by date', () => {
    const bk = bookingItem({});
    bk.booking!.cancellationDeadlineISO = '2025-05-09';
    const d = branchDecisionFor(day, branch(), [other, bk])!;
    expect(d.decideByLabel).toBe('Fri, May 9');
    expect((d as { decideByDateISO?: string | null }).decideByDateISO).toBe('2025-05-09');
    expect((d as { decideByOverdue?: boolean }).decideByOverdue).toBe(true);
  });

  it('a cutoff after every start changes nothing', () => {
    const bk = bookingItem({});
    bk.booking!.cancellationDeadlineISO = '2025-05-10T21:00';
    bk.booking!.cutoffs = [{ label: 'Cancellation', atISO: '2025-05-11T09:00' }];
    const d = branchDecisionFor(day, branch(), [other, bk])!;
    expect(d.decideByLabel).toBe('7:00 PM');
    expect((d as { decideByDateISO?: string | null }).decideByDateISO).toBe('2025-05-10');
    expect((d as { decideByOverdue?: boolean }).decideByOverdue).toBe(false);
  });

  it('an on day cutoff earlier than every start wins, as a plain time, not overdue', () => {
    const bk = bookingItem({});
    bk.booking!.cutoffs = [{ label: 'Cancellation', atISO: '2025-05-10T15:00' }];
    const d = branchDecisionFor(day, branch(), [other, bk])!;
    expect(d.decideByLabel).toBe('3:00 PM');
    expect((d as { decideByOverdue?: boolean }).decideByOverdue).toBe(false);
  });
});

describe('flagged bookings notice (pack resolve surfacing)', () => {
  it('is null when nothing was flagged, and names each flagged booking otherwise', () => {
    expect(flaggedBookingsNotice([])).toBeNull();
    const notice = flaggedBookingsNotice([
      {
        itemId: 'bk1',
        optionId: 'opt_b',
        title: 'Sunset boat tour',
        subtype: 'tour',
        cutoffs: [],
        reason: 'kept',
      },
      {
        itemId: 'bk2',
        optionId: 'opt_b',
        title: 'Harbor hotel',
        subtype: 'hotel',
        cutoffs: [],
        reason: 'kept',
      },
    ])!;
    expect(notice).toContain('Sunset boat tour');
    expect(notice).toContain('Harbor hotel');
    expect(notice.toLowerCase()).toContain('cancelling or reassigning');
  });

  it('composes from a real resolution whose losing side holds a booking', () => {
    const items = [
      item({ id: 'a1', kind: 'anchor', startMin: 1080, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
      item({
        id: 'b_boat',
        kind: 'booking',
        title: 'Sunset boat tour',
        startMin: 1140,
        sortOrder: 2,
        branchId: 'br_1',
        branchOptionId: 'opt_b',
        booking: { subtype: 'tour', provider: 'Harbor Tours', reference: 'HT-1', address: '', cutoffs: [] },
      }),
    ];
    const res = resolveBranch(branch(), 'opt_a', items, []);
    expect(flaggedBookingsNotice(res.flaggedBookings)).toContain('Sunset boat tour');
  });
});

describe('fresh branch guard for pack resolve clicks', () => {
  it('returns the fresh branch when it is still unresolved', () => {
    expect(freshUnresolvedBranch([branch()], 'br_1')?.id).toBe('br_1');
  });

  it('no ops when the fresh copy already carries a selection, even if a stale captured copy does not', () => {
    const stale = branch();
    const fresh = branch({ selectedOptionId: 'opt_a' });
    expect(stale.selectedOptionId).toBeNull();
    expect(freshUnresolvedBranch([fresh], 'br_1')).toBeNull();
  });

  it('no ops when the branch is gone', () => {
    expect(freshUnresolvedBranch([], 'br_1')).toBeNull();
  });
});

describe('unresolvedBranchDecisions', () => {
  it('lists only unresolved branches on the day, with members per option', () => {
    const items = [
      item({ id: 'a1', kind: 'anchor', title: 'Harbor promenade', startMin: 1080, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
      item({ id: 'b1', kind: 'anchor', title: 'Supper at Rosa', startMin: 1140, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_b' }),
      item({ id: 'gone', kind: 'anchor', title: 'Dropped idea', status: 'dropped', sortOrder: 3, branchId: 'br_1', branchOptionId: 'opt_b' }),
    ];
    const resolved = branch({ id: 'br_done', label: 'Morning', selectedOptionId: 'opt_a' });
    const decisions = unresolvedBranchDecisions(day, items, [branch(), resolved]);
    expect(decisions.map((d) => d.branchId)).toEqual(['br_1']);
    const byOption = new Map(decisions[0].options.map((o) => [o.optionId, o.members.map((m) => m.id)]));
    expect(byOption.get('opt_a')).toEqual(['a1']);
    expect(byOption.get('opt_b')).toEqual(['b1']);
    expect(branchDecisionFor(day, resolved, items)).toBeNull();
  });
});

describe('suggested option', () => {
  it('suggests the option holding the booking, because bookings cannot move', () => {
    const items = [
      item({ id: 'a1', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
      item({
        id: 'b_boat',
        kind: 'booking',
        title: 'Sunset boat tour',
        startMin: 1140,
        endMin: 1260,
        sortOrder: 2,
        branchId: 'br_1',
        branchOptionId: 'opt_b',
        booking: { subtype: 'tour', provider: 'Harbor Tours', reference: 'HT-1', address: '', cutoffs: [] },
      }),
    ];
    const d = branchDecisionFor(day, branch(), items)!;
    expect(d.suggestion?.optionId).toBe('opt_b');
    expect(d.suggestion?.reason).toContain('Sunset boat tour');
    expect(d.suggestion?.reason).toContain('bookings cannot move');
  });

  it('suggests the option that leaves the day without a squeeze', () => {
    const crowded: Item[] = [];
    for (let i = 0; i < 6; i++) {
      crowded.push(
        item({
          id: 'b' + i,
          kind: 'anchor',
          startMin: 600 + i * 40,
          endMin: 630 + i * 40,
          sortOrder: 10 + i,
          branchId: 'br_1',
          branchOptionId: 'opt_b',
        }),
      );
    }
    const items = [
      item({ id: 'base', kind: 'anchor', startMin: 480, endMin: 540, sortOrder: 1 }),
      item({ id: 'a1', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_a' }),
      ...crowded,
    ];
    const d = branchDecisionFor(day, branch(), items)!;
    expect(d.suggestion?.optionId).toBe('opt_a');
    expect(d.suggestion?.reason).toContain('without a squeeze');
    expect(d.suggestion?.reason).toContain('Old town supper');
  });

  it('is null when no factual signal decides it', () => {
    const items = [
      item({ id: 'a1', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
      item({ id: 'b1', kind: 'anchor', startMin: 1080, endMin: 1140, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_b' }),
    ];
    expect(branchDecisionFor(day, branch(), items)!.suggestion).toBeNull();
  });

  it('is null when both options hold a booking and neither squeezes', () => {
    const bookingFor = (id: string, optionId: string, sortOrder: number): Item =>
      item({
        id,
        kind: 'booking',
        startMin: 1080,
        endMin: 1140,
        sortOrder,
        branchId: 'br_1',
        branchOptionId: optionId,
        booking: { subtype: 'tour', provider: 'Harbor Tours', reference: id, address: '', cutoffs: [] },
      });
    const items = [bookingFor('bk_a', 'opt_a', 1), bookingFor('bk_b', 'opt_b', 2)];
    expect(branchDecisionFor(day, branch(), items)!.suggestion).toBeNull();
  });
});

describe('squeeze suggestion reads the other branches selections (round 2 item 22)', () => {
  // First branch: opt_a carries two timed anchors, opt_b one. Second
  // branch: opt_x carries four timed anchors, opt_y one. While the
  // second branch is unresolved every one of its options shows, so
  // the day under opt_a carries 2 + 4 + 1 = 7 timed items (a squeeze)
  // while opt_b carries 1 + 4 + 1 = 6 (no squeeze): a squeeze
  // suggestion for opt_b. Once the second branch is resolved to
  // opt_y, the day carries 3 timed items under opt_a and 2 under
  // opt_b, neither squeezes, and there is no suggestion to make.
  const first = (): Branch =>
    branch({
      options: [
        { id: 'opt_a', label: 'Long harbor day' },
        { id: 'opt_b', label: 'Short harbor stop' },
      ],
    });
  const second = (selectedOptionId: string | null): Branch =>
    branch({
      id: 'br_2',
      label: 'Evening market plan',
      options: [
        { id: 'opt_x', label: 'Market marathon' },
        { id: 'opt_y', label: 'One market stop' },
      ],
      selectedOptionId,
    });
  const items: Item[] = [
    item({ id: 'a1', kind: 'anchor', startMin: 600, endMin: 630, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
    item({ id: 'a2', kind: 'anchor', startMin: 640, endMin: 670, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_a' }),
    item({ id: 'b1', kind: 'anchor', startMin: 600, endMin: 630, sortOrder: 3, branchId: 'br_1', branchOptionId: 'opt_b' }),
    item({ id: 'x1', kind: 'anchor', startMin: 1080, endMin: 1110, sortOrder: 4, branchId: 'br_2', branchOptionId: 'opt_x' }),
    item({ id: 'x2', kind: 'anchor', startMin: 1120, endMin: 1150, sortOrder: 5, branchId: 'br_2', branchOptionId: 'opt_x' }),
    item({ id: 'x3', kind: 'anchor', startMin: 1160, endMin: 1190, sortOrder: 6, branchId: 'br_2', branchOptionId: 'opt_x' }),
    item({ id: 'x4', kind: 'anchor', startMin: 1200, endMin: 1230, sortOrder: 7, branchId: 'br_2', branchOptionId: 'opt_x' }),
    item({ id: 'y1', kind: 'anchor', startMin: 1080, endMin: 1110, sortOrder: 8, branchId: 'br_2', branchOptionId: 'opt_y' }),
  ];

  it('yields the squeeze suggestion while the second branch is unresolved', () => {
    const d = branchDecisionFor(day, first(), items, [first(), second(null)])!;
    expect(d.suggestion?.optionId).toBe('opt_b');
    expect(d.suggestion?.reason).toContain('without a squeeze');
    expect(d.suggestion?.reason).toContain('Long harbor day');
  });

  it('yields no squeeze suggestion when the second branch is resolved to the option that unsqueezes the day', () => {
    const d = branchDecisionFor(day, first(), items, [first(), second('opt_y')])!;
    expect(d.suggestion).toBeNull();
  });

  it('threads the selections through unresolvedBranchDecisions', () => {
    const unresolved = unresolvedBranchDecisions(day, items, [first(), second(null)]);
    expect(unresolved.find((d) => d.branchId === 'br_1')?.suggestion?.optionId).toBe('opt_b');
    const resolved = unresolvedBranchDecisions(day, items, [first(), second('opt_y')]);
    expect(resolved.map((d) => d.branchId)).toEqual(['br_1']);
    expect(resolved[0].suggestion).toBeNull();
  });

  it('threads the selections through firstBranchPrompt', () => {
    const now = { dateISO: '2025-05-09', min: 1200 };
    const unresolved = firstBranchPrompt(day, [first(), second(null)], items, now)!;
    expect(unresolved.branchId).toBe('br_1');
    expect(unresolved.decision?.suggestion?.optionId).toBe('opt_b');
    const resolved = firstBranchPrompt(day, [first(), second('opt_y')], items, now)!;
    expect(resolved.branchId).toBe('br_1');
    expect(resolved.decision?.suggestion).toBeNull();
  });

  it('without the day branches, the suggestion is the unresolved reading, as before', () => {
    const d = branchDecisionFor(day, first(), items)!;
    expect(d.suggestion?.optionId).toBe('opt_b');
  });
});

describe('tomorrow pack surfacing', () => {
  const items = [
    item({ id: 'a1', kind: 'anchor', title: 'Harbor promenade', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
    item({
      id: 'b_boat',
      kind: 'booking',
      title: 'Sunset boat tour',
      startMin: 1140,
      endMin: 1260,
      sortOrder: 2,
      branchId: 'br_1',
      branchOptionId: 'opt_b',
      booking: { subtype: 'tour', provider: 'Harbor Tours', reference: 'HT-1', address: '', cutoffs: [] },
    }),
    item({ id: 'b2', kind: 'anchor', title: 'Supper at Rosa', startMin: 1260, endMin: 1350, sortOrder: 3, branchId: 'br_1', branchOptionId: 'opt_b' }),
  ];

  it('carries the decisions when branches are supplied, none when resolved or absent', () => {
    const pack = buildTomorrowPack({ day, items, checks: [], documentIds: [], branches: [branch()] });
    expect(pack.branchDecisions).toHaveLength(1);
    expect(pack.branchDecisions[0].decideByLabel).toBe('6:00 PM');
    expect(pack.branchDecisions[0].suggestion?.optionId).toBe('opt_b');
    const resolvedPack = buildTomorrowPack({
      day,
      items,
      checks: [],
      documentIds: [],
      branches: [branch({ selectedOptionId: 'opt_a' })],
    });
    expect(resolvedPack.branchDecisions).toEqual([]);
    const noBranches = buildTomorrowPack({ day, items, checks: [], documentIds: [] });
    expect(noBranches.branchDecisions).toEqual([]);
  });

  it('lists the decision with decide by and suggestion, and Resolve calls the handler', () => {
    installFakeDocument();
    const pack = buildTomorrowPack({ day, items, checks: [], documentIds: [], branches: [branch()] });
    const calls: [string, string][] = [];
    const container = new FakeElement('div');
    const handle = mountTomorrowPack(container as unknown as HTMLElement, {
      pack,
      summary: packSummary(pack),
      onResolveBranch: (branchId, optionId) => calls.push([branchId, optionId]),
    });
    expect(container.textContent).toContain('Decide for tomorrow');
    expect(container.textContent).toContain('Evening plan');
    expect(container.textContent).toContain('Decide by 6:00 PM');
    expect(container.textContent).toContain('Suggested: Old town supper');
    expect(container.textContent).toContain('bookings cannot move');
    expect(container.textContent).toContain('Commits you to: Harbor promenade');
    expect(container.textContent).toContain('Commits you to: Sunset boat tour, Supper at Rosa');
    const buttons = findAll(container, 'button');
    const resolveB = buttons.find((b) => b.textContent.includes('Resolve: go with Old town supper'))!;
    expect(resolveB).toBeDefined();
    resolveB.dispatch('click', {});
    expect(calls).toEqual([['br_1', 'opt_b']]);
    handle.destroy();
  });

  it('states the settle consequence beside the Resolve actions, before the tap', () => {
    installFakeDocument();
    const pack = buildTomorrowPack({ day, items, checks: [], documentIds: [], branches: [branch()] });
    const container = new FakeElement('div');
    const handle = mountTomorrowPack(container as unknown as HTMLElement, {
      pack,
      summary: packSummary(pack),
      onResolveBranch: () => undefined,
    });
    expect(container.textContent).toContain('settles the choice');
    expect(container.textContent).toContain("other option's ideas move to Ideas");
    expect(container.textContent).toContain('booking on the losing side stays and is flagged');
    handle.destroy();
  });

  it('renders a flagged bookings notice in the pack area when the shell passes one', () => {
    installFakeDocument();
    const pack = buildTomorrowPack({ day, items, checks: [], documentIds: [], branches: [branch()] });
    const container = new FakeElement('div');
    const handle = mountTomorrowPack(container as unknown as HTMLElement, {
      pack,
      summary: packSummary(pack),
      flaggedNotice:
        'Booking "Sunset boat tour" was kept and flagged: it needs cancelling or reassigning.',
      onResolveBranch: () => undefined,
    });
    expect(container.textContent).toContain('Sunset boat tour');
    expect(container.textContent).toContain('cancelling or reassigning');
    handle.destroy();
  });

  it('renders an overdue decide by plainly, with its date', () => {
    installFakeDocument();
    const cutoffItems = [
      item({ id: 'a1', kind: 'anchor', title: 'Harbor promenade', startMin: 1200, endMin: 1260, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
      item({
        id: 'b_book',
        kind: 'booking',
        title: 'Evening boat booking',
        startMin: 1140,
        endMin: 1260,
        sortOrder: 2,
        branchId: 'br_1',
        branchOptionId: 'opt_b',
        booking: {
          subtype: 'tour',
          provider: 'Harbor Tours',
          reference: 'HT-9',
          address: '',
          cutoffs: [],
          cancellationDeadlineISO: '2025-05-09T18:00',
        },
      }),
    ];
    const pack = buildTomorrowPack({ day, items: cutoffItems, checks: [], documentIds: [], branches: [branch()] });
    const container = new FakeElement('div');
    const handle = mountTomorrowPack(container as unknown as HTMLElement, {
      pack,
      summary: packSummary(pack),
      onResolveBranch: () => undefined,
    });
    expect(container.textContent).toContain('Decide by Fri, May 9, 6:00 PM');
    expect(container.textContent.toLowerCase()).toContain('overdue');
    handle.destroy();
  });

  it('resolving the suggested option demotes the losing anchor and never the booking', () => {
    const pack = buildTomorrowPack({ day, items, checks: [], documentIds: [], branches: [branch()] });
    const decision = pack.branchDecisions[0];
    const res = resolveBranch(branch(), decision.suggestion!.optionId, items, [], {
      atISO: '2025-05-09T20:00:00.000Z',
    });
    expect(res.branchPatch.changes.selectedOptionId).toBe('opt_b');
    // The losing option's anchor is demoted to the bench.
    expect(res.itemPatches.map((p) => p.itemId)).toEqual(['a1']);
    expect(res.itemPatches[0].changes).toMatchObject({ kind: 'bench', branchId: null });
    expect(res.flaggedBookings).toEqual([]);
    // Resolving the other way keeps the booking and flags it instead.
    const other = resolveBranch(branch(), 'opt_a', items, [], {
      atISO: '2025-05-09T20:00:00.000Z',
    });
    expect(other.itemPatches.map((p) => p.itemId)).toEqual(['b2']);
    expect(other.flaggedBookings.map((f) => f.itemId)).toEqual(['b_boat']);
  });
it('commits line says "nothing timed or booked" only when an option has zero members', () => {
  installFakeDocument();
  const emptyBranch = branch({
    options: [
      { id: 'opt_a', label: 'Harbor walk' },
      { id: 'opt_b', label: 'Old town supper' },
    ],
  });
  // Only opt_a has a member; opt_b has none.
  const sparseItems = [
    item({ id: 'a1', kind: 'anchor', title: 'Harbor promenade', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
  ];
  const pack = buildTomorrowPack({ day, items: sparseItems, checks: [], documentIds: [], branches: [emptyBranch] });
  const container = new FakeElement('div');
  const handle = mountTomorrowPack(container as unknown as HTMLElement, {
    pack,
    summary: packSummary(pack),
    onResolveBranch: () => undefined,
  });
  // opt_a has a named member
  expect(container.textContent).toContain('Commits you to: Harbor promenade');
  // opt_b has zero members → "nothing timed or booked" is correct here
  expect(container.textContent).toContain('Commits you to: nothing timed or booked');
  handle.destroy();
});

it('commits line counts unnamed members instead of showing "nothing timed or booked"', () => {
  installFakeDocument();
  // Both members have blank titles
  const unnamedItems = [
    item({ id: 'a1', kind: 'anchor', title: '', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
    item({ id: 'b1', kind: 'anchor', title: '', startMin: 1080, endMin: 1140, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_b' }),
  ];
  const pack = buildTomorrowPack({ day, items: unnamedItems, checks: [], documentIds: [], branches: [branch()] });
  const container = new FakeElement('div');
  const handle = mountTomorrowPack(container as unknown as HTMLElement, {
    pack,
    summary: packSummary(pack),
    onResolveBranch: () => undefined,
  });
  // Each option has one unnamed member: should NOT say "nothing timed or booked"
  expect(container.textContent).not.toContain('nothing timed or booked');
  expect(container.textContent).toContain('Commits you to: 1 unnamed member');
  handle.destroy();
});

it('commits line lists named members and counts unnamed ones in a mixed option', () => {
  installFakeDocument();
  const mixedItems = [
    item({ id: 'a1', kind: 'anchor', title: 'Harbor promenade', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
    item({ id: 'a2', kind: 'anchor', title: '', startMin: 1140, endMin: 1200, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_a' }),
    item({ id: 'a3', kind: 'anchor', title: '  ', startMin: 1200, endMin: 1260, sortOrder: 3, branchId: 'br_1', branchOptionId: 'opt_a' }),
    item({ id: 'b1', kind: 'anchor', title: 'Supper at Rosa', startMin: 1080, endMin: 1140, sortOrder: 4, branchId: 'br_1', branchOptionId: 'opt_b' }),
  ];
  const pack = buildTomorrowPack({ day, items: mixedItems, checks: [], documentIds: [], branches: [branch()] });
  const container = new FakeElement('div');
  const handle = mountTomorrowPack(container as unknown as HTMLElement, {
    pack,
    summary: packSummary(pack),
    onResolveBranch: () => undefined,
  });
  // opt_a: 1 named ("Harbor promenade") + 2 unnamed
  expect(container.textContent).toContain('Commits you to: Harbor promenade + 2 unnamed members');
  // opt_b: 1 named, no unnamed
  expect(container.textContent).toContain('Commits you to: Supper at Rosa');
  handle.destroy();
});
});

describe('journey mid day collapse (pinned)', () => {
  // The settled behavior already holds in the journey fork: the branch
  // renders as ONE grouped fork segment, the chosen option's cards are
  // the path (branch-selected, "Your pick"), and the unchosen option
  // sits inside that same grouped slot as compact cards marked
  // Alternative, never as ordinary sequential stops on the ribbon.
  // This test pins it; the rendering is unchanged.
  function findByClass(root: FakeElement, cls: string): FakeElement[] {
    const found: FakeElement[] = [];
    const walk = (el: FakeElement): void => {
      if (el.className.split(/\s+/).includes(cls)) found.push(el);
      for (const child of el.children) walk(child);
    };
    walk(root);
    return found;
  }
  function isDescendant(el: FakeElement, ancestor: FakeElement): boolean {
    let cur: FakeElement | null = el.parent;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  const forkItems = [
    item({ id: 'base', kind: 'anchor', title: 'Morning museum', startMin: 540, endMin: 630, sortOrder: 1 }),
    item({ id: 'a1', kind: 'anchor', title: 'Harbor promenade', startMin: 1080, endMin: 1140, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_a' }),
    item({ id: 'b1', kind: 'anchor', title: 'Supper at Rosa', startMin: 1080, endMin: 1170, sortOrder: 3, branchId: 'br_1', branchOptionId: 'opt_b' }),
  ];
  const chosen = branch({ selectedOptionId: 'opt_a' });

  it('lays the branch out as one fork segment, not two stop segments', () => {
    const layout = layoutTrack({ stops: forkItems, branches: [chosen] });
    const forks = layout.segments.filter((s) => s.type === 'fork');
    expect(forks).toHaveLength(1);
    const stops = layout.segments.filter((s) => s.type === 'stop');
    expect(stops).toHaveLength(1); // only the morning museum
  });

  it('shows the chosen path as the plan and the unchosen only inside the grouped fork slot, marked Alternative', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const handle = mountJourney(container as unknown as HTMLElement, {
      day,
      items: forkItems,
      branches: [chosen],
      nowMin: 600,
    });
    const groups = findByClass(container, 'journey__branch');
    expect(groups).toHaveLength(1);
    expect(groups[0].textContent).toContain('Going with: Harbor walk');
    const cards = findAll(container, 'article');
    const chosenCard = cards.find((c) => c.textContent.includes('Harbor promenade'))!;
    const altCard = cards.find((c) => c.textContent.includes('Supper at Rosa'))!;
    expect(chosenCard.className).toContain('journey__stop--branch-selected');
    expect(chosenCard.textContent).toContain('Your pick');
    expect(altCard.className).toContain('journey__stop--branch-alternative');
    expect(altCard.className).toContain('journey__stop--compact');
    expect(altCard.textContent).toContain('Alternative');
    expect(isDescendant(altCard, groups[0])).toBe(true);
    // The unchosen card is not a top level stop on the ribbon: every
    // article outside the fork group is a chosen or unbranched stop.
    for (const card of cards) {
      if (!isDescendant(card, groups[0])) {
        expect(card.textContent).not.toContain('Supper at Rosa');
      }
    }
    handle.destroy();
  });
});

describe('item category survives resolution and restore (S75-1)', () => {
  it('keeps the category on a demoted item through the demotion and the recap restore round trip', () => {
    // One branch fixture member carries the Dec 20 model field
    // (types.ts:286). No branch code reads it, so its survival
    // through the branch path is structural: the demotion patch
    // names only the resolution fields, and the restore spreads
    // the whole item under its snapshot. This pins that shape: a
    // future field by field rebuild of items in the branch path
    // would drop the field silently without this test.
    const items = [
      item({ id: 'a1', kind: 'anchor', title: 'Harbor promenade', startMin: 1080, endMin: 1140, sortOrder: 1, branchId: 'br_1', branchOptionId: 'opt_a' }),
      item({ id: 'b1', kind: 'anchor', title: 'Supper at Rosa', startMin: 1140, endMin: 1260, sortOrder: 2, branchId: 'br_1', branchOptionId: 'opt_b', category: 'food' }),
    ];
    const res = resolveBranch(branch(), 'opt_a', items, [], { atISO: '2025-05-09T20:00:00.000Z' });
    // The demotion half: the losing anchor's patch, applied the way
    // patches are applied (spread over the item), leaves the
    // category in place.
    const patch = res.itemPatches.find((pt) => pt.itemId === 'b1')!;
    expect(patch).toBeDefined();
    const demoted = { ...items[1], ...patch.changes };
    expect(demoted.kind).toBe('bench');
    expect(demoted.category).toBe('food');
    // The restore half: branchRestoredItems is the set the recap
    // prompt reads; the restored day is the original day, the
    // category included.
    const afterItems = items.map((i) => (i.id === 'b1' ? demoted : i));
    const afterBranch = { ...branch(), selectedOptionId: 'opt_a' };
    const restored = branchRestoredItems(afterBranch, afterItems, res.undo);
    expect(restored).toEqual(items);
    expect(restored.find((i) => i.id === 'b1')!.category).toBe('food');
  });
});
