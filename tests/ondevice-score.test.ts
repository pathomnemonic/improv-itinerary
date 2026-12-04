import { describe, expect, it } from 'vitest';
import { EXPECTED_BOOKINGS, OUT_OF_SCOPE_COUNT, scoreCase, travelerKey } from '../src/dev/ondevice-score';
import type { ParsedFlight, ParsedStay } from '../src/parse/tier1';

// The scoring harness's scorer, verified locally with fabricated
// parser outcomes (the harness itself runs only on a real device).
// Expectations mirror the round 2 report's per booking table.

const NH402: ParsedFlight = {
  kind: 'flight',
  carrier: 'NH',
  carrierName: 'Nordhavn Air',
  flightNumber: 'NH402',
  fromCode: 'OSL',
  toCode: 'FAE',
  fromCity: 'Oslo Gardermoen',
  toCity: 'Vágar Airport',
  dateIso: '2027-05-12',
  departMin: 14 * 60 + 25,
  arriveMin: 15 * 60 + 10,
  arriveDateIso: '2027-05-12',
  terminal: 'D',
  reference: 'K9L2QP',
  departureUtc: '2027-05-12T12:25:00.000Z',
  arrivalUtc: null,
};

const STAY: ParsedStay = {
  kind: 'hotel',
  propertyName: 'Guesthouse Undir Kletti',
  provider: 'Hotel',
  checkInDate: '2027-05-12',
  checkOutDate: '2027-05-15',
  nights: 3,
  reference: '88412-FO',
  roomType: 'Single Attic Room',
};

describe('on device score harness: expectations and scoring', () => {
  it('expects exactly the 10 in scope flight and stay bookings', () => {
    expect(EXPECTED_BOOKINGS).toHaveLength(10);
    expect(EXPECTED_BOOKINGS.filter((e) => e.kind === 'flight')).toHaveLength(6);
    expect(EXPECTED_BOOKINGS.filter((e) => e.kind === 'hotel')).toHaveLength(4);
    expect(OUT_OF_SCOPE_COUNT).toBe(12);
  });

  it('scores a fully correct case as correct', () => {
    const score = scoreCase('maren-3', 2, [STAY]);
    expect(score.correct).toHaveLength(1);
    expect(score.wrong).toHaveLength(0);
    expect(score.missed).toHaveLength(0);
    expect(score.unexpected).toHaveLength(0);
  });

  it('scores a matching identity with a wrong field as wrong, not correct', () => {
    const score = scoreCase('maren-1', 2, [{ ...NH402, departMin: 800 }]);
    expect(score.correct).toHaveLength(0);
    expect(score.wrong).toHaveLength(1);
    expect(score.wrong[0]).toContain('departMin');
    // NH881 in the same case was not produced at all.
    expect(score.missed).toHaveLength(1);
  });

  it('scores an empty outcome as all missed', () => {
    const score = scoreCase('kenji-6', 'none', []);
    expect(score.missed).toHaveLength(2);
    expect(score.correct).toHaveLength(0);
  });

  it('counts a booking with no expected identity as unexpected (precision)', () => {
    const phantom: ParsedFlight = { ...NH402, flightNumber: 'XX999', dateIso: '2027-02-18' };
    const score = scoreCase('maren-3', 1, [STAY, phantom]);
    expect(score.correct).toHaveLength(1);
    expect(score.unexpected).toEqual(['flight XX999 2027-02-18']);
  });

  it('scores a stay with right property but wrong checkInDate as wrong, not missed+unexpected', () => {
    const wrongCheckin: ParsedStay = { ...STAY, checkInDate: '2027-05-13' };
    const score = scoreCase('maren-3', 2, [wrongCheckin]);
    expect(score.correct).toHaveLength(0);
    expect(score.wrong).toHaveLength(1);
    expect(score.wrong[0]).toContain('checkIn');
    expect(score.missed).toHaveLength(0);
    expect(score.unexpected).toHaveLength(0);
  });

  it('scores a stay with right property but wrong checkOutDate as wrong', () => {
    const wrongCheckout: ParsedStay = { ...STAY, checkOutDate: '2027-05-16' };
    const score = scoreCase('maren-3', 2, [wrongCheckout]);
    expect(score.correct).toHaveLength(0);
    expect(score.wrong).toHaveLength(1);
    expect(score.wrong[0]).toContain('checkOut');
    expect(score.missed).toHaveLength(0);
    expect(score.unexpected).toHaveLength(0);
  });
});

describe('travelerKey derivation from case traveler field', () => {
  it('derives maren from a Maren traveler string', () => {
    expect(travelerKey('Traveler 1: Dr. Maren Solberg (Oslo to Faroe Islands to East Greenland)')).toBe('maren');
  });

  it('derives kenji from a Kenji traveler string', () => {
    expect(travelerKey('Traveler 2: Kenji Takahashi (Tokyo to Almaty to Mangystau Desert to Nukus / Aral Sea)')).toBe('kenji');
  });

  it('throws on an unknown traveler', () => {
    expect(() => travelerKey('Traveler 3: Unknown Person (Somewhere)')).toThrow(
      /No destination set for traveler/,
    );
  });
});
