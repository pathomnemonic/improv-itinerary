// Demonstration tests for the convergent findings of the panel review in
// docs/panel/20-code-review-checks-bench-branches.md (findings 2, 3, 4).
// Finding 1 (deadline timezone frame) is not demonstrated here: the Check,
// Trip, and Day records carry no timezone at all, and checks.ts documents
// its UTC calendar frame as an explicit seam (pinned by the 'current UTC
// seam' test in checks.test.ts). See the task report.
import { describe, expect, it } from 'vitest';
import type { Branch, Check, Day, Item } from '../src/core/types';
import { visibleUnderBranch } from '../src/core/derive';
import { resolveBranch } from '../src/core/branches';
import { matchBenchItem, type BenchContext } from '../src/core/bench';
import { readinessForDay } from '../src/core/checks';

let seq = 0;
function item(over: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'itm_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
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
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2025-01-01T00:00:00.000Z',
    ...over,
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
    deadline: '2025-06-01',
    done: false,
    createdBy: 'user_1',
    createdAtISO: '2025-01-01T00:00:00.000Z',
    ...over,
  };
}
const ctx = (c: Partial<BenchContext>): BenchContext => ({
  energy: 'medium',
  weather: 'unknown',
  indoorsOnly: false,
  ...c,
});

// ---------------------------------------------------------------------------
// Finding 2: a booking on the losing branch option disappears from the day.
// ---------------------------------------------------------------------------
describe('finding 2: branch selection must not hide a booking', () => {
  const branch: Branch = {
    id: 'br_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    label: 'Evening',
    scope: 'evening',
    options: [
      { id: 'opt_a', label: 'Plan A' },
      { id: 'opt_b', label: 'Plan B' },
    ],
    selectedOptionId: null,
    createdBy: 'user_1',
  };
  const anchorA = item({
    id: 'anchor_a',
    kind: 'anchor',
    startMin: 600,
    endMin: 660,
    branchId: 'br_1',
    branchOptionId: 'opt_a',
  });
  const bookingB = item({
    id: 'booking_b',
    kind: 'booking',
    startMin: 1150,
    endMin: 1200,
    branchId: 'br_1',
    branchOptionId: 'opt_b',
    booking: {
      subtype: 'tour',
      provider: 'Carris',
      reference: 'TEST42',
      address: 'Martim Moniz',
      cutoffs: [{ label: 'Free cancellation until', atISO: '2025-05-09T18:00:00Z' }],
    },
  });
  const items = [anchorA, bookingB];

  it('keeps a booking on the unselected option visible', () => {
    const visible = visibleUnderBranch(items, new Map([['br_1', 'opt_a']]));
    expect(visible.map((i) => i.id)).toContain('booking_b');
    // Anchors on the unselected option still hide, as before.
    const anchorB = item({ kind: 'anchor', branchId: 'br_1', branchOptionId: 'opt_b' });
    const withAnchor = visibleUnderBranch([...items, anchorB], new Map([['br_1', 'opt_a']]));
    expect(withAnchor.map((i) => i.id)).not.toContain(anchorB.id);
  });

  it('keeps the flagged booking visible after resolveBranch picks the other option', () => {
    const res = resolveBranch(branch, 'opt_a', items, [], { atISO: '2025-05-10T12:00:00.000Z' });
    // resolveBranch itself keeps the booking and flags it for review.
    expect(res.flaggedBookings.map((f) => f.itemId)).toEqual(['booking_b']);
    expect(res.itemPatches.find((p) => p.itemId === 'booking_b')).toBeUndefined();
    // Applying the branch patch must not then make the booking vanish.
    const selections = new Map([['br_1', res.branchPatch.changes.selectedOptionId]]);
    const visible = visibleUnderBranch(items, selections);
    expect(visible.map((i) => i.id)).toContain('booking_b');
  });
});

// ---------------------------------------------------------------------------
// Finding 3: bench verdict and reason disagree.
// ---------------------------------------------------------------------------
describe('finding 3: bench reason must match the verdict', () => {
  it('a gap veto carries the gap reason, not a weather compliment', () => {
    const benchItem = item({
      kind: 'bench',
      durationMin: 90,
      conditions: { weather: 'rain' },
    });
    const match = matchBenchItem(benchItem, 30, ctx({ weather: 'rain' }));
    expect(match.verdict).toBe('does-not-fit');
    expect(match.reason).toBe('bench.gap.too-long');
  });

  it('an unknown verdict carries the unknown axis reason, not a fit reason', () => {
    const benchItem = item({
      kind: 'bench',
      durationMin: 45,
      conditions: { weather: 'rain' }, // energy unstated
    });
    const match = matchBenchItem(benchItem, 120, ctx({ weather: 'rain', energy: 'low' }));
    expect(match.verdict).toBe('unknown');
    expect(match.reason).toBe('bench.energy.unstated');
  });

  it('score is the sum of axis scores, as BenchMatch documents', () => {
    // Weather axis: dry item in heat is a fit with a -1 penalty ('exposed').
    // Energy axis: unstated effort at low energy is 'unknown' with score 0.
    const benchItem = item({
      kind: 'bench',
      durationMin: 45,
      conditions: { weather: 'dry' },
    });
    const match = matchBenchItem(benchItem, 120, ctx({ weather: 'heat', energy: 'low' }));
    expect(match.verdict).toBe('unknown');
    expect(match.score).toBe(-1);
  });
});

// ---------------------------------------------------------------------------
// Finding 4: checks whose trigger item was dropped or deleted dangle.
// ---------------------------------------------------------------------------
describe('finding 4: readiness flags checks with a dead trigger item', () => {
  const day: Day = { id: 'day_10', tripId: 'trip_1', date: '2024-05-10', title: 'Lisbon', note: '' };
  const now = '2024-05-01T12:00:00Z';
  const droppedTour = item({ id: 'tour_dropped', dayId: 'day_10', kind: 'booking', status: 'dropped' });
  const liveAnchor = item({ id: 'anchor_live', dayId: 'day_10', kind: 'anchor', startMin: 600, endMin: 660 });

  it('flags a check whose trigger item was dropped instead of calling it on track', () => {
    const orphan = check({
      dayId: 'day_10',
      itemId: 'tour_dropped',
      deadline: '2024-05-20',
      title: 'Print the tour voucher',
    });
    const r = readinessForDay([orphan], now, day, [droppedTour, liveAnchor]);
    expect(r.onTrack.map((c) => c.id)).not.toContain(orphan.id);
    expect(r.actionRequired.map((e) => e.check.id)).not.toContain(orphan.id);
    expect(r.missingInfo).toEqual([{ check: orphan, marker: 'trigger-dropped' }]);
    expect(r.ready).toBe(false);
  });

  it('flags a check whose trigger item no longer exists', () => {
    const orphan = check({
      dayId: 'day_10',
      itemId: 'itm_deleted',
      deadline: '2024-05-20',
      title: 'Collect the deposit',
    });
    const r = readinessForDay([orphan], now, day, [liveAnchor]);
    expect(r.missingInfo).toEqual([{ check: orphan, marker: 'trigger-missing' }]);
    expect(r.onTrack).toEqual([]);
  });

  it('leaves checks with a live trigger item classified as before', () => {
    const fine = check({
      dayId: 'day_10',
      itemId: 'anchor_live',
      deadline: '2024-05-20',
      title: 'Print boarding passes',
    });
    const r = readinessForDay([fine], now, day, [droppedTour, liveAnchor]);
    expect(r.onTrack.map((c) => c.id)).toEqual([fine.id]);
    expect(r.missingInfo).toEqual([]);
  });
});
