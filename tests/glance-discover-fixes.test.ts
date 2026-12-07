import { describe, expect, it } from 'vitest';
import { buildGlance } from '../src/core/glance';
import { kindOfCandidate, recommendForDay, DEFAULT_RECOMMENDATION_LIMIT } from '../src/core/discover';
import type { Day, Item, Trip } from '../src/core/types';
import type { PlaceCandidate } from '../src/data/places';

const trip: Trip = { id: 't', title: 'T', startDate: '2027-05-14', endDate: '2027-05-17', destinations: ['Lisbon'], createdBy: 'l', createdAtISO: 'x' };
const day = (id: string, date: string): Day => ({ id, tripId: 't', date, title: null } as unknown as Day);
const item = (id: string, dayId: string, startMin: number | null, endMin: number | null): Item =>
  ({ id, tripId: 't', dayId, kind: 'anchor', title: id, notes: '', startMin, endMin, durationMin: null, branchId: null, status: 'planned', sortOrder: 1, visibility: 'private' }) as unknown as Item;

describe('glance fixes', () => {
  it('counts every running block (S-119)', () => {
    const g = buildGlance([trip], [day('d1', '2027-05-15')], [item('a', 'd1', 600, 700), item('b', 'd1', 620, 720)], '2027-05-15', 650)!;
    expect(g.blocksLeft).toBe(2);
  });
  it('a zero length item shows at its own minute (S-128)', () => {
    const g = buildGlance([trip], [day('d1', '2027-05-15')], [item('a', 'd1', 600, 600)], '2027-05-15', 600)!;
    expect(g.currentBlock?.title).toBe('a');
  });
  it('an item with no end does not stay current all day (S-135)', () => {
    const g = buildGlance([trip], [day('d1', '2027-05-15')], [item('a', 'd1', 600, null)], '2027-05-15', 900)!;
    expect(g.currentBlock).toBeNull();
  });
  it('yesterday\'s overnight block is still current after midnight (S-118)', () => {
    const g = buildGlance([trip], [day('d0', '2027-05-14'), day('d1', '2027-05-15')], [item('night', 'd0', 1320, 1560)], '2027-05-15', 60)!;
    expect(g.currentBlock?.title).toBe('night');
  });
  it('a trip with a bad date says data is missing, not Day 1 of 1 (S-133)', () => {
    const bad = { ...trip, startDate: '2027-05-14', endDate: 'oops' };
    const g = buildGlance([bad], [], [], '2027-05-15', 600);
    expect(g === null || g.state !== 'today').toBe(true);
  });
});

const cand = (name: string, tags: string[] = ['history']): PlaceCandidate =>
  ({ id: name, city: 'Lisbon', country: 'Portugal', name, gloss: 'g', estimatedDurationMin: 60, idealTimeOfDay: 'morning', popularity: 3, tags, indoor: false, lat: null, lng: null }) as unknown as PlaceCandidate;

describe('discover fixes', () => {
  it('matches kind hints as whole words (S-233)', () => {
    expect(kindOfCandidate(cand('Nightingale Garden'))).toBe('see');
    expect(kindOfCandidate(cand('Fado night'))).toBe('do');
    expect(kindOfCandidate(cand('Cooking classes'))).toBe('do');
  });
  it('validates the limit (S-265)', () => {
    const d = day('d1', '2027-05-15');
    const base = { day: d, dayItems: [], tripItems: [], city: 'Lisbon' };
    expect(recommendForDay({ ...base, limit: -3 }).length).toBe(0);
    expect(recommendForDay({ ...base, limit: Number.NaN }).length).toBeLessThanOrEqual(DEFAULT_RECOMMENDATION_LIMIT);
  });
  it('food already on the day, not in the catalog, counts as something to eat (S-207)', () => {
    const d = day('d1', '2027-05-15');
    const lunch = item('Lunch at the corner cafe', 'd1', 720, 780);
    const recs = recommendForDay({ day: d, dayItems: [lunch], tripItems: [lunch], city: 'Lisbon' });
    expect(recs.some((r) => r.reason.includes('Nothing to eat'))).toBe(false);
  });
});
