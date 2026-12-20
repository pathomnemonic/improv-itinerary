import { describe, it, expect } from 'vitest';
import { proposeReplacement, gapForDropped, type ReplanInput } from '../src/core/replan';
import type { Day, Item } from '../src/core/types';

// Minimal item factory.
function makeItem(id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    tripId: 'trip1',
    dayId: 'day1',
    kind: 'anchor',
    title: id,
    notes: '',
    startMin: 600,
    endMin: 660,
    durationMin: 60,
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

function makeBench(id: string, overrides: Partial<Item> = {}): Item {
  return makeItem(id, { kind: 'bench', startMin: null, endMin: null, sortOrder: 100, ...overrides });
}

const day: Day = {
  id: 'day1',
  tripId: 'trip1',
  date: '2027-05-15',
  title: 'Test day',
  note: '',
};

function baseInput(overrides: Partial<ReplanInput> = {}): ReplanInput {
  const dropped = makeItem('dropped-A', { startMin: 600, endMin: 660, durationMin: 60 });
  return {
    dropped,
    day,
    dayItems: [dropped],
    benchIdeas: [],
    gap: { startMin: 600, endMin: 660 },
    dayDate: '2027-05-15',
    now: 540,
    forecast: null,
    pacing: 'balanced',
    ...overrides,
  };
}

describe('replan engine: proposeReplacement', () => {
  it('1. linked substitute wins over a better-ranked unlinked idea', () => {
    const dropped = makeItem('A', { startMin: 600, endMin: 660 });
    const linked = makeBench('B-linked', {
      durationMin: 50,
      substituteForIds: ['A'],
      suggest: [{ date: '2027-05-15', rank: 3 }],
    });
    const betterRanked = makeBench('C-ranked', {
      durationMin: 50,
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });
    const result = proposeReplacement(baseInput({
      dropped,
      dayItems: [dropped],
      benchIdeas: [betterRanked, linked],
      gap: { startMin: 600, endMin: 660 },
    }));
    expect(result).not.toBeNull();
    expect(result!.replacement.id).toBe('B-linked');
  });

  it('2. suggest rank without a link: rank 1 beats rank 3', () => {
    const dropped = makeItem('A', { startMin: 600, endMin: 660 });
    const rank1 = makeBench('D-rank1', {
      durationMin: 50,
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });
    const rank3 = makeBench('E-rank3', {
      durationMin: 50,
      suggest: [{ date: '2027-05-15', rank: 3 }],
    });
    const result = proposeReplacement(baseInput({
      dropped,
      dayItems: [dropped],
      benchIdeas: [rank3, rank1],
      gap: { startMin: 600, endMin: 660 },
    }));
    expect(result).not.toBeNull();
    expect(result!.replacement.id).toBe('D-rank1');
  });

  it('3. weather match: a rain idea beats a dry idea with a better rank on a rainy day', () => {
    const dropped = makeItem('A', { startMin: 600, endMin: 720 });
    const rainIdea = makeBench('F-rain', {
      durationMin: 60,
      conditions: { weather: 'rain' },
      suggest: [{ date: '2027-05-15', rank: 2 }],
    });
    const dryIdea = makeBench('G-dry', {
      durationMin: 60,
      conditions: { weather: 'dry' },
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });
    const result = proposeReplacement(baseInput({
      dropped,
      dayItems: [dropped],
      benchIdeas: [dryIdea, rainIdea],
      gap: { startMin: 600, endMin: 720 },
      forecast: { rain: true },
    }));
    expect(result).not.toBeNull();
    expect(result!.replacement.id).toBe('F-rain');
  });

  it('4. duration overflow excluded: a 90 min idea does not fit a 60 min gap', () => {
    const dropped = makeItem('A', { startMin: 600, endMin: 660 });
    const tooLong = makeBench('H-long', {
      durationMin: 90,
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });
    const result = proposeReplacement(baseInput({
      dropped,
      dayItems: [dropped],
      benchIdeas: [tooLong],
      gap: { startMin: 600, endMin: 660 },
    }));
    expect(result).toBeNull();
  });

  it('5. no candidate: empty bench returns null', () => {
    const dropped = makeItem('A', { startMin: 600, endMin: 660 });
    const result = proposeReplacement(baseInput({
      dropped,
      dayItems: [dropped],
      benchIdeas: [],
      gap: { startMin: 600, endMin: 660 },
    }));
    expect(result).toBeNull();
  });

  it('6. protected gap respected: returns null when the gap overlaps a protected span', () => {
    const dropped = makeItem('A', { startMin: 600, endMin: 660 });
    const idea = makeBench('I-fits', {
      durationMin: 50,
      suggest: [{ date: '2027-05-15', rank: 1 }],
    });
    const protectedDay: Day = {
      ...day,
      protectedGaps: [{ startMin: 580, endMin: 640 }],
    };
    const result = proposeReplacement(baseInput({
      dropped,
      day: protectedDay,
      dayItems: [dropped],
      benchIdeas: [idea],
      gap: { startMin: 600, endMin: 660 },
    }));
    expect(result).toBeNull();
  });

  it('7. past items untouched: items before now are not reflowed', () => {
    // The dropped item is at 600-660, now is 540 (before it).
    // A past booking at 480-540 must not be shifted by the reflow.
    const pastBooking = makeItem('past-booking', {
      kind: 'booking',
      startMin: 480,
      endMin: 540,
      sortOrder: 1,
    });
    const dropped = makeItem('A', { startMin: 600, endMin: 660, sortOrder: 20 });
    const idea = makeBench('J-fits', {
      durationMin: 50,
      suggest: [{ date: '2027-05-15', rank: 1 }],
      sortOrder: 100,
    });
    const result = proposeReplacement(baseInput({
      dropped,
      dayItems: [pastBooking, dropped],
      benchIdeas: [idea],
      gap: { startMin: 600, endMin: 660 },
      now: 540,
    }));
    expect(result).not.toBeNull();
    // The past booking must not appear in any shift.
    const shiftIds = result!.reflowResult.shifts.map((s) => s.itemId);
    expect(shiftIds).not.toContain('past-booking');
  });
});

describe('gapForDropped', () => {
  it('computes a gap from startMin/endMin', () => {
    const item = makeItem('x', { startMin: 600, endMin: 720 });
    expect(gapForDropped(item)).toEqual({ startMin: 600, endMin: 720 });
  });

  it('uses durationMin when endMin is absent', () => {
    const item = makeItem('x', { startMin: 600, endMin: null, durationMin: 90 });
    expect(gapForDropped(item)).toEqual({ startMin: 600, endMin: 690 });
  });

  it('returns null for untimed items', () => {
    const item = makeItem('x', { startMin: null, endMin: null });
    expect(gapForDropped(item)).toBeNull();
  });
});
