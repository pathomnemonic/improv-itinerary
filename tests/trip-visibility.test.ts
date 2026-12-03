import { describe, expect, it } from 'vitest';
import { isQaFixtureTrip, visibleTripsForHome } from '../src/ui/trip-visibility';
import type { Trip } from '../src/core/types';

function trip(id: string, title: string): Trip {
  return {
    id,
    title,
    startDate: '2027-05-14',
    endDate: '2027-05-18',
    destinations: ['Lisbon'],
    createdBy: 'tester',
    createdAtISO: '2026-11-30T00:00:00Z',
  };
}

describe('QA fixture trip gate (UI phase 3)', () => {
  it('hides proof and fixture trips from the home list', () => {
    expect(isQaFixtureTrip(trip('trip-1', 'Empty proof trip'))).toBe(true);
    expect(isQaFixtureTrip(trip('trip-2', 'No days proof trip'))).toBe(true);
    expect(isQaFixtureTrip(trip('trip-3', 'Blank proof trip'))).toBe(true);
    expect(isQaFixtureTrip(trip('fixture-kyoto', 'Kyoto in autumn'))).toBe(true);
    expect(isQaFixtureTrip(trip('trip-4', 'QA sandbox'))).toBe(true);
  });

  it('keeps real and sample trips visible', () => {
    expect(isQaFixtureTrip(trip('trip-5', "Maya's long weekend in Lisbon"))).toBe(false);
    expect(isQaFixtureTrip(trip('trip-6', 'Lisbon and Porto'))).toBe(false);
    // A word that merely contains a gated word is not a gate hit.
    expect(isQaFixtureTrip(trip('trip-7', 'Waterproofing the Algarve coast'))).toBe(false);
  });

  it('does not hide trips where a gated word appears in ordinary English context', () => {
    // Hyphenated compound: "proof" after a hyphen is not a scaffold marker.
    expect(isQaFixtureTrip(trip('trip-10', 'Weather-proof weekend'))).toBe(false);
    // "proof" used in an ordinary phrase, not as "<word> proof trip".
    expect(isQaFixtureTrip(trip('trip-11', 'Proof of concept vacation'))).toBe(false);
    // "QA" used in an ordinary travel context, not followed by a scaffold noun.
    expect(isQaFixtureTrip(trip('trip-12', 'QA conference trip'))).toBe(false);
  });

  it('still hides scaffold titles regardless of casing', () => {
    expect(isQaFixtureTrip(trip('trip-20', 'EMPTY PROOF TRIP'))).toBe(true);
    expect(isQaFixtureTrip(trip('trip-21', 'qa Sandbox'))).toBe(true);
    expect(isQaFixtureTrip(trip('trip-22', 'Fixture reset run'))).toBe(true);
  });

  it('still hides trips matched by the id prefix arm', () => {
    expect(isQaFixtureTrip(trip('fixture-kyoto', 'Kyoto in autumn'))).toBe(true);
    expect(isQaFixtureTrip(trip('qa-test-1', 'Some normal title'))).toBe(true);
    expect(isQaFixtureTrip(trip('proof-run-5', 'Another normal title'))).toBe(true);
  });

  it('filters a mixed list, preserving order', () => {
    const trips = [
      trip('trip-1', 'Empty proof trip'),
      trip('trip-5', "Maya's long weekend in Lisbon"),
      trip('trip-2', 'No days proof trip'),
      trip('trip-6', 'Lisbon and Porto'),
    ];
    expect(visibleTripsForHome(trips).map((t) => t.id)).toEqual(['trip-5', 'trip-6']);
  });

  it('filters a mixed list including former false positives, preserving order', () => {
    const trips = [
      trip('trip-1', 'Empty proof trip'),
      trip('trip-10', 'Weather-proof weekend'),
      trip('trip-11', 'Proof of concept vacation'),
      trip('trip-5', "Maya's long weekend in Lisbon"),
      trip('trip-12', 'QA conference trip'),
      trip('trip-4', 'QA sandbox'),
      trip('trip-6', 'Lisbon and Porto'),
    ];
    expect(visibleTripsForHome(trips).map((t) => t.id)).toEqual([
      'trip-10',
      'trip-11',
      'trip-5',
      'trip-12',
      'trip-6',
    ]);
  });
});
