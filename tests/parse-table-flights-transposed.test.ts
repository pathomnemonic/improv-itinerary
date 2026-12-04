import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedFlight } from '../src/parse/tier1';

// ---------------------------------------------------------------------------
// Fix A (table paste diagnosis, 2026-12-03 16:12): transposed markdown
// flight tables import zero flights on master. In this orientation the
// fields are rows and each LEG is a column:
//
//   | Field | Leg A | Leg B |
//   | **Flight #** | SW-2174 | BC-508 |
//   | **Route** | Tromsø (TOS) → Reykjavík-Keflavík (KEF) | ... |
//
// Two independent kills inside parseFlights: two flight numbers on one
// line clamp the first leg's chunk to a fragment (segmentChunkStart),
// and the second leg's chunk carries both legs' Depart/Arrive rows, so
// flightSchedule's disagreeing labels null the schedule. The charter
// leg never even anchors: the flight token regex requires digits after
// the carrier, so "ICA-Charter" matches nothing.
//
// The fix is a pivot pre pass: transpose the table into one vertical
// text block per leg column and run each block through the existing
// parseFlights logic. A leg column with route codes, a date, and
// Depart/Arrive cells but no flight number (the charter) yields a
// flight shaped booking with an empty flight number and the column's
// Confirmation or manifest ref as its reference, gated on all four
// cells being present.
//
// Fixtures are the Solvik outbound and return tables from the
// simulated traveler case, reduced to the load bearing rows the
// diagnosis used. Airport zones for TOS, IFJ, and UAK are landed, so
// the UTC instants resolve and are asserted exactly.
// ---------------------------------------------------------------------------

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

const OUTBOUND = `Segment 1 — Outbound Flight (Multi-leg, carrier change mid-route)

| Field | Leg A | Leg B |
|---|---|---|
| **Carrier** | SkyWeave Air (SW) | Boreal Connect (BC) |
| **Flight #** | SW-2174 | BC-508 |
| **Route** | Tromsø (TOS) → Reykjavík-Keflavík (KEF) | Reykjavík-Domestic (RKV) → Ísafjörður (IFJ) |
| **Date** | 14 Mar 2026 | 15 Mar 2026 |
| **Depart** | 06:40 local (UTC+1) | 08:10 local (UTC+0) |
| **Arrive** | 07:15 local (UTC+0) | 09:25 local (UTC+0) |
| **Confirmation** | SWVKR-77A3M | BCON-221-IFJ |`;

const RETURN = `Segment 7 — Return Flights (Red-eye multi-leg via charter + commercial)

| Field | Leg A | Leg B |
|---|---|---|
| **Carrier** | Ice Cap Aviation (ICA) — charter | SkyWeave Air (SW) |
| **Flight #** | ICA-Charter (no flight number, manifest ref: ICA-MS-0325) | SW-2191 |
| **Route** | Narsarsuaq (UAK) → Reykjavík-Keflavík (KEF) | Reykjavík-Keflavík (KEF) → Tromsø (TOS) |
| **Date** | 25 Mar 2026 | 26 Mar 2026 |
| **Depart** | 11:00 (UTC-3) | 01:35 (UTC+0) |
| **Arrive** | 19:45 (UTC+0) | 05:10 (UTC+1) |
| **Confirmation** | ICA-MS-0325 | SWVKR-99B7F |`;

const SINGLE_LEG = `| Field | Leg A |
|---|---|
| **Flight #** | SW-2174 |
| **Route** | Tromsø (TOS) → Reykjavík-Keflavík (KEF) |
| **Date** | 14 Mar 2026 |
| **Depart** | 06:40 local (UTC+1) |
| **Arrive** | 07:15 local (UTC+0) |
| **Confirmation** | SWVKR-77A3M |`;

// Negative control: a transposed HOTEL comparison table. It has the
// Field header and two property columns, but no Flight #, Route,
// Date, Depart, or Arrive rows, so the pivot must not fire and no
// flight may be synthesized.
const HOTEL_COMPARISON = `| Field | Property A | Property B |
|---|---|---|
| **Hotel** | Guesthouse Fálkinn | Hotel Djúpið |
| **Check-in** | 14 Mar 2026, 14:00 | 18 Mar 2026, 15:00 |
| **Check-out** | 15 Mar 2026, 05:30 | 20 Mar 2026, 11:00 |
| **Rate** | ISK 14,200 / night | ISK 31,000 / night |
| **Confirmation** | FALK-26-0314-SOL | DJUP-402-MS26 |`;

// Negative control for the charter gate: a leg column whose Route,
// Date, Depart, and Arrive cells are present but which is a HOTEL
// shuttle printed in a flight shaped table without any flight rows
// must not synthesize a flight either. Here the table lacks a
// Flight # row entirely, so it is not a flight table at all.
const NO_FLIGHT_ROW_TABLE = `| Field | Leg A |
|---|---|
| **Route** | Tromsø (TOS) → Reykjavík-Keflavík (KEF) |
| **Date** | 14 Mar 2026 |
| **Depart** | 06:40 |
| **Arrive** | 07:15 |`;

describe('transposed markdown flight tables (Fix A)', () => {
  it('imports both legs of the Solvik outbound table, each with its own date and reference', () => {
    const found = flights(OUTBOUND);
    expect(found).toHaveLength(2);

    const a = found[0];
    expect(a.flightNumber).toBe('SW2174');
    expect(a.fromCode).toBe('TOS');
    expect(a.toCode).toBe('KEF');
    expect(a.dateIso).toBe('2026-03-14');
    expect(a.departMin).toBe(400);
    expect(a.arriveMin).toBe(435);
    expect(a.arriveDateIso).toBe('2026-03-14');
    expect(a.reference).toBe('SWVKR-77A3M');
    // TOS is Europe/Oslo (UTC+1 in March): 06:40 local is 05:40Z.
    expect(a.departureUtc).toBe('2026-03-14T05:40:00.000Z');
    expect(a.arrivalUtc).toBe('2026-03-14T07:15:00.000Z');

    const b = found[1];
    expect(b.flightNumber).toBe('BC508');
    // The RKV airport change is preserved as printed: leg B departs
    // Reykjavík-Domestic (RKV), not the KEF leg A arrived at.
    expect(b.fromCode).toBe('RKV');
    expect(b.toCode).toBe('IFJ');
    expect(b.dateIso).toBe('2026-03-15');
    expect(b.departMin).toBe(490);
    expect(b.arriveMin).toBe(565);
    expect(b.reference).toBe('BCON-221-IFJ');
    expect(b.departureUtc).toBe('2026-03-15T08:10:00.000Z');
    expect(b.arrivalUtc).toBe('2026-03-15T09:25:00.000Z');
  });

  it('imports the return table: charter leg with manifest ref and no flight number, plus SW-2191', () => {
    const found = flights(RETURN);
    expect(found).toHaveLength(2);

    const charter = found[0];
    expect(charter.flightNumber).toBe('');
    expect(charter.carrier).toBe('ICA');
    expect(charter.fromCode).toBe('UAK');
    expect(charter.toCode).toBe('KEF');
    expect(charter.dateIso).toBe('2026-03-25');
    expect(charter.departMin).toBe(660);
    expect(charter.arriveMin).toBe(1185);
    expect(charter.arriveDateIso).toBe('2026-03-25');
    expect(charter.reference).toBe('ICA-MS-0325');
    // UAK is America/Nuuk (UTC-2 on Mar 25, 2026): 11:00 local is 13:00Z.
    expect(charter.departureUtc).toBe('2026-03-25T13:00:00.000Z');
    expect(charter.arrivalUtc).toBe('2026-03-25T19:45:00.000Z');

    const b = found[1];
    expect(b.flightNumber).toBe('SW2191');
    expect(b.fromCode).toBe('KEF');
    expect(b.toCode).toBe('TOS');
    expect(b.dateIso).toBe('2026-03-26');
    expect(b.departMin).toBe(95);
    expect(b.arriveMin).toBe(310);
    expect(b.reference).toBe('SWVKR-99B7F');
    expect(b.departureUtc).toBe('2026-03-26T01:35:00.000Z');
    // TOS is still CET (UTC+1) on Mar 26: 05:10 local is 04:10Z.
    expect(b.arrivalUtc).toBe('2026-03-26T04:10:00.000Z');
  });

  it('imports a single leg transposed table with one leg column', () => {
    const found = flights(SINGLE_LEG);
    expect(found).toHaveLength(1);
    expect(found[0].flightNumber).toBe('SW2174');
    expect(found[0].fromCode).toBe('TOS');
    expect(found[0].toCode).toBe('KEF');
    expect(found[0].dateIso).toBe('2026-03-14');
    expect(found[0].departMin).toBe(400);
    expect(found[0].arriveMin).toBe(435);
    expect(found[0].reference).toBe('SWVKR-77A3M');
  });

  it('yields no flights for a transposed hotel comparison table', () => {
    expect(flights(HOTEL_COMPARISON)).toHaveLength(0);
  });

  it('yields no flights for a table with route and times but no Flight # row', () => {
    expect(flights(NO_FLIGHT_ROW_TABLE)).toHaveLength(0);
  });

  it('does not double import a leg printed both in the table and in prose', () => {
    const prose =
      'SkyWeave Air booking confirmation\n' +
      'Booking reference: SWVKR-77A3M\n' +
      'SW2174 Tromso (TOS) to Keflavik (KEF)\n' +
      'Sat, Mar 14, 2026 6:40 AM - 7:15 AM';
    const found = flights(OUTBOUND + '\n\n' + prose);
    const sw2174 = found.filter((f) => f.flightNumber === 'SW2174');
    expect(sw2174).toHaveLength(1);
    expect(found).toHaveLength(2);
  });
});
