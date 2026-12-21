import { describe, expect, it } from 'vitest';
import { jetLagFor, jetLagPlanFor } from '../src/core/jet-lag';

const flight = (from: string, to: string, dep: string, arr: string, toCity = to) =>
  ({
    id: 'f-' + from + to,
    kind: 'booking',
    title: 'Flight',
    status: 'planned',
    booking: { subtype: 'flight', fromCode: from, toCode: to, departureUtc: dep, arrivalUtc: arr, toCity },
  }) as never;

// --- G4: eastbound 8h shift vs westbound 8h shift ---
describe('G4: east vs west plans differ', () => {
  // JFK to BKK: east, about 12 hours shift. Arrives morning local.
  // Using DEL (UTC+5:30) from JFK (UTC-5) = about 10.5 hours east
  // Let's use JFK to BKK: JFK is UTC-5, BKK is UTC+7 = 12 hours east
  const eastFlight = flight(
    'JFK', 'BKK',
    '2027-05-14T01:00:00Z', // departs JFK evening (UTC 01:00 = 8PM ET)
    '2027-05-15T05:00:00Z', // arrives BKK noon local (UTC 05:00 = 12 noon BKK)
    'Bangkok',
  );

  // BKK to JFK: west, 12 hours west
  const westFlight = flight(
    'BKK', 'JFK',
    '2027-05-20T03:00:00Z', // departs BKK morning (UTC 03:00 = 10AM BKK)
    '2027-05-20T15:00:00Z', // arrives JFK morning (UTC 15:00 = 10AM ET)
    'New York',
  );

  it('eastbound day 1 plan contains morning daylight suggestion and sleep aim', () => {
    const plan = jetLagPlanFor([eastFlight], '2027-05-15');
    expect(plan).not.toBeNull();
    expect(plan!.dayNumber).toBe(1);
    expect(plan!.hours).toBeGreaterThan(0); // east
    const texts = plan!.entries.map((e) => e.suggestion);
    expect(texts.some((t) => t.toLowerCase().includes('morning') && t.toLowerCase().includes('light'))).toBe(true);
    expect(texts.some((t) => t.toLowerCase().includes('sleep'))).toBe(true);
  });

  it('westbound day 1 plan has evening light, not morning', () => {
    const plan = jetLagPlanFor([westFlight], '2027-05-20');
    expect(plan).not.toBeNull();
    expect(plan!.dayNumber).toBe(1);
    expect(plan!.hours).toBeLessThan(0); // west
    const texts = plan!.entries.map((e) => e.suggestion);
    expect(texts.some((t) => t.toLowerCase().includes('evening') && t.toLowerCase().includes('light'))).toBe(true);
    // Morning light should be avoided, not sought
    expect(texts.some((t) => t.toLowerCase().includes('avoid') && t.toLowerCase().includes('morning'))).toBe(true);
  });

  it('the two plans differ', () => {
    const eastPlan = jetLagPlanFor([eastFlight], '2027-05-15');
    const westPlan = jetLagPlanFor([westFlight], '2027-05-20');
    expect(eastPlan).not.toBeNull();
    expect(westPlan).not.toBeNull();
    expect(JSON.stringify(eastPlan!.entries)).not.toBe(JSON.stringify(westPlan!.entries));
  });
});

// --- G5: 2 hour shift and unknown zone produce no plan ---
describe('G5: no plan for small shift or unknown zone', () => {
  it('a 2 hour shift produces no plan', () => {
    // JFK to ORD: same time zone, tiny shift
    const short = flight('JFK', 'ORD', '2027-05-14T12:00:00Z', '2027-05-14T15:00:00Z');
    expect(jetLagPlanFor([short], '2027-05-14')).toBeNull();
  });

  it('an unknown zone flight produces no plan', () => {
    const unknown = flight('QQQ', 'LIS', '2027-05-14T22:00:00Z', '2027-05-15T05:30:00Z');
    expect(jetLagPlanFor([unknown], '2027-05-15')).toBeNull();
  });

  it('negative control: jetLagFor note alone carries no plan entries', () => {
    // The original jetLagFor returns a finding, but it has no plan property
    const eastFlight = flight(
      'JFK', 'BKK',
      '2027-05-14T01:00:00Z',
      '2027-05-15T05:00:00Z',
      'Bangkok',
    );
    const finding = jetLagFor([eastFlight], '2027-05-15');
    expect(finding).not.toBeNull();
    // The finding object has no 'entries' or 'plan' property: it is just a note
    expect('entries' in (finding as object)).toBe(false);
  });
});

// Existing jet-lag tests still pass (kept as regression)
describe('existing jet lag behavior preserved', () => {
  const east = flight('JFK', 'LIS', '2027-05-14T22:00:00Z', '2027-05-15T05:30:00Z', 'Lisbon');

  it('notes the landing day and the two after', () => {
    expect(jetLagFor([east], '2027-05-15')!.dayNumber).toBe(1);
    expect(jetLagFor([east], '2027-05-17')!.dayNumber).toBe(3);
  });

  it('says nothing before or after the window', () => {
    expect(jetLagFor([east], '2027-05-14')).toBeNull();
    expect(jetLagFor([east], '2027-05-18')).toBeNull();
  });
});
