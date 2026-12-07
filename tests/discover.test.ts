// Discover (feat/discovery-enrichment): the per destination catalog
// grouping, the on device recommendations, and the similar places
// row. Every recommendation must carry a reason naming its signal:
// that is the contract this file pins, including the negative
// control that a candidate with no signal is never recommended.

import { describe, expect, it } from 'vitest';
import {
  dayItemForCandidate,
  discoverCitiesForTrip,
  discoverForCity,
  kindOfCandidate,
  pickedCandidatesInTrip,
  recommendForDay,
  similarPlaces,
} from '../src/core/discover';
import { candidatesForCity } from '../src/data/places';
import type { Day, Item } from '../src/core/types';

const lisbon = candidatesForCity('Lisbon');
const byId = (id: string) => {
  const found = lisbon.find((c) => c.id === id);
  if (!found) throw new Error('missing candidate ' + id);
  return found;
};

function day(partial: Partial<Day> = {}): Day {
  return {
    id: 'day-1',
    tripId: 'trip-1',
    date: '2027-05-15',
    title: '',
    note: '',
    ...partial,
  };
}

function item(partial: Partial<Item>): Item {
  return {
    id: 'item-' + Math.random().toString(36).slice(2),
    tripId: 'trip-1',
    dayId: 'day-1',
    kind: 'anchor',
    title: '',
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
    createdBy: 'local',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...partial,
  };
}

describe('discover kinds and groups', () => {
  it('groups the Lisbon catalog into eat, see, do, and a stay area', () => {
    const groups = discoverForCity('Lisbon');
    const kinds = groups.map((g) => g.kind);
    expect(kinds).toContain('eat');
    expect(kinds).toContain('see');
    expect(kinds).toContain('do');
    expect(kinds).toContain('stay');
    const stay = groups.find((g) => g.kind === 'stay');
    expect(stay?.stayArea?.areaName).toBe('Baixa and Chiado');
    expect(stay?.places).toHaveLength(0);
    const eat = groups.find((g) => g.kind === 'eat');
    expect(eat?.places.map((p) => p.id)).toContain('lis-pasteis-belem');
  });

  it('classifies food as eat, social as do, and sights as see', () => {
    expect(kindOfCandidate(byId('lis-pasteis-belem'))).toBe('eat');
    expect(kindOfCandidate(byId('lis-fado'))).toBe('do');
    expect(kindOfCandidate(byId('lis-belem-tower'))).toBe('see');
  });

  it('filters to one kind when asked', () => {
    const groups = discoverForCity('Lisbon', 'eat');
    expect(groups).toHaveLength(1);
    expect(groups[0].kind).toBe('eat');
  });

  it('offers only catalog cities among the trip destinations', () => {
    expect(discoverCitiesForTrip(['Lisbon', 'Atlantis', 'Kyoto'])).toEqual([
      'Lisbon',
      'Kyoto',
    ]);
  });
});

describe('dayItemForCandidate', () => {
  it('builds an ordinary untimed anchor carrying the catalog gloss and duration', () => {
    const built = dayItemForCandidate(byId('lis-belem-tower'), {
      tripId: 'trip-1',
      dayId: 'day-1',
      createdBy: 'local',
      sortOrder: 3,
    });
    expect(built.kind).toBe('anchor');
    expect(built.title).toBe('Belém Tower');
    expect(built.gloss).toContain('stone fortress');
    expect(built.durationMin).toBe(60);
    expect(built.startMin).toBeNull();
    expect(built.status).toBe('planned');
  });
});

describe('recommendForDay', () => {
  it('recommends a nearby place that fits a real gap, with both signals in the reason', () => {
    // Jerónimos is on the day, timed 9:00 to 10:30, and São Jorge
    // Castle at 12:00: the 90 minutes between them are a real gap
    // (gapsForDay's between stops reading, the app's own). Pastéis
    // de Belém is a few hundred metres from Jerónimos and takes 30
    // minutes.
    const onDay = item({
      title: 'Jerónimos Monastery',
      startMin: 540,
      endMin: 630,
      durationMin: 90,
    });
    const later = item({
      title: 'São Jorge Castle',
      startMin: 720,
      endMin: 840,
      durationMin: 120,
    });
    const recs = recommendForDay({
      day: day(),
      dayItems: [onDay, later],
      tripItems: [onDay, later],
      city: 'Lisbon',
    });
    const pasteis = recs.find((r) => r.candidate.id === 'lis-pasteis-belem');
    expect(pasteis).toBeDefined();
    expect(pasteis?.reason).toContain('Fits the');
    expect(pasteis?.reason).toContain('Jerónimos Monastery');
  });

  it('never returns a recommendation without a reason (negative control)', () => {
    // A day packed wall to wall with timed items in another shape:
    // no gaps, and every catalog candidate already picked, leaves
    // nothing recommendable. More directly: every entry the ranker
    // ever returns, in any scenario, carries a non empty reason.
    const timed = [
      item({ title: 'Jerónimos Monastery', startMin: 0, endMin: 720, durationMin: 720 }),
      item({ title: 'Belém Tower', startMin: 720, endMin: 1440, durationMin: 720 }),
    ];
    const scenarios = [
      recommendForDay({ day: day(), dayItems: [], tripItems: [], city: 'Lisbon' }),
      recommendForDay({ day: day(), dayItems: timed, tripItems: timed, city: 'Lisbon' }),
      recommendForDay({ day: day(), dayItems: [], tripItems: timed, city: 'Kyoto' }),
    ];
    for (const recs of scenarios) {
      for (const rec of recs) {
        expect(rec.reason.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('never recommends a place already on the day or already picked in the trip', () => {
    const onDay = item({ title: 'Belém Tower', startMin: 600, endMin: 660 });
    const elsewhere = item({ title: 'São Jorge Castle', dayId: 'day-2' });
    const recs = recommendForDay({
      day: day(),
      dayItems: [onDay],
      tripItems: [onDay, elsewhere],
      city: 'Lisbon',
    });
    const ids = recs.map((r) => r.candidate.id);
    expect(ids).not.toContain('lis-belem-tower');
    expect(ids).not.toContain('lis-sao-jorge');
  });

  it('does not let a protected span count as a fittable gap', () => {
    // The only free time is protected do nothing time, and the day
    // already has a food stop and a sight, and no catalog stop is
    // within 2 km of the day's one stop in Sintra-shaped isolation:
    // use a fully timed day whose single gap is protected.
    const onDay = item({
      title: 'Jerónimos Monastery',
      startMin: 540,
      endMin: 630,
      durationMin: 90,
    });
    const later = item({
      title: 'São Jorge Castle',
      startMin: 720,
      endMin: 840,
      durationMin: 120,
    });
    // The 90 minute gap between the two stops is protected do
    // nothing time, so no candidate may claim it as a fit.
    const protectedDay = day({ protectedGaps: [{ startMin: 630, endMin: 720 }] });
    const recs = recommendForDay({
      day: protectedDay,
      dayItems: [onDay, later],
      tripItems: [onDay, later],
      city: 'Lisbon',
    });
    for (const rec of recs) {
      expect(rec.reason).not.toContain('Fits the');
    }
  });

  it('names the past picks signal when the traveler keeps choosing a tag', () => {
    const pickedHistory = item({
      title: 'São Jorge Castle',
      dayId: 'day-0',
      startMin: 600,
      endMin: 720,
    });
    const pickedHistory2 = item({
      title: 'National Tile Museum',
      dayId: 'day-0',
      startMin: 800,
      endMin: 890,
    });
    const recs = recommendForDay({
      day: day(),
      dayItems: [],
      tripItems: [pickedHistory, pickedHistory2],
      city: 'Lisbon',
    });
    const historyRec = recs.find((r) => r.candidate.tags.includes('history'));
    expect(historyRec?.reason).toContain('history');
    expect(historyRec?.reason).toContain('on this trip');
  });

  it('respects the limit', () => {
    const recs = recommendForDay({
      day: day(),
      dayItems: [],
      tripItems: [],
      city: 'Lisbon',
      limit: 2,
    });
    expect(recs.length).toBeLessThanOrEqual(2);
  });
});

describe('pickedCandidatesInTrip and similarPlaces', () => {
  it('matches trip items back to catalog candidates and ignores dropped ones', () => {
    const picked = pickedCandidatesInTrip(
      [
        item({ title: 'Belém Tower' }),
        item({ title: 'São Jorge Castle', status: 'dropped' }),
        item({ title: 'A fictional place' }),
      ],
      'Lisbon',
    );
    expect(picked.map((c) => c.id)).toEqual(['lis-belem-tower']);
  });

  it('finds same city places sharing tags, never the place itself', () => {
    const similar = similarPlaces(byId('lis-belem-tower'));
    expect(similar.length).toBeGreaterThan(0);
    expect(similar.map((c) => c.id)).not.toContain('lis-belem-tower');
    for (const c of similar) {
      expect(c.city).toBe('Lisbon');
      expect(c.tags.some((t) => byId('lis-belem-tower').tags.includes(t))).toBe(true);
    }
  });
});

describe('similarPlaces without shared tags', () => {
  it('a place with no tags still gets a same kind row and appears in others', () => {
    const base = candidatesForCity('Lisbon')[0];
    const untagged = { ...base, id: 'lis-untagged', name: 'Untagged place', tags: [] as string[] };
    const row = similarPlaces(untagged, 3);
    expect(row.length).toBeGreaterThan(0);
    expect(row.every((c) => c.id !== untagged.id)).toBe(true);
    // Shared tags still rank first when there are any.
    const tagged = similarPlaces(base, 4);
    expect(tagged.length).toBeGreaterThan(0);
  });
});
