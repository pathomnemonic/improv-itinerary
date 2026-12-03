// fix/flight-schedule-cutoff-pending: a valueless cutoff label line
// leaves a nonschedule pending state that claims the next line's first
// time as a cutoff (never as a schedule time), and any intervening
// valueless label line clears a standing schedule pending, so a
// cutoff's time can neither enter the positional pool nor be claimed
// by a stale label. All data fictional.

import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedFlight } from '../src/parse/tier1';

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

describe('flight-schedule-cutoff-pending', () => {
  it('a valueless cutoff label on its own line does not let its time enter the positional pool', () => {
    // "Check-in closes:" on its own line, then "08:00" on the next line,
    // then "Departure: 09:00" and "Arrival: 11:00". Before the fix,
    // 08:00 entered the pool and became departMin (480), pushing 09:00
    // to arriveMin. After the fix, 08:00 is claimed as nonschedule
    // and the schedule reads 09:00 / 11:00.
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: CUTOFF1',
      'ZZ100 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      'Check-in closes:',
      '08:00',
      'Departure: 09:00',
      'Arrival: 11:00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(540); // 09:00
    expect(found[0].arriveMin).toBe(660); // 11:00
  });

  it('a stale departure pending does not reach past an intervening valueless cutoff label', () => {
    // "Departure:" on its own line sets pending='departure'. Then
    // "Check-in closes:" on the next line (valueless, nonschedule)
    // should clear the stale departure pending. Then "08:00" on the
    // next line should NOT be claimed as the departure. The labeled
    // departure and arrival on later lines govern.
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: CUTOFF2',
      'ZZ200 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      'Departure:',
      'Check-in closes:',
      '08:00',
      'Departure: 10:00',
      'Arrival: 12:00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(600); // 10:00
    expect(found[0].arriveMin).toBe(720); // 12:00
  });

  it('a valueless boarding label on its own line diverts the next time away from the pool', () => {
    // Same shape as the cutoff case but with "Boarding:" as the
    // nonschedule label.
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: CUTOFF3',
      'ZZ300 London Heathrow (LHR) to Lisbon (LIS)',
      'Friday 11 June 2027',
      'Boarding:',
      '07:30',
      'Departure: 09:00',
      'Arrival: 11:00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(540); // 09:00
    expect(found[0].arriveMin).toBe(660); // 11:00
  });

  it('the worked example from the defect: cutoff 08:00, depart 09:00, arrive 11:00', () => {
    // The exact shape from the defect description: "Check-in closes:"
    // over "08:00" ahead of labeled departure 09:00 and arrival 11:00.
    // parseTier1 must return departMin 540, arriveMin 660 (not 480/540).
    const text = [
      'ZZ Airways',
      'Booking reference: WORKED1',
      'ZZ999 Phoenix (PHX) to Denver (DEN)',
      'Sat, Jul 5, 2027',
      'Check-in closes:',
      '08:00',
      'Departure: 09:00',
      'Arrival: 11:00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(540);
    expect(found[0].arriveMin).toBe(660);
  });
});
