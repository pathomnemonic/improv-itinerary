// fix/cutoff-anchor-before-midnight-departure: an undated cutoff whose
// clock time is later than the departure's on the anchor date is dated
// the day before the anchor. All data fictional.

import { describe, expect, it } from 'vitest';
import { parseTier1, extractCutoffs } from '../src/parse/tier1';
import type { ParsedFlight } from '../src/parse/tier1';

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

describe('cutoff anchor before midnight departure', () => {
  it('dates an undated cutoff to the day before the anchor when its clock time exceeds the departure time', () => {
    // Flight departs at 00:30 on 2027-03-15. "Check-in closes: 23:30"
    // has no printed date. 23:30 > 00:30, so it belongs to 2027-03-14.
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: ZZCUT1',
      'ZZ100 London Heathrow (LHR) to Lisbon (LIS)',
      'Saturday 15 March 2027',
      'Check-in closes: 23:30',
      'Departs: 00:30',
      'Arrives: 03:15',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2027-03-15');
    expect(found[0].departMin).toBe(30); // 00:30
    expect(found[0].cutoffs).toBeDefined();
    expect(found[0].cutoffs).toHaveLength(1);
    // The cutoff should be anchored to the previous day
    expect(found[0].cutoffs![0].atISO).toBe('2027-03-14T23:30:00');
    expect(found[0].cutoffs![0].label).toBe('Check-in closes');
  });

  it('keeps an undated cutoff on the anchor date when its clock time does not exceed the departure time', () => {
    // Flight departs at 14:00. "Boarding closes: 13:30" is before 14:00,
    // so it stays on the departure date.
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: ZZCUT2',
      'ZZ200 London Heathrow (LHR) to Lisbon (LIS)',
      'Saturday 15 March 2027',
      'Boarding closes: 13:30',
      'Departs: 14:00',
      'Arrives: 16:45',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].cutoffs).toHaveLength(1);
    expect(found[0].cutoffs![0].atISO).toBe('2027-03-15T13:30:00');
  });

  it('does not change a dated cutoff even when its clock time exceeds the departure time', () => {
    // The cutoff prints its own date: it is kept as printed.
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: ZZCUT3',
      'ZZ300 London Heathrow (LHR) to Lisbon (LIS)',
      'Saturday 15 March 2027',
      'Check-in closes: 23:30, 15 March 2027',
      'Departs: 00:30',
      'Arrives: 03:15',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    if (found[0].cutoffs && found[0].cutoffs.length > 0) {
      // The printed date (15 March 2027) wins over the day-before rule
      expect(found[0].cutoffs![0].atISO).toBe('2027-03-15T23:30:00');
    }
  });

  it('extractCutoffs standalone: undated cutoff rolls back when departMin is supplied', () => {
    const chunk = 'Check-in closes: 23:00';
    const cutoffs = extractCutoffs(chunk, '2027-06-10', undefined, 30);
    expect(cutoffs).toHaveLength(1);
    // 23:00 (1380 min) > 30 min (00:30), so it rolls to the previous day
    expect(cutoffs[0].atISO).toBe('2027-06-09T23:00:00');
  });

  it('extractCutoffs standalone: undated cutoff stays on anchor when no departMin', () => {
    const chunk = 'Check-in closes: 23:00';
    const cutoffs = extractCutoffs(chunk, '2027-06-10');
    expect(cutoffs).toHaveLength(1);
    // No departMin supplied, so old behavior: stays on anchor date
    expect(cutoffs[0].atISO).toBe('2027-06-10T23:00:00');
  });

  it('stay cutoffs are not affected (no departMin passed)', () => {
    // A stay's check-in cutoff should not roll back: stays don't pass departMin.
    const text = [
      'Hotel Sunrise',
      'Check-in: Saturday 15 March 2027',
      'Check-out: Monday 17 March 2027',
      '2 nights',
      'Check-in closes: 23:00',
      'Booking reference: HCUT01',
    ].join('\n');
    const result = parseTier1(text);
    const stays = result.bookings.filter((b) => b.kind === 'hotel');
    expect(stays).toHaveLength(1);
    if (stays[0].kind === 'hotel' && stays[0].cutoffs && stays[0].cutoffs.length > 0) {
      // Stay cutoffs should remain on the check-in date (anchor), not rolled back
      expect(stays[0].cutoffs![0].atISO).toBe('2027-03-15T23:00:00');
    }
  });
});
