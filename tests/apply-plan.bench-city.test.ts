// Bench idea city placement: a bench idea with no suggest list lands on
// the first day in its city, not on the trip's first day. Fictional data.
// Covers the class fixed in Defect 23.
import { beforeEach, describe, expect, it } from 'vitest';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { applyImportPlan } from '../src/parse/apply-plan';
import { cityFromPlace, cityMatchesDay } from '../src/parse/apply-plan';
import type { ImportPlan, PlanItem, PlanDay } from '../src/parse/itinerary-json';

let repo: Repo;
beforeEach(() => {
  repo = new Repo(new MemoryStore());
});

// --- helpers to build fictional plans ---

function blankItem(overrides: Partial<PlanItem>): PlanItem {
  return {
    type: 'anchor',
    title: 'Untitled',
    startMin: null,
    endMin: null,
    durationMin: null,
    daypart: null,
    place: '',
    notes: '',
    costAmount: null,
    costMaxAmount: null,
    costCurrency: null,
    dropped: false,
    booking: null,
    weather: null,
    energy: null,
    bestOn: '',
    suggest: [],
    coords: null,
    timeFlex: null,
    importance: null,
    ...overrides,
  };
}

function ideaItem(overrides: Partial<PlanItem>): PlanItem {
  return blankItem({ type: 'idea', ...overrides });
}

function bookingItem(overrides: Partial<PlanItem>): PlanItem {
  return blankItem({
    type: 'booking',
    booking: {
      subtype: 'hotel',
      provider: 'Test Hotel',
      reference: '',
      address: '',
      url: '',
      flightNumber: '',
      fromCode: '',
      toCode: '',
      ticketNumber: '',
      paidWith: '',
      cutoffs: [],
    },
    ...overrides,
  });
}

function makePlan(overrides: Partial<ImportPlan>): ImportPlan {
  return {
    title: 'Test trip',
    startDate: '2027-01-01',
    endDate: '2027-01-10',
    destinations: [],
    days: [],
    ideas: [],
    checks: [],
    packing: [],
    guide: [],
    contacts: [],
    warnings: [],
    partial: null,
    ...overrides,
  };
}

// --- unit tests for helpers ---

describe('cityFromPlace', () => {
  it('extracts the last comma segment, trimmed and lowercased', () => {
    expect(cityFromPlace('Thonburi, Bangkok')).toBe('bangkok');
    expect(cityFromPlace('5 Tani Rd. (Banglampoo), Taladyod Phranakorn, 10200, Bangkok')).toBe('bangkok');
    expect(cityFromPlace('Rose Apple Road, Siem Reap')).toBe('siem reap');
    expect(cityFromPlace('Old Quarter, Hanoi')).toBe('hanoi');
    expect(cityFromPlace('Angkor Archaeological Park')).toBe('angkor archaeological park');
  });

  it('returns empty string for empty place', () => {
    expect(cityFromPlace('')).toBe('');
  });
});

describe('cityMatchesDay', () => {
  it('matches exact cities', () => {
    expect(cityMatchesDay('bangkok', 'bangkok')).toBe(true);
  });

  it('matches when one city is a prefix of the other plus a space', () => {
    expect(cityMatchesDay('siem reap countryside', 'siem reap')).toBe(true);
    expect(cityMatchesDay('siem reap', 'siem reap countryside')).toBe(true);
  });

  it('does not match unrelated cities', () => {
    expect(cityMatchesDay('bangkok', 'hanoi')).toBe(false);
    expect(cityMatchesDay('siem', 'siemreap')).toBe(false);
  });

  it('returns false for empty strings', () => {
    expect(cityMatchesDay('', 'bangkok')).toBe(false);
    expect(cityMatchesDay('bangkok', '')).toBe(false);
    expect(cityMatchesDay('', '')).toBe(false);
  });
});

// --- integration tests for bench idea placement ---

describe('bench idea city placement', () => {
  it('(i) a bench idea in city B lands on the first city B day, not on the trip first day', async () => {
    // City A is Greendale (day 1), city B is Millfield (day 3).
    const p = makePlan({
      startDate: '2027-03-01',
      endDate: '2027-03-05',
      days: [
        {
          date: '2027-03-01',
          title: 'Depart Greendale',
          note: '',
          entries: [{ item: blankItem({ title: 'Depart from Greendale Airport', place: 'Terminal 2, Greendale', startMin: 600 }) }],
          rest: [],
        },
        {
          date: '2027-03-03',
          title: 'Arrive Millfield',
          note: '',
          entries: [{ item: blankItem({ title: 'Visit the Millfield Library', place: 'Central District, Millfield', startMin: 540 }) }],
          rest: [],
        },
      ],
      ideas: [
        ideaItem({ title: 'Millfield river walk', place: 'Riverside, Millfield' }),
      ],
    });

    const res = await applyImportPlan(repo, p, 'tester');
    const days = await repo.listDays(res.trip.id);
    const millfieldDay = days.find((d) => d.date === '2027-03-03')!;
    const greendaleDay = days.find((d) => d.date === '2027-03-01')!;

    const millfieldItems = await repo.listItems(millfieldDay.id);
    const greendaleItems = await repo.listItems(greendaleDay.id);

    const riverWalkOnMillfield = millfieldItems.find((i) => i.title === 'Millfield river walk');
    const riverWalkOnGreendale = greendaleItems.find((i) => i.title === 'Millfield river walk');

    expect(riverWalkOnMillfield).toBeDefined();
    expect(riverWalkOnMillfield!.kind).toBe('bench');
    expect(riverWalkOnGreendale).toBeUndefined();
  });

  it('(ii) a stay booking whose place is a street address ending in the city name seeds the city map', async () => {
    // The first entry in Millfield is a stay booking with a full address.
    const p = makePlan({
      startDate: '2027-03-01',
      endDate: '2027-03-05',
      days: [
        {
          date: '2027-03-01',
          title: 'Depart Greendale',
          note: '',
          entries: [{ item: blankItem({ title: 'Catch flight out', place: 'Airport Road, Greendale', startMin: 1380 }) }],
          rest: [],
        },
        {
          date: '2027-03-03',
          title: 'Arrive Millfield',
          note: '',
          entries: [
            {
              item: bookingItem({
                title: 'Check in at The Grand Hotel',
                place: '42 Riverside Boulevard, Downtown, Millfield',
                startMin: 900,
              }),
            },
          ],
          rest: [],
        },
      ],
      ideas: [
        ideaItem({ title: 'Millfield night market', place: 'Old Town, Millfield' }),
      ],
    });

    const res = await applyImportPlan(repo, p, 'tester');
    const days = await repo.listDays(res.trip.id);
    const millfieldDay = days.find((d) => d.date === '2027-03-03')!;

    const items = await repo.listItems(millfieldDay.id);
    const nightMarket = items.find((i) => i.title === 'Millfield night market');
    expect(nightMarket).toBeDefined();
    expect(nightMarket!.kind).toBe('bench');
    expect(nightMarket!.dayId).toBe(millfieldDay.id);
  });

  it('(iii) prefix match: idea city "millfield countryside" matches day entries in city "millfield"', async () => {
    const p = makePlan({
      startDate: '2027-03-01',
      endDate: '2027-03-05',
      days: [
        {
          date: '2027-03-01',
          title: 'Home day',
          note: '',
          entries: [{ item: blankItem({ title: 'Pack bags', place: 'Greendale', startMin: 480 }) }],
          rest: [],
        },
        {
          date: '2027-03-03',
          title: 'Millfield day',
          note: '',
          entries: [{ item: blankItem({ title: 'Town square walk', place: 'Centre, Millfield', startMin: 540 }) }],
          rest: [],
        },
      ],
      ideas: [
        ideaItem({ title: 'Bike ride through the farms', place: 'Millfield countryside' }),
      ],
    });

    const res = await applyImportPlan(repo, p, 'tester');
    const days = await repo.listDays(res.trip.id);
    const millfieldDay = days.find((d) => d.date === '2027-03-03')!;
    const homeDay = days.find((d) => d.date === '2027-03-01')!;

    const millfieldItems = await repo.listItems(millfieldDay.id);
    const homeItems = await repo.listItems(homeDay.id);

    expect(millfieldItems.find((i) => i.title === 'Bike ride through the farms')).toBeDefined();
    expect(homeItems.find((i) => i.title === 'Bike ride through the farms')).toBeUndefined();
  });

  it('(iv) a bench idea with a suggest list lands on its first suggested day, not by city', async () => {
    const p = makePlan({
      startDate: '2027-03-01',
      endDate: '2027-03-05',
      days: [
        {
          date: '2027-03-01',
          title: 'Greendale',
          note: '',
          entries: [{ item: blankItem({ title: 'Morning at the park', place: 'Central Park, Greendale', startMin: 480 }) }],
          rest: [],
        },
        {
          date: '2027-03-03',
          title: 'Millfield',
          note: '',
          entries: [{ item: blankItem({ title: 'Museum visit', place: 'Art District, Millfield', startMin: 600 }) }],
          rest: [],
        },
        {
          date: '2027-03-04',
          title: 'Millfield day 2',
          note: '',
          entries: [{ item: blankItem({ title: 'Market day', place: 'Old Town, Millfield', startMin: 540 }) }],
          rest: [],
        },
      ],
      ideas: [
        ideaItem({
          title: 'Millfield sunset viewpoint',
          place: 'Hilltop, Millfield',
          suggest: [{ date: '2027-03-04', rank: 1, startMin: 1080 }],
        }),
      ],
    });

    const res = await applyImportPlan(repo, p, 'tester');
    const days = await repo.listDays(res.trip.id);
    const suggestedDay = days.find((d) => d.date === '2027-03-04')!;

    const items = await repo.listItems(suggestedDay.id);
    const viewpoint = items.find((i) => i.title === 'Millfield sunset viewpoint');
    expect(viewpoint).toBeDefined();
    expect(viewpoint!.dayId).toBe(suggestedDay.id);
  });

  it('(v) a bench idea whose place matches no day city falls back to the home day', async () => {
    const p = makePlan({
      startDate: '2027-03-01',
      endDate: '2027-03-05',
      days: [
        {
          date: '2027-03-01',
          title: 'Greendale departure',
          note: '',
          entries: [{ item: blankItem({ title: 'Head to airport', place: 'Airport, Greendale', startMin: 480 }) }],
          rest: [],
        },
        {
          date: '2027-03-03',
          title: 'Millfield',
          note: '',
          entries: [{ item: blankItem({ title: 'City tour', place: 'Centre, Millfield', startMin: 540 }) }],
          rest: [],
        },
      ],
      ideas: [
        ideaItem({ title: 'Explore the caves', place: 'Deep Valley, Nowhereton' }),
      ],
    });

    const res = await applyImportPlan(repo, p, 'tester');
    const days = await repo.listDays(res.trip.id);
    const homeDay = days.find((d) => d.date === '2027-03-01')!;

    const homeItems = await repo.listItems(homeDay.id);
    const caves = homeItems.find((i) => i.title === 'Explore the caves');
    expect(caves).toBeDefined();
    expect(caves!.kind).toBe('bench');
    expect(caves!.dayId).toBe(homeDay.id);
  });

  it('(vi) a bench idea with no place falls back to the home day', async () => {
    const p = makePlan({
      startDate: '2027-03-01',
      endDate: '2027-03-05',
      days: [
        {
          date: '2027-03-01',
          title: 'Greendale',
          note: '',
          entries: [{ item: blankItem({ title: 'Start the day', place: 'Central, Greendale', startMin: 480 }) }],
          rest: [],
        },
        {
          date: '2027-03-03',
          title: 'Millfield',
          note: '',
          entries: [{ item: blankItem({ title: 'Explore', place: 'Centre, Millfield', startMin: 540 }) }],
          rest: [],
        },
      ],
      ideas: [
        ideaItem({ title: 'Read a novel on a slow day', place: '' }),
      ],
    });

    const res = await applyImportPlan(repo, p, 'tester');
    const days = await repo.listDays(res.trip.id);
    const homeDay = days.find((d) => d.date === '2027-03-01')!;

    const homeItems = await repo.listItems(homeDay.id);
    const novel = homeItems.find((i) => i.title === 'Read a novel on a slow day');
    expect(novel).toBeDefined();
    expect(novel!.kind).toBe('bench');
    expect(novel!.dayId).toBe(homeDay.id);
  });
});

describe('bench idea on a flying day', () => {
  it('prefers a day with real activity in the city over the day the traveler only flies in', async () => {
    const flight = blankItem({
      type: 'booking', title: 'Flight to Millfield', place: 'Millfield', startMin: 540,
      booking: { subtype: 'flight', provider: '', reference: '', address: '', url: '', flightNumber: '', fromCode: '', toCode: '', ticketNumber: '', paidWith: '', cutoffs: [] },
    });
    const p = makePlan({
      startDate: '2027-03-01', endDate: '2027-03-05',
      days: [
        { date: '2027-03-01', title: 'Fly', note: '', entries: [{ item: flight }], rest: [] },
        { date: '2027-03-02', title: 'Millfield', note: '', entries: [{ item: blankItem({ title: 'Library', place: 'Central, Millfield', startMin: 600 }) }], rest: [] },
      ],
      ideas: [ideaItem({ title: 'River walk', place: 'Riverside, Millfield' })],
    });
    const res = await applyImportPlan(repo, p, 'tester');
    const days = await repo.listDays(res.trip.id);
    const flyDay = days.find((d) => d.date === '2027-03-01')!;
    const city = days.find((d) => d.date === '2027-03-02')!;
    expect((await repo.listItems(flyDay.id)).some((i) => i.title === 'River walk')).toBe(false);
    expect((await repo.listItems(city.id)).some((i) => i.title === 'River walk')).toBe(true);
  });
});
