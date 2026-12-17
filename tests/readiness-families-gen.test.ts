import { describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item, Trip } from '../src/core/types';
import {
  generateFamilyReadiness,
  familyReadinessForCountry,
  overallFamilyReadiness,
  checksForFamily,
} from '../src/core/readiness-families-gen';
import {
  READINESS_RULES,
  FREE_FAMILIES,
  ALL_FAMILIES,
  type ReadinessFamily,
  type ReadinessRule,
} from '../src/data/readiness-rules';

const TODAY = '2026-11-28';

function trip(over: Partial<Trip> = {}): Trip {
  return {
    id: 'trip_1',
    title: 'Test trip',
    startDate: '2027-12-28',
    endDate: '2028-01-15',
    destinations: ['Thailand', 'Cambodia'],
    createdBy: 'user_1',
    createdAtISO: '2026-11-01T00:00:00.000Z',
    ...over,
  };
}

function day(id: string, date: string, title: string): Day {
  return { id, tripId: 'trip_1', date, title, note: '' };
}

let seq = 0;
function item(over: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'itm_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + seq,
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
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00.000Z',
    ...over,
  };
}

function flight(
  dayId: string,
  toCity: string,
  toCode: string,
  over: Partial<Item> = {},
): Item {
  const booking: BookingDetails = {
    subtype: 'flight',
    provider: 'Test Air',
    reference: 'TESTF1',
    address: '',
    cutoffs: [],
    carrier: 'TA',
    flightNumber: '100',
    fromCity: 'Phoenix',
    toCity,
    fromCode: 'PHX',
    toCode,
  };
  return item({
    dayId,
    kind: 'booking',
    title: 'Flight to ' + toCity,
    booking,
    ...over,
  });
}

function genFamilyCheck(over: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'fchk_' + seq,
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: 'Family generated ' + seq,
    deadline: '2027-12-28',
    done: false,
    createdBy: 'user_1',
    createdAtISO: '2026-11-28T00:00:00.000Z',
    generated: true,
    sourceRef: 'vax-th-hepab',
    country: 'Thailand',
    ...over,
  };
}

const thDays = [
  day('day_1', '2027-12-28', 'Bangkok'),
  day('day_2', '2027-12-29', 'Bangkok'),
];
const thFlight = flight('day_1', 'Bangkok', 'BKK');
const khDays = [
  ...thDays,
  day('day_3', '2028-01-01', 'Siem Reap'),
];
const khFlight = flight('day_3', 'Siem Reap', 'SAI');

describe('family readiness generation — basic', () => {
  it('creates vaccination, cash, and packing checks for Thailand (free families)', () => {
    const plan = generateFamilyReadiness(
      trip(),
      thDays,
      [thFlight],
      [],
      FREE_FAMILIES,
      TODAY,
    );
    expect(plan.create.length).toBeGreaterThan(0);
    // Every created check should be for Thailand
    for (const c of plan.create) {
      expect(c.country).toBe('Thailand');
      expect(c.generated).toBe(true);
    }
    // Should have vaccination items
    const vaxRuleIds = READINESS_RULES
      .filter((r) => r.family === 'vaccination' && r.country === 'Thailand')
      .map((r) => r.id);
    for (const rid of vaxRuleIds) {
      expect(plan.create.find((c) => c.sourceRef === rid)).toBeDefined();
    }
    // Should NOT have esim or insurance (not in free families)
    const esimRuleIds = READINESS_RULES
      .filter((r) => r.family === 'esim' && r.country === 'Thailand')
      .map((r) => r.id);
    for (const rid of esimRuleIds) {
      expect(plan.create.find((c) => c.sourceRef === rid)).toBeUndefined();
    }
  });

  it('creates all five families when ALL_FAMILIES is passed', () => {
    const plan = generateFamilyReadiness(
      trip(),
      thDays,
      [thFlight],
      [],
      ALL_FAMILIES,
      TODAY,
    );
    const families = new Set<string>();
    const ruleMap = new Map<string, ReadinessFamily>();
    for (const r of READINESS_RULES) ruleMap.set(r.id, r.family);
    for (const c of plan.create) {
      const fam = c.sourceRef ? ruleMap.get(c.sourceRef) : undefined;
      if (fam) families.add(fam);
    }
    // Thailand has rules for all five families
    expect(families.has('vaccination')).toBe(true);
    expect(families.has('esim')).toBe(true);
    expect(families.has('cash')).toBe(true);
    expect(families.has('insurance')).toBe(true);
    expect(families.has('packing')).toBe(true);
  });

  it('creates checks for multiple countries', () => {
    const plan = generateFamilyReadiness(
      trip(),
      khDays,
      [thFlight, khFlight],
      [],
      FREE_FAMILIES,
      TODAY,
    );
    const countries = new Set(plan.create.map((c) => c.country));
    expect(countries.has('Thailand')).toBe(true);
    expect(countries.has('Cambodia')).toBe(true);
  });
});

describe('family readiness — idempotency and resurrection', () => {
  it('creates nothing on a second run over the same itinerary', () => {
    const first = generateFamilyReadiness(
      trip(),
      thDays,
      [thFlight],
      [],
      FREE_FAMILIES,
      TODAY,
    );
    expect(first.create.length).toBeGreaterThan(0);
    const second = generateFamilyReadiness(
      trip(),
      thDays,
      [thFlight],
      first.create,
      FREE_FAMILIES,
      TODAY,
    );
    expect(second.create).toEqual([]);
    expect(second.retire).toEqual([]);
    expect(second.keep.map((c) => c.id).sort()).toEqual(
      first.create.map((c) => c.id).sort(),
    );
  });

  it('never resurrects a done generated check', () => {
    const done = genFamilyCheck({
      sourceRef: 'vax-th-hepab',
      country: 'Thailand',
      done: true,
    });
    const plan = generateFamilyReadiness(
      trip(),
      thDays,
      [thFlight],
      [done],
      FREE_FAMILIES,
      TODAY,
    );
    expect(
      plan.create.find((c) => c.sourceRef === 'vax-th-hepab'),
    ).toBeUndefined();
    expect(plan.keep).toContain(done);
    expect(plan.keep.find((c) => c.id === done.id)?.done).toBe(true);
  });

  it('leaves manual checks entirely out of the plan', () => {
    const manual = genFamilyCheck({
      generated: false,
      sourceRef: undefined,
      country: undefined,
    });
    const plan = generateFamilyReadiness(
      trip(),
      thDays,
      [thFlight],
      [manual],
      FREE_FAMILIES,
      TODAY,
    );
    expect(plan.keep).not.toContain(manual);
    expect(plan.retire).not.toContain(manual);
    expect(
      plan.create.find((c) => c.id === manual.id),
    ).toBeUndefined();
  });
});

describe('family readiness — retirement on itinerary change', () => {
  it('retires open generated checks for a country no longer entered, keeps done ones', () => {
    const openKh = genFamilyCheck({
      sourceRef: 'vax-kh-hepab',
      country: 'Cambodia',
      done: false,
      deadline: '2028-01-01',
    });
    const doneKh = genFamilyCheck({
      sourceRef: 'vax-kh-rabies',
      country: 'Cambodia',
      done: true,
      deadline: '2028-01-01',
    });
    // Run with Thailand only (Cambodia removed)
    const plan = generateFamilyReadiness(
      trip(),
      thDays,
      [thFlight],
      [openKh, doneKh],
      FREE_FAMILIES,
      TODAY,
    );
    expect(plan.retire).toContain(openKh);
    expect(plan.retire).not.toContain(doneKh);
    expect(plan.keep).toContain(doneKh);
  });
});

describe('family readiness — staleness', () => {
  it('falls back to a generic confirm check when the rule is expired', () => {
    const old: ReadinessRule = {
      ...READINESS_RULES.find((r) => r.id === 'vax-th-hepab')!,
      checkedAt: '2026-01-01',
    };
    const plan = generateFamilyReadiness(
      trip(),
      thDays,
      [thFlight],
      [],
      FREE_FAMILIES,
      '2026-11-28',
      [old],
    );
    expect(plan.create).toHaveLength(1);
    expect(plan.create[0].title).toBe(
      'Confirm vaccination readiness for Thailand',
    );
    expect(plan.create[0].sourceRef).toBe('vax-th-hepab');
  });

  it('names the check date in the title when the rule is stale', () => {
    const stale: ReadinessRule = {
      ...READINESS_RULES.find((r) => r.id === 'vax-th-hepab')!,
      checkedAt: '2026-08-20',
    };
    const plan = generateFamilyReadiness(
      trip(),
      thDays,
      [thFlight],
      [],
      FREE_FAMILIES,
      TODAY,
      [stale],
    );
    expect(plan.create[0].title).toContain(
      'info last checked Aug 20, 2026',
    );
  });
});

describe('family readiness — season filtering', () => {
  it('skips a seasonal rule when the entry month does not match', () => {
    // Thailand rain pack item is season 5,6,7,8,9,10; Dec entry skips it
    const plan = generateFamilyReadiness(
      trip(),
      thDays,
      [thFlight],
      [],
      FREE_FAMILIES,
      TODAY,
    );
    expect(
      plan.create.find((c) => c.sourceRef === 'pack-th-rain'),
    ).toBeUndefined();
  });

  it('includes a seasonal rule when the entry month matches', () => {
    const julyDays = [day('day_1', '2028-07-10', 'Bangkok')];
    const julyFlight = flight('day_1', 'Bangkok', 'BKK');
    const plan = generateFamilyReadiness(
      trip({ startDate: '2028-07-10', endDate: '2028-07-20' }),
      julyDays,
      [julyFlight],
      [],
      FREE_FAMILIES,
      TODAY,
    );
    expect(
      plan.create.find((c) => c.sourceRef === 'pack-th-rain'),
    ).toBeDefined();
  });
});

describe('familyReadinessForCountry', () => {
  it('counts per-family for one country', () => {
    const checks = [
      genFamilyCheck({
        sourceRef: 'vax-th-hepab',
        country: 'Thailand',
        done: true,
      }),
      genFamilyCheck({
        sourceRef: 'vax-th-typhoid',
        country: 'Thailand',
        done: false,
      }),
      genFamilyCheck({
        sourceRef: 'cash-th-baht',
        country: 'Thailand',
        done: true,
      }),
      genFamilyCheck({
        sourceRef: 'vax-kh-hepab',
        country: 'Cambodia',
        done: true,
      }),
    ];
    const result = familyReadinessForCountry(checks, 'Thailand');
    expect(result.get('vaccination')).toEqual({ ready: 1, total: 2 });
    expect(result.get('cash')).toEqual({ ready: 1, total: 1 });
    expect(result.has('esim')).toBe(false);
  });
});

describe('overallFamilyReadiness', () => {
  it('counts across all countries for the trip', () => {
    const checks = [
      genFamilyCheck({
        sourceRef: 'vax-th-hepab',
        country: 'Thailand',
        done: true,
      }),
      genFamilyCheck({
        sourceRef: 'vax-kh-hepab',
        country: 'Cambodia',
        done: false,
      }),
      genFamilyCheck({
        sourceRef: 'cash-th-baht',
        country: 'Thailand',
        done: true,
      }),
    ];
    const result = overallFamilyReadiness(checks, 'trip_1');
    expect(result.get('vaccination')).toEqual({ ready: 1, total: 2 });
    expect(result.get('cash')).toEqual({ ready: 1, total: 1 });
  });
});

describe('checksForFamily', () => {
  it('returns only checks for the specified family', () => {
    const checks = [
      genFamilyCheck({ sourceRef: 'vax-th-hepab', country: 'Thailand' }),
      genFamilyCheck({ sourceRef: 'cash-th-baht', country: 'Thailand' }),
      genFamilyCheck({ sourceRef: 'vax-kh-hepab', country: 'Cambodia' }),
    ];
    const vax = checksForFamily(checks, 'trip_1', 'vaccination');
    expect(vax).toHaveLength(2);
    expect(vax.every((c) => c.sourceRef?.startsWith('vax-'))).toBe(true);
    const cash = checksForFamily(checks, 'trip_1', 'cash');
    expect(cash).toHaveLength(1);
  });
});
