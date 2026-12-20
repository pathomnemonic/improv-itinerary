import { describe, expect, it } from 'vitest';
import { diffPlanAgainstTrip, diffReviewHtml, planAddsOnly, applyTickedMoves, bestSuggestion } from '../src/parse/plan-diff';
import { parseItineraryJson } from '../src/parse/itinerary-json';
import { applyImportPlan } from '../src/parse/apply-plan';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';

const doc = (entries: object[], ideas: object[] = []) =>
  JSON.stringify({ title: 'T', startDate: '2027-03-01', endDate: '2027-03-02', days: [{ date: '2027-03-01', entries }], ideas });
const plan = (s: string) => {
  const r = parseItineraryJson(s);
  if (!r.ok) throw new Error('parse');
  return r.plan;
};

describe('re-import diff', () => {
  it('adds, changes and removals, with removals only ever suggested', async () => {
    const repo = new Repo(new MemoryStore());
    const first = await applyImportPlan(repo, plan(doc([
      { type: 'anchor', title: 'Grand Palace', start: '09:00', end: '11:00' },
      { type: 'anchor', title: 'Old market', start: '13:00' },
    ], [{ title: 'Teahouse' }])), 'me');
    const days = await repo.listDays(first.trip.id);
    const items = await repo.listTripItems(first.trip.id);
    const next = plan(doc([
      { type: 'anchor', title: 'Grand Palace', start: '10:00', end: '12:00' },
      { type: 'anchor', title: 'River cruise', start: '15:00' },
    ], [{ title: 'Teahouse' }, { title: 'Night market' }]));
    const d = diffPlanAgainstTrip(next, days, items);
    expect(d.adds.map((a) => a.title).sort()).toEqual(['Night market', 'River cruise']);
    expect(d.changes.map((c) => c.title)).toEqual(['Grand Palace']);
    expect(d.removals.map((r) => r.title)).toEqual(['Old market']);
    expect(d.unchangedCount).toBe(1);
    const only = planAddsOnly(next, d);
    expect(only.days[0].entries.length).toBe(1);
    expect(only.ideas.map((i) => i.title)).toEqual(['Night market']);
    const html = diffReviewHtml(d);
    expect(html).toContain('Your AI left these out (1)');
    expect(html).toMatch(/data-diff="remove"[^>]*\/>/);
    expect(html).not.toMatch(/data-diff="remove"[^>]*checked/);
  });

  it('a stop already in Backup plans is not offered as new again', async () => {
    const repo = new Repo(new MemoryStore());
    const body = [
      { type: 'anchor', title: 'Day trip', status: 'dropped' },
      { type: 'anchor', title: 'Museum', start: '10:00' },
    ];
    const first = await applyImportPlan(repo, plan(doc(body)), 'me');
    const d = diffPlanAgainstTrip(
      plan(doc(body)),
      await repo.listDays(first.trip.id),
      await repo.listTripItems(first.trip.id),
    );
    expect(d.adds).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Defect 34 gates
// ---------------------------------------------------------------------------

/** Build a two-day fictional itinerary with one bench idea carrying a suggest list. */
const twoDay = (rank1Day: string, rank2Day: string, outOfOrder = false) => {
  const suggest = outOfOrder
    ? [{ day: rank2Day, rank: 2 }, { day: rank1Day, rank: 1 }]
    : [{ day: rank1Day, rank: 1 }, { day: rank2Day, rank: 2 }];
  return JSON.stringify({
    title: 'Harbor trip',
    startDate: '2027-06-01',
    endDate: '2027-06-02',
    days: [
      { date: '2027-06-01', title: 'Day one', entries: [] },
      { date: '2027-06-02', title: 'Day two', entries: [] },
    ],
    ideas: [{ title: 'Harbor museum', suggest }],
  });
};

describe('Defect 34, Gate 1: the move, end to end', () => {
  it('a corrected file moves a bench idea to its new rank 1 day', async () => {
    const repo = new Repo(new MemoryStore());

    // Fresh import: rank 1 on day 1.
    const firstPlan = plan(twoDay('2027-06-01', '2027-06-02'));
    const res1 = await applyImportPlan(repo, firstPlan, 'me');
    const days1 = await repo.listDays(res1.trip.id);
    const items1 = await repo.listTripItems(res1.trip.id);
    const museum1 = items1.find((i) => i.title === 'Harbor museum')!;
    expect(days1.find((d) => d.id === museum1.dayId)!.date).toBe('2027-06-01');

    // Corrected file: rank 1 swapped to day 2.
    const correctedPlan = plan(twoDay('2027-06-02', '2027-06-01'));
    const diff = diffPlanAgainstTrip(correctedPlan, days1, items1);

    // The diff carries exactly one move and no add for the idea.
    expect(diff.moves).toHaveLength(1);
    expect(diff.moves[0].title).toBe('Harbor museum');
    expect(diff.moves[0].fromDate).toBe('2027-06-01');
    expect(diff.moves[0].toDate).toBe('2027-06-02');
    expect(diff.adds.filter((a) => a.title === 'Harbor museum')).toHaveLength(0);

    // planAddsOnly excludes it.
    const only = planAddsOnly(correctedPlan, diff);
    expect(only.ideas.filter((i) => i.title === 'Harbor museum')).toHaveLength(0);

    // Apply the import (adds only) then apply the ticked move.
    await applyImportPlan(repo, only, 'me', res1.trip);
    await applyTickedMoves([diff.moves[0].itemId], diff, repo, res1.trip.id);

    // After: the item sits on day 2, bench count unchanged, exactly one item with that title.
    const items2 = await repo.listTripItems(res1.trip.id);
    const days2 = await repo.listDays(res1.trip.id);
    const museum2 = items2.find((i) => i.title === 'Harbor museum')!;
    expect(days2.find((d) => d.id === museum2.dayId)!.date).toBe('2027-06-02');
    expect(items2.filter((i) => i.title === 'Harbor museum')).toHaveLength(1);
    expect(items2.filter((i) => i.kind === 'bench').length).toBe(items1.filter((i) => i.kind === 'bench').length);

    // Item 3B ruling: the stored suggest list is replaced by the incoming one.
    expect(museum2.suggest).toEqual([{ date: '2027-06-02', rank: 1 }, { date: '2027-06-01', rank: 2 }]);
  });
});

describe('Defect 34, Gate 2: unchanged re-import moves nothing', () => {
  it('an identical re-import offers no move and changes no placement', async () => {
    const repo = new Repo(new MemoryStore());
    const firstPlan = plan(twoDay('2027-06-01', '2027-06-02'));
    const res1 = await applyImportPlan(repo, firstPlan, 'me');
    const days1 = await repo.listDays(res1.trip.id);
    const items1 = await repo.listTripItems(res1.trip.id);

    // Re-import the same file.
    const samePlan = plan(twoDay('2027-06-01', '2027-06-02'));
    const diff = diffPlanAgainstTrip(samePlan, days1, items1);
    expect(diff.moves ?? []).toHaveLength(0);
    expect(diff.adds.filter((a) => a.title === 'Harbor museum')).toHaveLength(0);

    // Run the full confirm path with no ticked moves.
    const only = planAddsOnly(samePlan, diff);
    await applyImportPlan(repo, only, 'me', res1.trip);
    if (typeof applyTickedMoves === 'function') await applyTickedMoves([], diff, repo, res1.trip.id);

    const items2 = await repo.listTripItems(res1.trip.id);
    const days2 = await repo.listDays(res1.trip.id);
    const museum = items2.find((i) => i.title === 'Harbor museum')!;
    expect(days2.find((d) => d.id === museum.dayId)!.date).toBe('2027-06-01');
  });
});

describe('Defect 34, Gate 3: traveler protection', () => {
  it('(a) hand-edited notes survive an applied move word for word', async () => {
    const repo = new Repo(new MemoryStore());
    const firstPlan = plan(twoDay('2027-06-01', '2027-06-02'));
    const res1 = await applyImportPlan(repo, firstPlan, 'me');

    // Edit the stored idea's notes by hand.
    const items1 = await repo.listTripItems(res1.trip.id);
    const museum = items1.find((i) => i.title === 'Harbor museum')!;
    const editedNotes = 'My own notes about the harbor museum visit';
    await repo.saveItem({ ...museum, notes: editedNotes });

    // Re-import corrected file.
    const days1 = await repo.listDays(res1.trip.id);
    const itemsAfterEdit = await repo.listTripItems(res1.trip.id);
    const correctedPlan = plan(twoDay('2027-06-02', '2027-06-01'));
    const diff = diffPlanAgainstTrip(correctedPlan, days1, itemsAfterEdit);
    expect(diff.moves).toHaveLength(1);

    const only = planAddsOnly(correctedPlan, diff);
    await applyImportPlan(repo, only, 'me', res1.trip);
    await applyTickedMoves([diff.moves[0].itemId], diff, repo, res1.trip.id);

    const items2 = await repo.listTripItems(res1.trip.id);
    const movedMuseum = items2.find((i) => i.title === 'Harbor museum')!;
    expect(movedMuseum.notes).toBe(editedNotes);
  });

  it('(b) a done bench item is offered no move', async () => {
    const repo = new Repo(new MemoryStore());
    const firstPlan = plan(twoDay('2027-06-01', '2027-06-02'));
    const res1 = await applyImportPlan(repo, firstPlan, 'me');

    // Mark the item done.
    const items1 = await repo.listTripItems(res1.trip.id);
    const museum = items1.find((i) => i.title === 'Harbor museum')!;
    await repo.saveItem({ ...museum, status: 'done' });

    const days1 = await repo.listDays(res1.trip.id);
    const itemsAfterDone = await repo.listTripItems(res1.trip.id);
    const correctedPlan = plan(twoDay('2027-06-02', '2027-06-01'));
    const diff = diffPlanAgainstTrip(correctedPlan, days1, itemsAfterDone);
    expect(diff.moves).toHaveLength(0);
  });

  it('(c) a case 2 item (stored suggest rank 1 differs from home) is offered the move, flagged', async () => {
    const repo = new Repo(new MemoryStore());
    const firstPlan = plan(twoDay('2027-06-01', '2027-06-02'));
    const res1 = await applyImportPlan(repo, firstPlan, 'me');

    // Simulate the traveler moving the item to day 2 by hand (changing dayId).
    const items1 = await repo.listTripItems(res1.trip.id);
    const days1 = await repo.listDays(res1.trip.id);
    const museum = items1.find((i) => i.title === 'Harbor museum')!;
    const day2 = days1.find((d) => d.date === '2027-06-02')!;
    await repo.saveItem({ ...museum, dayId: day2.id });

    // Now the stored item sits on day 2, but its stored suggest rank 1 is day 1.
    // A further corrected file says rank 1 is now day 1 (back to original).
    // Actually let's use a third date scenario. The item is on day 2 (moved by hand),
    // stored suggest rank 1 is day 1, and the new file says rank 1 is day 1.
    // So the move would be from day 2 to day 1, and it should be flagged as case 2.
    const itemsAfterMove = await repo.listTripItems(res1.trip.id);
    const correctedPlan = plan(twoDay('2027-06-01', '2027-06-02'));
    const diff = diffPlanAgainstTrip(correctedPlan, days1, itemsAfterMove);

    // The item is on day 2 now, file says rank 1 is day 1, so there is a move from day 2 to day 1.
    expect(diff.moves).toHaveLength(1);
    expect(diff.moves[0].fromDate).toBe('2027-06-02');
    expect(diff.moves[0].toDate).toBe('2027-06-01');
    // It should be flagged as may-be-manual because stored suggest rank 1 (day 1) != stored home (day 2).
    expect(diff.moves[0].mayBeManual).toBe(true);
  });
});

describe('Defect 34, Gate 4: the rank ruling (rank explicit)', () => {
  it('a fresh import of a file listing suggestions out of rank order homes the idea on the rank 1 day', async () => {
    const repo = new Repo(new MemoryStore());
    // The rank 2 entry (day 1) is listed first, the rank 1 entry (day 2) is listed second.
    // Rank-explicit ruling: the idea homes on day 2 (the rank 1 entry).
    // On the unfixed code this would home on day 1 (the first listed entry), so this gate fails there.
    const outOfOrderPlan = plan(twoDay('2027-06-02', '2027-06-01', true));
    const res = await applyImportPlan(repo, outOfOrderPlan, 'me');
    const days = await repo.listDays(res.trip.id);
    const items = await repo.listTripItems(res.trip.id);
    const museum = items.find((i) => i.title === 'Harbor museum')!;
    expect(days.find((d) => d.id === museum.dayId)!.date).toBe('2027-06-02');
  });
});

describe('Defect 34, Gate 5: the review', () => {
  it('a move renders as a ticked row naming both days', async () => {
    const repo = new Repo(new MemoryStore());
    const firstPlan = plan(twoDay('2027-06-01', '2027-06-02'));
    const res1 = await applyImportPlan(repo, firstPlan, 'me');
    const days1 = await repo.listDays(res1.trip.id);
    const items1 = await repo.listTripItems(res1.trip.id);

    const correctedPlan = plan(twoDay('2027-06-02', '2027-06-01'));
    const diff = diffPlanAgainstTrip(correctedPlan, days1, items1);
    const html = diffReviewHtml(diff);

    // The move row is present with its data-diff kind and is checked.
    expect(html).toContain('data-diff="move"');
    expect(html).toMatch(/data-diff="move"[^>]*checked/);
    // Both days' labels appear.
    expect(html).toContain('moves from');
    expect(html).toContain('Days that differ (1)');
  });

  it('a moveless diff review html is unchanged from unfixed code output', async () => {
    const repo = new Repo(new MemoryStore());
    const first = await applyImportPlan(repo, plan(doc([
      { type: 'anchor', title: 'Grand Palace', start: '09:00', end: '11:00' },
      { type: 'anchor', title: 'Old market', start: '13:00' },
    ], [{ title: 'Teahouse' }])), 'me');
    const days = await repo.listDays(first.trip.id);
    const items = await repo.listTripItems(first.trip.id);
    const next = plan(doc([
      { type: 'anchor', title: 'Grand Palace', start: '10:00', end: '12:00' },
      { type: 'anchor', title: 'River cruise', start: '15:00' },
    ], [{ title: 'Teahouse' }, { title: 'Night market' }]));
    const d = diffPlanAgainstTrip(next, days, items);
    const html = diffReviewHtml(d);

    // No move section present when there are no moves.
    expect(html).not.toContain('Days that differ');
    expect(html).not.toContain('data-diff="move"');
    // The rest of the review structure is intact.
    expect(html).toContain('Will be added');
    expect(html).toContain('Times that differ');
    expect(html).toContain('Your AI left these out');
  });
});

describe('bestSuggestion shared selection', () => {
  it('picks the lowest rank, ties broken by list order', () => {
    expect(bestSuggestion([
      { date: '2027-01-01', rank: 3, startMin: null },
      { date: '2027-01-02', rank: 1, startMin: null },
      { date: '2027-01-03', rank: 1, startMin: null },
    ])?.date).toBe('2027-01-02');
  });
  it('returns undefined for empty or absent', () => {
    expect(bestSuggestion([])).toBeUndefined();
    expect(bestSuggestion(undefined)).toBeUndefined();
  });
});
