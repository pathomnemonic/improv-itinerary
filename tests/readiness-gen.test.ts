import { describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Day, Item, Trip } from '../src/core/types';
import {
  countryForDay,
  entryEvents,
  generateReadiness,
  readinessForCountry,
} from '../src/core/readiness-gen';
import { ENTRY_RULES, ruleAgeDays, ruleStaleness, type EntryRule } from '../src/data/entry-rules';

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

function flight(dayId: string, toCity: string, toCode: string, over: Partial<Item> = {}): Item {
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
  return item({ dayId, kind: 'booking', title: 'Flight to ' + toCity, booking, ...over });
}

function genCheck(over: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'chk_' + seq,
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: 'Generated ' + seq,
    deadline: '2027-12-28',
    done: false,
    createdBy: 'user_1',
    createdAtISO: '2026-11-28T00:00:00.000Z',
    generated: true,
    sourceRef: 'th-tdac',
    country: 'Thailand',
    ...over,
  };
}

const rule = (id: string): EntryRule => {
  const r = ENTRY_RULES.find((x) => x.id === id);
  if (!r) throw new Error('missing seed rule ' + id);
  return r;
};

// Thailand first (flight in on Dec 28), Cambodia second (flight in on Jan 1).
const thDays = [day('day_1', '2027-12-28', 'Bangkok'), day('day_2', '2027-12-29', 'Bangkok')];
const thFlight = flight('day_1', 'Bangkok', 'BKK');
const khDays = [...thDays, day('day_3', '2028-01-01', 'Siem Reap')];
const khFlight = flight('day_3', 'Siem Reap', 'SAI');

describe('window math', () => {
  it('sets the deadline to the entry date and names the window open date', () => {
    const plan = generateReadiness(trip(), thDays, [thFlight], [], ENTRY_RULES, TODAY);
    const tdac = plan.create.find((c) => c.sourceRef === 'th-tdac');
    expect(tdac).toBeDefined();
    expect(tdac?.deadline).toBe('2027-12-28');
    expect(tdac?.title).toBe('Thailand TDAC: window opens Dec 25, due by arrival Dec 28');
    expect(tdac?.generated).toBe(true);
    expect(tdac?.country).toBe('Thailand');
    expect(tdac?.dayId).toBe('day_1');
    expect(tdac?.itemId).toBe(thFlight.id);
    expect(tdac?.done).toBe(false);
  });

  it('computes a 7 day window across the year boundary for Cambodia', () => {
    const plan = generateReadiness(trip(), khDays, [thFlight, khFlight], [], ENTRY_RULES, TODAY);
    const kh = plan.create.find((c) => c.sourceRef === 'kh-earrival');
    expect(kh?.deadline).toBe('2028-01-01');
    expect(kh?.title).toBe('Cambodia e-Arrival: window opens Dec 25, due by arrival Jan 1');
  });

  it('words an apply ahead rule as due before departure, 30 day window', () => {
    const days = [day('day_1', '2028-01-09', 'Hanoi')];
    const vnFlight = flight('day_1', 'Hanoi', 'HAN');
    const plan = generateReadiness(trip(), days, [vnFlight], [], ENTRY_RULES, TODAY);
    const vn = plan.create.find((c) => c.sourceRef === 'vn-evisa');
    expect(vn?.deadline).toBe('2028-01-09');
    expect(vn?.title).toBe('Vietnam eVisa: window opens Dec 10, due before departure Jan 9');
  });
});

describe('idempotency and resurrection', () => {
  it('creates nothing on a second run over the same itinerary', () => {
    const first = generateReadiness(trip(), khDays, [thFlight, khFlight], [], ENTRY_RULES, TODAY);
    expect(first.create.length).toBeGreaterThan(0);
    const second = generateReadiness(
      trip(),
      khDays,
      [thFlight, khFlight],
      first.create,
      ENTRY_RULES,
      TODAY,
    );
    expect(second.create).toEqual([]);
    expect(second.retire).toEqual([]);
    expect(second.keep.map((c) => c.id).sort()).toEqual(first.create.map((c) => c.id).sort());
  });

  it('never resurrects a done generated check', () => {
    const done = genCheck({ sourceRef: 'th-tdac', country: 'Thailand', done: true });
    const plan = generateReadiness(trip(), thDays, [thFlight], [done], ENTRY_RULES, TODAY);
    expect(plan.create.find((c) => c.sourceRef === 'th-tdac')).toBeUndefined();
    expect(plan.keep).toContain(done);
    expect(plan.keep.find((c) => c.id === done.id)?.done).toBe(true);
  });

  it('leaves manual checks entirely out of the plan', () => {
    const manual = genCheck({ generated: false, sourceRef: undefined, country: undefined });
    const plan = generateReadiness(trip(), thDays, [thFlight], [manual], ENTRY_RULES, TODAY);
    expect(plan.keep).not.toContain(manual);
    expect(plan.retire).not.toContain(manual);
    expect(plan.create.find((c) => c.id === manual.id)).toBeUndefined();
  });
});

describe('retirement on itinerary change', () => {
  it('retires open generated checks for a country no longer entered, keeps done ones', () => {
    const openKh = genCheck({ sourceRef: 'kh-earrival', country: 'Cambodia', done: false });
    const doneKh = genCheck({ sourceRef: 'kh-earrival', country: 'Cambodia', done: true });
    const plan = generateReadiness(trip(), thDays, [thFlight], [openKh, doneKh], ENTRY_RULES, TODAY);
    expect(plan.retire).toContain(openKh);
    expect(plan.retire).not.toContain(doneKh);
    expect(plan.keep).toContain(doneKh);
    expect(plan.create.find((c) => c.sourceRef === 'kh-earrival')).toBeUndefined();
  });
});

describe('staleness', () => {
  it('ages rules in whole days with 90 and 180 day boundaries', () => {
    const r = { ...rule('th-tdac'), verifiedAt: '2026-01-01' };
    expect(ruleAgeDays(r, '2026-04-01')).toBe(90);
    expect(ruleStaleness(r, '2026-04-01')).toBe('fresh');
    expect(ruleStaleness(r, '2026-04-02')).toBe('stale');
    expect(ruleAgeDays(r, '2026-06-30')).toBe(180);
    expect(ruleStaleness(r, '2026-06-30')).toBe('stale');
    expect(ruleStaleness(r, '2026-07-01')).toBe('expired');
  });

  it('falls back to a generic confirm check when the rule is expired', () => {
    const old = { ...rule('th-tdac'), verifiedAt: '2026-01-01' };
    const plan = generateReadiness(trip(), thDays, [thFlight], [], [old], '2026-11-28');
    expect(plan.create).toHaveLength(1);
    expect(plan.create[0].title).toBe('Confirm entry requirements for Thailand');
    expect(plan.create[0].title).not.toContain('window opens');
    expect(plan.create[0].deadline).toBe('2027-12-28');
    expect(plan.create[0].sourceRef).toBe('th-tdac');
  });

  it('names the check date in the title when the rule is stale but usable', () => {
    const stale = { ...rule('th-tdac'), verifiedAt: '2026-08-20' };
    const plan = generateReadiness(trip(), thDays, [thFlight], [], [stale], TODAY);
    expect(plan.create[0].title).toBe(
      'Thailand TDAC: window opens Dec 25, due by arrival Dec 28; rule last checked Aug 20, 2026',
    );
  });
});

describe('entry kind matching', () => {
  it('skips a flight-in only rule for a land entry, applies it for a flight', () => {
    const landDays = [day('day_1', '2027-03-12', 'Tokyo')];
    const land = generateReadiness(trip(), landDays, [], [], ENTRY_RULES, TODAY);
    expect(land.create.find((c) => c.sourceRef === 'jp-visit-japan-web')).toBeUndefined();

    const jpFlight = flight('day_1', 'Tokyo', 'HND');
    const air = generateReadiness(trip(), landDays, [jpFlight], [], ENTRY_RULES, TODAY);
    const jp = air.create.find((c) => c.sourceRef === 'jp-visit-japan-web');
    expect(jp).toBeDefined();
    expect(jp?.itemId).toBe(jpFlight.id);
    expect(jp?.title).toContain('window opens Feb 26');
  });

  it('reads the country from a day title when no item names it', () => {
    expect(countryForDay(day('day_9', '2028-01-04', 'Phnom Penh'), [])).toBe('Cambodia');
    expect(countryForDay(day('day_9', '2028-01-04', 'Somewhere unlisted'), [])).toBeNull();
  });
});

describe('readinessForCountry', () => {
  it('counts only that country generated checks, ready counting done', () => {
    const checks = [
      genCheck({ country: 'Thailand', done: true }),
      genCheck({ country: 'Thailand', done: false }),
      genCheck({ country: 'Cambodia', done: true, sourceRef: 'kh-earrival' }),
      genCheck({ country: 'Thailand', done: true, generated: false }),
    ];
    expect(readinessForCountry(checks, 'Thailand')).toEqual({ ready: 1, total: 2 });
    expect(readinessForCountry(checks, 'Cambodia')).toEqual({ ready: 1, total: 1 });
    expect(readinessForCountry(checks, 'Japan')).toEqual({ ready: 0, total: 0 });
  });
});

describe('per-arrival check keying (fix/entry-card-check-per-arrival)', () => {
  it('creates separate checks for two entries into the same country', () => {
    // Thailand on Dec 28, then Cambodia on Jan 1, then Thailand again on Jan 4.
    const days = [
      day('day_1', '2027-12-28', 'Bangkok'),
      day('day_2', '2027-12-29', 'Bangkok'),
      day('day_3', '2028-01-01', 'Siem Reap'),
      day('day_4', '2028-01-04', 'Bangkok'),
    ];
    const flights = [
      flight('day_1', 'Bangkok', 'BKK'),
      flight('day_3', 'Siem Reap', 'SAI'),
      flight('day_4', 'Bangkok', 'BKK'),
    ];

    const events = entryEvents(days, flights);
    const thEntries = events.filter((e) => e.country === 'Thailand');
    expect(thEntries).toHaveLength(2);
    expect(thEntries[0].entryDate).toBe('2027-12-28');
    expect(thEntries[1].entryDate).toBe('2028-01-04');

    const plan = generateReadiness(trip(), days, flights, [], ENTRY_RULES, TODAY);
    const tdacChecks = plan.create.filter((c) => c.sourceRef === 'th-tdac');
    expect(tdacChecks).toHaveLength(2);
    expect(tdacChecks[0].deadline).toBe('2027-12-28');
    expect(tdacChecks[1].deadline).toBe('2028-01-04');
    // Each check has a distinct id
    expect(tdacChecks[0].id).not.toBe(tdacChecks[1].id);
  });

  it('completing the first entry check does not satisfy the second', () => {
    const days = [
      day('day_1', '2027-12-28', 'Bangkok'),
      day('day_3', '2028-01-01', 'Siem Reap'),
      day('day_4', '2028-01-04', 'Bangkok'),
    ];
    const flights = [
      flight('day_1', 'Bangkok', 'BKK'),
      flight('day_3', 'Siem Reap', 'SAI'),
      flight('day_4', 'Bangkok', 'BKK'),
    ];

    // First run creates two Thailand TDAC checks
    const first = generateReadiness(trip(), days, flights, [], ENTRY_RULES, TODAY);
    const tdacChecks = first.create.filter((c) => c.sourceRef === 'th-tdac');
    expect(tdacChecks).toHaveLength(2);

    // Mark the first one done
    const doneFirst = { ...tdacChecks[0], done: true };
    const allExisting = first.create.map((c) =>
      c.id === doneFirst.id ? doneFirst : c,
    );

    // Second run: the done check is kept, the open check is kept, nothing new
    const second = generateReadiness(trip(), days, flights, allExisting, ENTRY_RULES, TODAY);
    expect(second.create).toEqual([]);
    expect(second.retire).toEqual([]);
    // Both Thailand TDAC checks are kept
    const keptTdac = second.keep.filter((c) => c.sourceRef === 'th-tdac');
    expect(keptTdac).toHaveLength(2);
    expect(keptTdac.find((c) => c.deadline === '2027-12-28')?.done).toBe(true);
    expect(keptTdac.find((c) => c.deadline === '2028-01-04')?.done).toBe(false);
  });

  it('retires an open re-entry check when the re-entry is removed from the itinerary', () => {
    const days = [
      day('day_1', '2027-12-28', 'Bangkok'),
      day('day_3', '2028-01-01', 'Siem Reap'),
      day('day_4', '2028-01-04', 'Bangkok'),
    ];
    const flights = [
      flight('day_1', 'Bangkok', 'BKK'),
      flight('day_3', 'Siem Reap', 'SAI'),
      flight('day_4', 'Bangkok', 'BKK'),
    ];

    const first = generateReadiness(trip(), days, flights, [], ENTRY_RULES, TODAY);
    const tdacChecks = first.create.filter((c) => c.sourceRef === 'th-tdac');
    expect(tdacChecks).toHaveLength(2);

    // Now the itinerary drops the re-entry: only Dec 28 Thailand, then Cambodia
    const shorterDays = [
      day('day_1', '2027-12-28', 'Bangkok'),
      day('day_2', '2027-12-29', 'Bangkok'),
      day('day_3', '2028-01-01', 'Siem Reap'),
    ];
    const shorterFlights = [
      flight('day_1', 'Bangkok', 'BKK'),
      flight('day_3', 'Siem Reap', 'SAI'),
    ];

    const second = generateReadiness(trip(), shorterDays, shorterFlights, first.create, ENTRY_RULES, TODAY);
    // The Jan 4 Thailand check should be retired (open, obligation gone)
    const retiredTdac = second.retire.filter((c) => c.sourceRef === 'th-tdac');
    expect(retiredTdac).toHaveLength(1);
    expect(retiredTdac[0].deadline).toBe('2028-01-04');
    // The Dec 28 Thailand check is kept
    const keptTdac = second.keep.filter((c) => c.sourceRef === 'th-tdac');
    expect(keptTdac).toHaveLength(1);
    expect(keptTdac[0].deadline).toBe('2027-12-28');
  });
});
