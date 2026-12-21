import { describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { parseItineraryJson, updatePromptText, UPDATE_JSON_EXAMPLE, ITINERARY_JSON_EXAMPLE } from '../src/parse/itinerary-json';
import { applyImportPlan } from '../src/parse/apply-plan';
import { diffIsEmpty, diffPlanAgainstTrip, diffReviewHtml } from '../src/parse/plan-diff';
import { exportTrip } from '../src/core/trip-export';

const FIRST = JSON.stringify({
  format: 'improv-itinerary',
  version: 1,
  title: 'Sample coast trip',
  startDate: '2027-03-10',
  endDate: '2027-03-12',
  days: [
    { date: '2027-03-10', entries: [
      { title: 'Sample arrival lunch', type: 'plan', category: 'food', start: '13:00', end: '14:00' },
      { title: 'Sample harbor walk', type: 'plan', category: 'sight', start: '15:00', end: '16:30' },
    ] },
    { date: '2027-03-11', entries: [
      { title: 'Sample old museum', type: 'plan', category: 'sight', start: '10:00', end: '12:00' },
    ] },
  ],
});

async function setup() {
  const repo = new Repo(new MemoryStore());
  const first = parseItineraryJson(FIRST);
  if (!first.ok) throw new Error('fixture');
  const res = await applyImportPlan(repo, first.plan, 'tester');
  return { repo, tripId: res.trip.id };
}
async function diffOf(repo: Repo, tripId: string, json: string) {
  const parsed = parseItineraryJson(json);
  if (!parsed.ok) throw new Error('parse: ' + JSON.stringify(parsed));
  const days = await repo.listDays(tripId);
  const items = await repo.listTripItems(tripId);
  return { plan: parsed.plan, diff: diffPlanAgainstTrip(parsed.plan, days, items) };
}
const delta = (days: unknown[]) =>
  JSON.stringify({ format: 'improv-itinerary', version: 1, update: true, title: 'Sample coast trip', startDate: '2027-03-10', endDate: '2027-03-12', days });

describe('update my trip with my AI', () => {
  it('the exported file reads back as no change at all', async () => {
    const { repo, tripId } = await setup();
    const { diff } = await diffOf(repo, tripId, JSON.stringify(await exportTrip(repo, tripId)));
    expect(diffIsEmpty(diff)).toBe(true);
  });

  it('a hand edit survives: the export carries it, and echoing it back changes nothing', async () => {
    const { repo, tripId } = await setup();
    const day = (await repo.listDays(tripId)).find((d) => d.date === '2027-03-11')!;
    const item = (await repo.listItems(day.id))[0];
    await repo.saveItem({ ...item, startMin: 11 * 60, endMin: 13 * 60 });
    const exported = JSON.stringify(await exportTrip(repo, tripId));
    expect(exported).toContain('11:00');
    expect(diffIsEmpty((await diffOf(repo, tripId, exported)).diff)).toBe(true);
  });

  it('a delta with only new and changed entries adds, changes, and never lists the rest as left out', async () => {
    const { repo, tripId } = await setup();
    const { plan, diff } = await diffOf(repo, tripId, delta([
      { date: '2027-03-10', entries: [
        { title: 'Sample harbor walk', type: 'plan', category: 'sight', start: '15:30', end: '17:00' },
        { title: 'Sample sunset bar', type: 'plan', category: 'food', start: '19:00', end: '20:30' },
      ] },
    ]));
    expect(plan.delta).toBe(true);
    expect(diff.adds.map((a) => a.title)).toEqual(['Sample sunset bar']);
    expect(diff.changes.map((c) => c.title)).toEqual(['Sample harbor walk']);
    expect(diff.removals).toEqual([]);
  });

  it('a full reply (not a delta) still lists what it left out, unticked', async () => {
    const { repo, tripId } = await setup();
    const { diff } = await diffOf(repo, tripId, JSON.stringify({
      format: 'improv-itinerary', version: 1, title: 'Sample coast trip', startDate: '2027-03-10', endDate: '2027-03-12',
      days: [{ date: '2027-03-10', entries: [{ title: 'Sample arrival lunch', type: 'plan', start: '13:00', end: '14:00' }] }],
    }));
    expect(diff.removals.map((r) => r.title)).toEqual(['Sample harbor walk']);
    expect(diff.removals[0].requested).toBeUndefined();
  });

  it('a dropped entry in a delta is a requested removal, ticked by default', async () => {
    const { repo, tripId } = await setup();
    const { diff } = await diffOf(repo, tripId, delta([
      { date: '2027-03-11', entries: [{ title: 'Sample old museum', type: 'plan', status: 'dropped' }] },
    ]));
    expect(diff.removals).toHaveLength(1);
    expect(diff.removals[0]).toMatchObject({ title: 'Sample old museum', requested: true });
    expect(diff.adds).toEqual([]);
    const html = diffReviewHtml(diff);
    expect(html).toContain('Removed as you asked');
    expect(html).toMatch(/data-diff="remove"[^>]*checked/);
  });

  it('a delta that repeats an unchanged entry changes nothing', async () => {
    const { repo, tripId } = await setup();
    const { diff } = await diffOf(repo, tripId, delta([
      { date: '2027-03-10', entries: [{ title: 'Sample arrival lunch', type: 'plan', start: '13:00', end: '14:00' }] },
    ]));
    expect(diffIsEmpty(diff)).toBe(true);
  });

  it('the update request embeds a current trip that reads back, and its example update parses', async () => {
    const { repo, tripId } = await setup();
    const json = JSON.stringify(await exportTrip(repo, tripId));
    const prompt = updatePromptText(json);
    expect(prompt).toContain('"update": true');
    expect(prompt).toContain('Sample harbor walk');
    expect(prompt).toContain('FORMAT RULES');
    expect(parseItineraryJson(json).ok).toBe(true);
    const ex = parseItineraryJson(UPDATE_JSON_EXAMPLE);
    expect(ex.ok && ex.plan.delta).toBe(true);
    expect(updatePromptText(null)).toContain('attached file improv-itinerary.json');
    expect(ITINERARY_JSON_EXAMPLE).not.toContain('"update"');
  });
});

import { importHubHtml } from '../src/ui/import-hub';
describe('the update request in the import hub', () => {
  it('shows in add mode only, with a way to save the trip file', () => {
    const add = importHubHtml({ addToTrip: true });
    expect(add).toContain('data-import-prompt="update"');
    expect(add).toContain('data-import-tripfile');
    const fresh = importHubHtml();
    expect(fresh).not.toContain('data-import-prompt="update"');
  });

  it('a top level idea sent as dropped is a requested removal (debug pass M6)', async () => {
    const { repo, tripId } = await setup();
    const days = await repo.listDays(tripId);
    await repo.saveItem({
      id: 'idea-cooking', tripId, dayId: days[0].id, kind: 'bench', status: 'planned',
      title: 'Sample cooking class', startMin: null, endMin: null, visibility: 'private',
      createdAtISO: '2026-12-01T00:00:00Z',
    } as never);
    const json = JSON.stringify({ format: 'improv-itinerary', version: 1, update: true, title: 'Sample coast trip', startDate: '2027-03-10', endDate: '2027-03-12', days: [], ideas: [{ title: 'Sample cooking class', status: 'dropped' }] });
    const { diff } = await diffOf(repo, tripId, json);
    expect(diff.removals).toHaveLength(1);
    expect(diff.removals[0]).toMatchObject({ title: 'Sample cooking class', requested: true });
  });
});
