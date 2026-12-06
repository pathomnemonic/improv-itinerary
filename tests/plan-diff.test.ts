import { describe, expect, it } from 'vitest';
import { diffPlanAgainstTrip, diffReviewHtml, planAddsOnly } from '../src/parse/plan-diff';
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
