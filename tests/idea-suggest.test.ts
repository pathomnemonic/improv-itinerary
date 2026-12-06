import { describe, expect, it } from 'vitest';
import { bestRank, ideasForDay } from '../src/core/idea-suggest';
import { parseItineraryJson } from '../src/parse/itinerary-json';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { applyImportPlan } from '../src/parse/apply-plan';
import { buildHighlights } from '../src/core/highlights';

const doc = JSON.stringify({
  title: 'Two cities',
  startDate: '2027-03-01',
  endDate: '2027-03-04',
  destinations: ['Taipei', 'Bangkok'],
  days: [
    { date: '2027-03-01', title: 'Taipei', entries: [] },
    { date: '2027-03-03', title: 'Bangkok', entries: [] },
  ],
  ideas: [
    { title: 'Night market', place: 'Shilin, Taipei', suggest: [{ day: '2027-03-01', rank: 2 }] },
    { title: 'Grand Palace', place: 'Phra Nakhon, Bangkok', suggest: [{ day: '2027-03-03', rank: 1, time: '09:00' }, { day: '2027-03-04', rank: 1 }] },
    { title: 'Teahouse', place: 'Maokong, Taipei', suggest: [{ day: '2027-03-01', rank: 1 }] },
  ],
});

describe('idea suggestions', () => {
  it('parse, place on the suggested day, group by their own city', async () => {
    const r = parseItineraryJson(doc);
    if (!r.ok) throw new Error('parse');
    expect(r.plan.ideas[1].suggest).toEqual([
      { date: '2027-03-03', rank: 1, startMin: 540 },
      { date: '2027-03-04', rank: 1, startMin: null },
    ]);
    const repo = new Repo(new MemoryStore());
    const res = await applyImportPlan(repo, r.plan, 'me');
    const days = await repo.listDays(res.trip.id);
    const items = await repo.listTripItems(res.trip.id);
    const palace = items.find((i) => i.title === 'Grand Palace')!;
    expect(days.find((d) => d.id === palace.dayId)!.date).toBe('2027-03-03');
    expect(palace.suggest?.length).toBe(2);
    const groups = buildHighlights(res.trip, days, items);
    const taipei = groups.find((g) => g.place === 'Taipei')!;
    expect(taipei.entries.map((e) => e.item.title).sort()).toEqual(['Night market', 'Teahouse']);
    expect(groups.find((g) => g.place === 'Bangkok')!.entries.length).toBe(1);
    const day1 = days.find((d) => d.date === '2027-03-01')!;
    expect(ideasForDay(items, day1.id, day1.date).map((x) => x.item.title)).toEqual(['Teahouse', 'Night market']);
    expect(ideasForDay(items, 'x', '2027-03-04').map((x) => x.item.title)).toEqual(['Grand Palace']);
    expect(bestRank(palace)).toBe(1);
  });
});

import { scheduleIdea, sortRank } from '../src/core/idea-suggest';
import type { Item } from '../src/core/types';

const base: Item = {
  id: 'i1', tripId: 't', dayId: 'd1', kind: 'bench', title: 'X', notes: '',
  startMin: null, endMin: null, durationMin: 90, leaveByBufferMin: null, conditions: {},
  booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 1,
  costAmount: null, costCurrency: null, createdBy: 'me', visibility: 'private', createdAtISO: '',
  suggest: [{ date: '2027-03-01', rank: 3 }, { date: '2027-03-02', rank: 1 }],
};

describe('sorting and scheduling', () => {
  it('today sort prefers the rank on that date, recommended the best anywhere', () => {
    expect(sortRank(base, 'recommended', null)).toBe(1);
    expect(sortRank(base, 'today', '2027-03-01')).toBe(3);
    expect(sortRank(base, 'today', '2027-03-09')).toBe(1001);
  });
  it('scheduling makes a planned anchor and drops the suggestions', () => {
    const s = scheduleIdea(base, { id: 'd2', tripId: 't' }, 600);
    expect(s).toMatchObject({ kind: 'anchor', dayId: 'd2', startMin: 600, endMin: 690, status: 'planned' });
    expect(s.suggest).toBeUndefined();
    expect(scheduleIdea(base, { id: 'd2', tripId: 't' }, null).endMin).toBeNull();
  });
});

import { effectiveCutOrder } from '../src/core/cut-order';
describe('cut order follows the AI rank', () => {
  it('gives up the worst rank first', () => {
    const mk = (id: string, rank: number | null, sortOrder: number): Item => ({
      ...base, id, sortOrder, suggest: rank === null ? undefined : [{ date: '2027-03-01', rank }],
    });
    const day = { id: 'd1', tripId: 't', date: '2027-03-01', title: '', note: '' };
    const order = effectiveCutOrder(day, [mk('a', 1, 1), mk('b', 3, 2), mk('c', null, 3), mk('d', 2, 4)]);
    expect(order.map((i) => i.id)).toEqual(['c', 'b', 'd', 'a']);
  });
});
