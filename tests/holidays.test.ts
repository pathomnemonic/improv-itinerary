// Public holidays: the country table covers exactly the catalog
// countries and never guesses, place names resolve through the
// catalog the way forecast places do, the Nager.Date mapping keeps
// public holidays only and returns nothing on malformed input, and
// the day context names the holiday and flags only catalog backed
// bookings and anchors. The provider is tested with a fake fetch:
// a canned payload parses, a failure resolves to an empty list,
// and a second call is served from cache.

import {
  countryCodeForCountry,
  countryCodeForPlace,
  holidayContextForDay,
  holidaysFromNager,
  type PublicHoliday,
} from '../src/core/holidays';
import { NagerHolidayProvider } from '../src/services/holidays';
import type { Day, Item } from '../src/core/types';
import { it as test } from 'vitest';
import assert from 'node:assert/strict';

test('country codes: catalog countries map to their ISO codes', () => {
  assert.equal(countryCodeForCountry('Portugal'), 'PT');
  assert.equal(countryCodeForCountry('Japan'), 'JP');
  assert.equal(countryCodeForCountry('Türkiye'), 'TR');
  assert.equal(countryCodeForCountry('United Kingdom'), 'GB');
  assert.equal(countryCodeForCountry('United States'), 'US');
  assert.equal(countryCodeForCountry('South Korea'), 'KR');
  assert.equal(countryCodeForCountry('Netherlands'), 'NL');
  assert.equal(countryCodeForCountry('Thailand'), 'TH');
});

test('country codes: an unknown country returns null, never a guess', () => {
  assert.equal(countryCodeForCountry('Atlantis'), null);
  assert.equal(countryCodeForCountry('Canada'), null);
  assert.equal(countryCodeForCountry(''), null);
});

test('place resolution: exact city and a city named inside the string', () => {
  assert.equal(countryCodeForPlace('Lisbon'), 'PT');
  assert.equal(countryCodeForPlace('Kyoto'), 'JP');
  assert.equal(countryCodeForPlace('Bangkok arrival'), 'TH');
  // The longest city named inside the string wins.
  assert.equal(countryCodeForPlace('Day trip from Mexico City'), 'MX');
  assert.equal(countryCodeForPlace('Hong Kong'), 'CN');
  assert.equal(countryCodeForPlace('Singapore'), 'SG');
  assert.equal(countryCodeForPlace('Reykjavik'), 'IS');
});

test('place resolution: a place outside the catalog returns null', () => {
  assert.equal(countryCodeForPlace('Nowhereville'), null);
  assert.equal(countryCodeForPlace(''), null);
});

const NAGER_PAYLOAD = [
  {
    date: '2027-01-01',
    localName: '元日',
    name: "New Year's Day",
    countryCode: 'JP',
    global: true,
    types: ['Public'],
  },
  {
    date: '2027-01-02',
    localName: 'Bank day',
    name: 'Bank Holiday',
    countryCode: 'JP',
    global: true,
    types: ['Bank'],
  },
  {
    date: '2027-05-03',
    localName: '憲法記念日',
    name: 'Constitution Memorial Day',
    countryCode: 'JP',
    global: true,
    // No types field: kept, per the parser's rule.
  },
];

test('nager parsing: Public kept, non Public dropped, typeless kept', () => {
  const holidays = holidaysFromNager(NAGER_PAYLOAD);
  assert.deepEqual(
    holidays.map((h) => h.name),
    ["New Year's Day", 'Constitution Memorial Day'],
  );
  assert.deepEqual(holidays[0], {
    date: '2027-01-01',
    name: "New Year's Day",
    localName: '元日',
    countryCode: 'JP',
  });
});

test('nager parsing: malformed input returns an empty list', () => {
  assert.deepEqual(holidaysFromNager(null), []);
  assert.deepEqual(holidaysFromNager('not json'), []);
  assert.deepEqual(holidaysFromNager({ holidays: [] }), []);
  assert.deepEqual(holidaysFromNager([null, 42, { date: '2027-01-01' }]), []);
});

const DAY: Day = {
  id: 'day_1',
  tripId: 'trip_1',
  date: '2027-05-03',
  title: 'Kyoto',
  note: '',
};

function makeItem(overrides: Partial<Item>): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Kinkaku-ji (Golden Pavilion)',
    notes: '',
    startMin: 540,
    endMin: 600,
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
    createdAtISO: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

const CONSTITUTION_DAY: PublicHoliday = {
  date: '2027-05-03',
  name: 'Constitution Memorial Day',
  localName: '憲法記念日',
  countryCode: 'JP',
};

test('day context: a holiday names itself and flags a catalog backed booking', () => {
  const ctx = holidayContextForDay({
    day: DAY,
    items: [makeItem({})],
    holidays: [CONSTITUTION_DAY],
  });
  assert.deepEqual(ctx.holidays, [CONSTITUTION_DAY]);
  assert.equal(
    ctx.contextLine,
    'Constitution Memorial Day is a public holiday today.',
  );
  assert.equal(ctx.closureFlags.length, 1);
  assert.equal(ctx.closureFlags[0].itemId, 'item_1');
  assert.equal(ctx.closureFlags[0].holidayName, 'Constitution Memorial Day');
  assert.match(ctx.closureFlags[0].line, /public holiday/);
  assert.match(ctx.closureFlags[0].line, /may be closed or on holiday hours/);
});

test('day context: a day with no holiday has no line and no flags', () => {
  const ctx = holidayContextForDay({
    day: DAY,
    items: [makeItem({})],
    holidays: [
      { ...CONSTITUTION_DAY, date: '2027-05-04', name: 'Greenery Day' },
    ],
  });
  assert.deepEqual(ctx.holidays, []);
  assert.equal(ctx.contextLine, null);
  assert.deepEqual(ctx.closureFlags, []);
});

test('day context: no catalog place means no flag, and a placed bench idea at a catalog place is flagged', () => {
  const ctx = holidayContextForDay({
    day: DAY,
    items: [
      makeItem({ id: 'item_x', title: 'Aunt Keiko’s house visit' }),
      // Any place bearing item gets the warning, bench ideas included.
      makeItem({ id: 'item_b', kind: 'bench', title: 'Kinkaku-ji (Golden Pavilion)' }),
    ],
    holidays: [CONSTITUTION_DAY],
  });
  assert.equal(ctx.contextLine, 'Constitution Memorial Day is a public holiday today.');
  assert.deepEqual(ctx.closureFlags.map((f) => f.itemId), ['item_b']);
});

test('provider: a canned Nager payload parses through the fake fetch', async () => {
  const provider = new NagerHolidayProvider(async (url: string) => {
    assert.match(url, /date\.nager\.at\/api\/v3\/PublicHolidays\/2027\/JP/);
    return { ok: true, json: async () => NAGER_PAYLOAD };
  });
  const holidays = await provider.holidaysFor('JP', 2027);
  assert.deepEqual(
    holidays.map((h) => h.name),
    ["New Year's Day", 'Constitution Memorial Day'],
  );
});

test('provider: a failing fetch resolves to an empty list', async () => {
  const throwing = new NagerHolidayProvider(async () => {
    throw new Error('offline');
  });
  assert.deepEqual(await throwing.holidaysFor('JP', 2027), []);
  const notOk = new NagerHolidayProvider(async () => ({
    ok: false,
    json: async () => null,
  }));
  assert.deepEqual(await notOk.holidaysFor('JP', 2027), []);
});

test('provider: a second call is served from cache, fetch called once', async () => {
  let fetches = 0;
  const provider = new NagerHolidayProvider(async () => {
    fetches += 1;
    return { ok: true, json: async () => NAGER_PAYLOAD };
  });
  const first = await provider.holidaysFor('JP', 2027);
  const second = await provider.holidaysFor('JP', 2027);
  assert.equal(fetches, 1);
  assert.deepEqual(second, first);
});

import { describe, it, expect } from 'vitest';
import { countryCodeForCountry as ccc, countryCodeForPlace as ccp, holidaysFromNager as hfn } from '../src/core/holidays';
import { NagerHolidayProvider as NHP } from '../src/services/holidays';

describe('holidays hardening', () => {
  it('resolves Turkey, Peru, Bolivia, Ecuador and refuses a US state place', () => {
    expect(ccc('Turkey')).toBe('TR');
    expect(ccc('Peru')).toBe('PE');
    expect(ccc('Bolivia')).toBe('BO');
    expect(ccc('Ecuador')).toBe('EC');
    expect(ccp('Paris, TX')).toBeNull();
    expect(ccp('Istanbul, Turkey')).toBe('TR');
  });
  it('keeps an empty types list, rejects an impossible date and trims names', () => {
    const rows = hfn([
      { date: '2027-12-25', name: ' Christmas ', localName: 'Jul', countryCode: 'NO', types: [] },
      { date: '2027-02-31', name: 'Nope', localName: 'Nope', countryCode: 'NO' },
      { date: '2027-05-17', name: '   ', localName: 'x', countryCode: 'NO' },
    ]);
    expect(rows.map((r) => r.name)).toEqual(['Christmas']);
  });
  it('shares one request, backs off after a failure, serves the last list when a refresh fails, and skips out of range years', async () => {
    let calls = 0;
    let fail = false;
    const p = new NHP(async () => {
      calls += 1;
      if (fail) return { ok: false, json: async () => ({}) };
      return { ok: true, json: async () => [{ date: '2027-05-17', name: 'Constitution Day', localName: 'Grunnlovsdagen', countryCode: 'NO' }] };
    });
    const [a, b] = await Promise.all([p.holidaysFor('NO', 2027), p.holidaysFor('NO', 2027)]);
    expect(a).toEqual(b);
    expect(calls).toBe(1);
    expect(await p.holidaysFor('NO', 1800)).toEqual([]);
    expect(calls).toBe(1);
    fail = true;
    expect(await p.holidaysFor('SE', 2027)).toEqual([]);
    expect(await p.holidaysFor('SE', 2027)).toEqual([]);
    expect(calls).toBe(2);
  });
});

describe('holidays persistence and shared aliases', () => {
  it('a reload within the TTL serves holidays without a fetch', async () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    let calls = 0;
    const fetchFn = async () => {
      calls += 1;
      return { ok: true, json: async () => [{ date: '2027-05-17', name: 'Constitution Day', localName: 'Grunnlovsdagen', countryCode: 'NO' }] };
    };
    const first = new NHP(fetchFn, { storage });
    await first.holidaysFor('NO', 2027);
    expect(calls).toBe(1);
    const second = new NHP(fetchFn, { storage });
    expect((await second.holidaysFor('NO', 2027)).length).toBe(1);
    expect(calls).toBe(1);
    mem.set('improv-itinerary.holidays-cache', '{not json');
    const third = new NHP(fetchFn, { storage });
    await third.holidaysFor('NO', 2027);
    expect(calls).toBe(2);
  });

  it('holidays and forecast read one alias table', async () => {
    const { CITY_ALIASES } = await import('../src/core/city-aliases');
    expect(CITY_ALIASES['new york']).toBe('New York City');
    const fs = await import('node:fs');
    for (const f of ['src/core/holidays.ts', 'src/core/forecast.ts']) {
      expect(fs.readFileSync(f, 'utf8')).not.toMatch(/const CITY_ALIASES/);
    }
  });
});
