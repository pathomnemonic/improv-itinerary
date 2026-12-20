import { describe, it, expect } from 'vitest';
import {
  proposeReplacement,
  gapForDropped,
  type ReplanInput,
} from '../src/core/replan';
import { undoReflow } from '../src/core/reflow';
import type { Day, Item } from '../src/core/types';

function makeItem(id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    tripId: 'trip1',
    dayId: 'day1',
    kind: 'anchor',
    title: id,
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
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'x',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...overrides,
  };
}

const day: Day = {
  id: 'day1',
  tripId: 'trip1',
  date: '2027-05-15',
  title: 'Integration test day',
  note: '',
};

describe('replan integration', () => {
  it('1. drop a booking, engine proposes the linked substitute with a valid ChangeReview', () => {
    const booking = makeItem('booking-1', {
      kind: 'booking',
      startMin: 600,
      endMin: 720,
      durationMin: 120,
      sortOrder: 10,
      booking: { subtype: 'tour', provider: 'Test', reference: '', address: '', cutoffs: [] },
    });
    const linked = makeItem('bench-linked', {
      kind: 'bench',
      startMin: null,
      endMin: null,
      durationMin: 90,
      sortOrder: 100,
      substituteForIds: ['booking-1'],
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });
    const unlinked = makeItem('bench-other', {
      kind: 'bench',
      startMin: null,
      endMin: null,
      durationMin: 60,
      sortOrder: 101,
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });
    const laterStop = makeItem('later-stop', {
      startMin: 780,
      endMin: 840,
      sortOrder: 20,
    });

    const gap = gapForDropped(booking)!;
    expect(gap).not.toBeNull();

    const input: ReplanInput = {
      dropped: booking,
      day,
      dayItems: [booking, laterStop, linked, unlinked],
      benchIdeas: [linked, unlinked],
      gap,
      dayDate: '2027-05-15',
      now: 540,
      forecast: null,
      pacing: 'balanced',
    };

    const proposal = proposeReplacement(input);
    expect(proposal).not.toBeNull();
    expect(proposal!.replacement.id).toBe('bench-linked');
    expect(proposal!.placedStart).toBe(600);
    expect(proposal!.placedEnd).toBe(690); // 600 + 90

    // The review names the substitute in moves.
    expect(proposal!.review.moves.some((m) => m.itemId === 'bench-linked')).toBe(true);
    // The review names the dropped booking in removals.
    expect(proposal!.review.removals.some((r) => r.itemId === 'booking-1')).toBe(true);
    // The review kind is replan.
    expect(proposal!.review.kind).toBe('replan');
    // The undo has entries.
    expect(proposal!.undo.entries.length).toBeGreaterThan(0);
  });

  it('2. apply the proposal then undo: items match the pre-drop state', () => {
    const booking = makeItem('booking-1', {
      kind: 'booking',
      startMin: 600,
      endMin: 720,
      durationMin: 120,
      sortOrder: 10,
      booking: { subtype: 'tour', provider: 'Test', reference: '', address: '', cutoffs: [] },
    });
    const linked = makeItem('bench-linked', {
      kind: 'bench',
      startMin: null,
      endMin: null,
      durationMin: 90,
      sortOrder: 100,
      substituteForIds: ['booking-1'],
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });

    const gap = gapForDropped(booking)!;
    const input: ReplanInput = {
      dropped: booking,
      day,
      dayItems: [booking, linked],
      benchIdeas: [linked],
      gap,
      dayDate: '2027-05-15',
      now: 540,
      forecast: null,
      pacing: 'balanced',
    };

    const proposal = proposeReplacement(input)!;
    expect(proposal).not.toBeNull();

    // Simulate "apply": the reflowResult.items is the new state.
    const afterApply = proposal.reflowResult.items;

    // The booking is dropped in the applied state.
    const appliedBooking = afterApply.find((i) => i.id === 'booking-1');
    expect(appliedBooking?.status).toBe('dropped');

    // The linked idea is now an anchor at 600.
    const appliedLinked = afterApply.find((i) => i.id === 'bench-linked');
    expect(appliedLinked?.kind).toBe('anchor');
    expect(appliedLinked?.startMin).toBe(600);

    // Now undo.
    const { items: restored, skipped } = undoReflow(afterApply, proposal.undo);
    expect(skipped).toHaveLength(0);

    // The booking is back to planned.
    const restoredBooking = restored.find((i) => i.id === 'booking-1');
    expect(restoredBooking?.status).toBe('planned');
    expect(restoredBooking?.startMin).toBe(600);
    expect(restoredBooking?.endMin).toBe(720);

    // The linked idea is back to bench state.
    const restoredLinked = restored.find((i) => i.id === 'bench-linked');
    expect(restoredLinked?.startMin).toBeNull();
    expect(restoredLinked?.endMin).toBeNull();
  });
});
