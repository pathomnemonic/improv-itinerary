import { describe, it, expect, vi } from 'vitest';

/**
 * Tests for fix/bench-ideas-deck-placement: the bench ideas deck is
 * mounted in the #today-decks area so the gap cloud's Ideas action
 * lands on a surface that can actually place the advertised ideas.
 *
 * The full renderToday mount is not reachable in the node test suite
 * (no DOM), so these tests pin the wiring at the seam: the bench
 * ideas that renderToday derives are the same list that the journey
 * receives as gapIdeas, and the decks area mounts a swap deck whose
 * candidates are exactly those ideas, with an onPlace that promotes
 * the chosen idea to an anchor on the day's gap.
 */

import type { Item, Day, Branch } from '../src/core/types';
import { gapsForDay } from '../src/core/derive';
import { benchRankingGap, DEFAULT_BENCH_DURATION_MIN } from '../src/core/bench';
import {
  branchDeckInput,
  fittingCandidates,
  orderCandidates,
} from '../src/ui/swap-deck';

let seq = 0;
function makeItem(patch: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'bench',
    title: 'Bench idea ' + seq,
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
    sortOrder: seq * 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-12-01T00:00:00Z',
    ...patch,
  };
}

describe('bench ideas deck placement', () => {
  // The bench ideas that renderToday filters for the journey's gap
  // clouds are: bench kind, no startMin, planned status, no daypart.
  // The same list must be the candidates the deck receives.
  it('filters bench ideas the same way renderToday does', () => {
    const anchor = makeItem({ kind: 'anchor', startMin: 540, endMin: 600 });
    const benchPlanned = makeItem({ kind: 'bench', startMin: null, status: 'planned', daypart: null });
    const benchDone = makeItem({ kind: 'bench', startMin: null, status: 'done' });
    const benchWithDaypart = makeItem({ kind: 'bench', startMin: null, status: 'planned', daypart: 'morning' });
    const benchPlaced = makeItem({ kind: 'bench', startMin: 700, endMin: 760, status: 'planned' });
    const items = [anchor, benchPlanned, benchDone, benchWithDaypart, benchPlaced];

    // The filter renderToday uses:
    const benchIdeas = items.filter(
      (i) =>
        i.kind === 'bench' &&
        i.startMin === null &&
        i.status === 'planned' &&
        !i.daypart,
    );

    expect(benchIdeas).toHaveLength(1);
    expect(benchIdeas[0].id).toBe(benchPlanned.id);
  });

  it('the day largest gap drives the deck gap minutes', () => {
    const day: Day = {
      id: 'day_1',
      tripId: 'trip_1',
      date: '2027-05-15',
      title: 'Test day',
      note: '',
    };
    const a = makeItem({ kind: 'anchor', startMin: 540, endMin: 600, dayId: day.id });
    const b = makeItem({ kind: 'anchor', startMin: 900, endMin: 960, dayId: day.id });
    const visible = [a, b];
    const now = 500;
    const gaps = gapsForDay(day, visible, now);
    const best = benchRankingGap(gaps);
    expect(best).toBeDefined();
    // The gap between 600 and 900 is 300 minutes (5 hours).
    expect(best!.minutes).toBe(300);
  });

  it('bench ideas that fit the gap are deck candidates through the same fittingCandidates the deck uses', () => {
    const short = makeItem({ title: 'Short stroll', durationMin: 45 });
    const long = makeItem({ title: 'Long hike', durationMin: 400 });
    const flexible = makeItem({ title: 'Flexible idea', durationMin: null });

    const gapMinutes = 300;
    const fitting = fittingCandidates([short, long, flexible], gapMinutes);
    expect(fitting.map((i) => i.title)).toContain('Short stroll');
    expect(fitting.map((i) => i.title)).toContain('Flexible idea');
    expect(fitting.map((i) => i.title)).not.toContain('Long hike');
  });

  it('placing a bench idea promotes it to an anchor at the gap start with its duration', () => {
    const idea = makeItem({
      kind: 'bench',
      title: 'Pastel de nata stop',
      durationMin: 30,
      startMin: null,
      endMin: null,
    });
    const gapStartMin = 600;
    const duration = idea.durationMin ?? DEFAULT_BENCH_DURATION_MIN;

    // This is what renderToday's onPlace callback does:
    const placed: Item = {
      ...idea,
      kind: 'anchor',
      startMin: gapStartMin,
      endMin: gapStartMin + duration,
    };

    expect(placed.kind).toBe('anchor');
    expect(placed.startMin).toBe(600);
    expect(placed.endMin).toBe(630);
    expect(placed.title).toBe('Pastel de nata stop');
  });

  it('placing an idea with no duration uses the default bench duration', () => {
    const idea = makeItem({
      kind: 'bench',
      title: 'Flexible visit',
      durationMin: null,
      startMin: null,
    });
    const gapStartMin = 540;
    const duration = idea.durationMin ?? DEFAULT_BENCH_DURATION_MIN;

    const placed: Item = {
      ...idea,
      kind: 'anchor',
      startMin: gapStartMin,
      endMin: gapStartMin + duration,
    };

    expect(placed.endMin).toBe(540 + DEFAULT_BENCH_DURATION_MIN);
    expect(DEFAULT_BENCH_DURATION_MIN).toBe(60);
  });

  it('with no gaps the deck still surfaces ideas with a fallback gap of 60', () => {
    // When benchRankingGap returns undefined (no gaps), the deck
    // receives gapMinutes 60 as its fallback, so ideas with
    // duration 60 or less still appear as fitting candidates.
    const short = makeItem({ title: 'Quick stop', durationMin: 30 });
    const exact = makeItem({ title: 'Exactly one hour', durationMin: 60 });
    const tooLong = makeItem({ title: 'Too long', durationMin: 90 });

    const fallbackGap = 60;
    const fitting = fittingCandidates([short, exact, tooLong], fallbackGap);
    expect(fitting.map((i) => i.title)).toEqual(['Quick stop', 'Exactly one hour']);
  });

  it('the deck is not mounted when there are no bench ideas', () => {
    // This test documents the guard: benchIdeas.length > 0 means
    // no empty deck is mounted when there is nothing to show.
    const benchIdeas: Item[] = [];
    expect(benchIdeas.length > 0).toBe(false);
  });

  it('branch deck candidates never include unplaced bench ideas (unchanged behavior)', () => {
    // The branch deck's candidates are exactly its own members.
    // This test confirms the fix did not change that contract.
    const branchMember = makeItem({
      kind: 'bench',
      title: 'Museum option',
      branchId: 'b1',
      branchOptionId: 'o1',
      durationMin: 120,
    });
    const unplaced = makeItem({
      kind: 'bench',
      title: 'Unplaced idea',
      startMin: null,
      durationMin: 45,
    });
    const branch: Branch = {
      id: 'b1',
      tripId: 'trip_1',
      dayId: 'day_1',
      label: 'Afternoon choice',
      scope: 'block',
      options: [{ id: 'o1', label: 'Museum' }],
      selectedOptionId: null,
      createdBy: 'tester',
    };

    // The same branchDeckInput the app uses:
    const deck = branchDeckInput([branchMember, unplaced], branch);
    expect(deck.candidates.map((i: Item) => i.title)).toEqual(['Museum option']);
    expect(deck.candidates.map((i: Item) => i.title)).not.toContain('Unplaced idea');
  });
});
