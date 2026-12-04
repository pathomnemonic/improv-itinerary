import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedFlight, ParsedTrain } from '../src/parse/tier1';

// Fix B (table paste diagnosis, 2026-12-03): a flight and a train
// printed as two leg sections in ONE paste import zero of both.
// The flight chunk swallows the train's labeled times and dies on
// the flightSchedule disagreement; parseTrain refuses any text
// that mentions a flight; parseRailLegs refuses anything not
// called a rail voucher. The fix scopes the flight and train
// readers per leg section and adds a markdown table train shape.
//
// The combined paste below is Ruelle segment 7 reduced to its
// load bearing text (the segment heading, both leg headings, and
// both tables verbatim from the simulated traveler case).

const SEGMENT_7 = `**Segment 7 — Return Routing: Flight + Train combination with tight connection**

**Leg A — Flight: Terceira → Lisbon**

| Field | Detail |
|---|---|
| **Carrier** | TerraJet (TJ) |
| **Flight #** | TJ-822 |
| **Route** | Terceira (TER) → Lisbon (LIS) |
| **Date** | 14 May 2026 |
| **Depart** | 12:30 (UTC-1) |
| **Arrive** | 14:00 (UTC+1, WEST) — **note: +2 hour timezone jump** |
| **Cabin** | Premium Economy |
| **Confirmation** | TJPNR-LISB-DR82 |

**Leg B — Train: Lisbon → Porto (same day, tight platform transfer)**

| Field | Detail |
|---|---|
| **Operator** | Comboios Ficcionais de Portugal (CFP) — fictional rail |
| **Train #** | CFP Alfa Pendular 174 |
| **Route** | Lisboa Santa Apolónia → Porto Campanhã |
| **Date** | 14 May 2026 |
| **Depart** | 15:05 (UTC+1) |
| **Arrive** | 18:19 (UTC+1) |
| **Car / Seat** | Car 4, Seat 23 (Conforto class) |
| **Confirmation** | CFP-AP174-RUELLE-0514 |
| **Notes** | Airport → Santa Apolónia station is ~25 min by metro. Flight lands 14:00, train departs 15:05 — leaves **65 min** for: deplaning, immigration (arriving from autonomous region, minimal), baggage claim, metro to station, platform boarding. Very tight. |`;

const LEG_A_ALONE = `**Leg A — Flight: Terceira → Lisbon**

| Field | Detail |
|---|---|
| **Carrier** | TerraJet (TJ) |
| **Flight #** | TJ-822 |
| **Route** | Terceira (TER) → Lisbon (LIS) |
| **Date** | 14 May 2026 |
| **Depart** | 12:30 (UTC-1) |
| **Arrive** | 14:00 (UTC+1, WEST) — **note: +2 hour timezone jump** |
| **Cabin** | Premium Economy |
| **Confirmation** | TJPNR-LISB-DR82 |`;

const LEG_B_ALONE = `**Leg B — Train: Lisbon → Porto (same day, tight platform transfer)**

| Field | Detail |
|---|---|
| **Operator** | Comboios Ficcionais de Portugal (CFP) — fictional rail |
| **Train #** | CFP Alfa Pendular 174 |
| **Route** | Lisboa Santa Apolónia → Porto Campanhã |
| **Date** | 14 May 2026 |
| **Depart** | 15:05 (UTC+1) |
| **Arrive** | 18:19 (UTC+1) |
| **Car / Seat** | Car 4, Seat 23 (Conforto class) |
| **Confirmation** | CFP-AP174-RUELLE-0514 |`;

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

function trains(text: string): ParsedTrain[] {
  return parseTier1(text).bookings.filter((b): b is ParsedTrain => b.kind === 'train');
}

describe('parseTier1 flight plus train in one paste (Fix B)', () => {
  it('imports BOTH the flight and the train from segment 7, each with its own reference', () => {
    const bookings = parseTier1(SEGMENT_7).bookings;
    expect(bookings).toHaveLength(2);

    const foundFlights = flights(SEGMENT_7);
    expect(foundFlights).toHaveLength(1);
    expect(foundFlights[0].flightNumber).toBe('TJ822');
    expect(foundFlights[0].fromCode).toBe('TER');
    expect(foundFlights[0].toCode).toBe('LIS');
    expect(foundFlights[0].dateIso).toBe('2026-05-14');
    expect(foundFlights[0].departMin).toBe(750);
    expect(foundFlights[0].arriveMin).toBe(840);
    expect(foundFlights[0].reference).toBe('TJPNR-LISB-DR82');

    const foundTrains = trains(SEGMENT_7);
    expect(foundTrains).toHaveLength(1);
    expect(foundTrains[0].trainNumber).toBe('Alfa Pendular 174');
    expect(foundTrains[0].operator).toContain('Comboios Ficcionais de Portugal');
    expect(foundTrains[0].fromStation).toBe('Lisboa Santa Apolónia');
    expect(foundTrains[0].toStation).toBe('Porto Campanhã');
    expect(foundTrains[0].dateIso).toBe('2026-05-14');
    expect(foundTrains[0].departMin).toBe(905);
    expect(foundTrains[0].arriveMin).toBe(1099);
    expect(foundTrains[0].reference).toBe('CFP-AP174-RUELLE-0514');
  });

  it('does not double count the train as a flight', () => {
    const foundFlights = flights(SEGMENT_7);
    expect(foundFlights.map((f) => f.flightNumber)).toEqual(['TJ822']);
  });

  it('Leg A alone still parses as the same single flight (pure flight control)', () => {
    const foundFlights = flights(LEG_A_ALONE);
    expect(foundFlights).toHaveLength(1);
    expect(foundFlights[0].flightNumber).toBe('TJ822');
    expect(foundFlights[0].dateIso).toBe('2026-05-14');
    expect(foundFlights[0].departMin).toBe(750);
    expect(foundFlights[0].arriveMin).toBe(840);
    expect(trains(LEG_A_ALONE)).toHaveLength(0);
  });

  it('Leg B alone parses as the table train, and as no flight (pure train control)', () => {
    const foundTrains = trains(LEG_B_ALONE);
    expect(foundTrains).toHaveLength(1);
    expect(foundTrains[0].trainNumber).toBe('Alfa Pendular 174');
    expect(foundTrains[0].fromStation).toBe('Lisboa Santa Apolónia');
    expect(foundTrains[0].toStation).toBe('Porto Campanhã');
    expect(foundTrains[0].dateIso).toBe('2026-05-14');
    expect(foundTrains[0].departMin).toBe(905);
    expect(foundTrains[0].arriveMin).toBe(1099);
    expect(foundTrains[0].reference).toBe('CFP-AP174-RUELLE-0514');
    expect(flights(LEG_B_ALONE)).toHaveLength(0);
  });

  it('a classic prose train paste still parses as before', () => {
    const proseTrain = [
      'Amtrak booking confirmation',
      'Booking reference: TRAIN1',
      'Travel date: Sat, Jun 19, 2027',
      'Depart: Fictional Central Station 9:00 AM',
      'Arrive: Invented Bay Station 11:30 AM',
      'Train number: 42',
      'Seat: 14A',
    ].join('\n');
    const foundTrains = trains(proseTrain);
    expect(foundTrains).toHaveLength(1);
    expect(foundTrains[0].operator).toBe('Amtrak');
    expect(foundTrains[0].dateIso).toBe('2027-06-19');
    expect(foundTrains[0].departMin).toBe(540);
    expect(foundTrains[0].arriveMin).toBe(690);
    expect(flights(proseTrain)).toHaveLength(0);
  });

  it('negative control: a flight only paste mentioning a train in a notes sentence yields no train', () => {
    const flightWithTrainNote =
      LEG_A_ALONE + '\n\nNotes: the train station is a short walk from the Lisbon airport terminal.';
    expect(flights(flightWithTrainNote)).toHaveLength(1);
    expect(trains(flightWithTrainNote)).toHaveLength(0);
  });
});
