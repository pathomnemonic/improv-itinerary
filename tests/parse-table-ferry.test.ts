import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedTransport } from '../src/parse/tier1';

// ---------------------------------------------------------------------------
// Fix C (table-paste diagnosis, 2026-12-03 16:12 leg): markdown
// pipe-table ferries imported zero. parseFerrySingleLeg required
// the prose colon forms (`Route: A → B`, `Departure: 22:00`), which
// a table cell (`| **Route** | A → B |`, with the date printed
// before the time inside the Depart/Arrive cells) can never match.
// The fix teaches the single-leg reader the cell form of its three
// required fields as additional alternatives beside the prose
// forms; everything downstream is unchanged.
//
// The pastes below are the Solvik overnight ferry and the Ruelle
// Horta–Pico ferry (simulated traveler fixtures, branches
// test/simulated-traveler-solvik-2026-12-03-1612 and
// test/simulated-traveler-ruelle-2026-12-03-1612) reduced to their
// load-bearing rows. References are NOT asserted: reading a table
// Confirmation row is Fix D, a sibling leg; this leg's bookings
// carry the paste reference exactly as before.
// ---------------------------------------------------------------------------

function ferries(text: string): ParsedTransport[] {
  return parseTier1(text).bookings.filter(
    (b): b is ParsedTransport => b.kind === 'transport' && b.mode === 'ferry',
  );
}

// Solvik: the date rides inside the Depart/Arrive cells, before
// the time. Printed offsets are never read; instants derive from
// the endpoint zones (Ísafjörður Atlantic/Reykjavik UTC+0,
// Narsarsuaq America/Nuuk UTC-2 on 21 Mar 2026), per the Solvik
// fixture's derivation.
const SOLVIK_FERRY = [
  'Segment 5 — Ferry (overnight, crosses midnight)',
  '',
  '| **Route** | Ísafjörður (Sundahöfn Pier) → Narsarsuaq, Greenland (Pier 1) |',
  '| **Depart** | 20 Mar 2026, 22:00 (UTC+0) |',
  '| **Arrive** | 21 Mar 2026, 14:00 (UTC-3) |',
  '| **Confirmation** | NM-FERRY-20260320-SOLV |',
].join('\n');

// Ruelle: a separate Date row, and Depart/Arrive cells carrying a
// bare time. Horta, Faial → São Roque do Pico, Pico Island,
// 35 minutes.
const RUELLE_FERRY = [
  '**Segment 3 — Inter-Island Ferry**',
  '',
  '| **Route** | Horta, Faial → São Roque do Pico, Pico Island |',
  '| **Date** | 09 May 2026 |',
  '| **Depart** | 13:00 (UTC-1) |',
  '| **Arrive** | 13:35 (UTC-1) |',
  '| **Confirmation** | ATL-2026-0509-1300-RUEL |',
].join('\n');

// The prose shape the diagnosis used as its control: the same
// reader, colon forms, must parse exactly as before.
const PROSE_FERRY = [
  'Ferry',
  'Route: Horta → São Roque do Pico',
  'Date: 9 May 2026',
  'Departure: 13:00',
  'Arrival: 13:35',
].join('\n');

// Negative control (spec C): a Route row alone is not a sailing.
// Route and dates are present, but there is no Depart row, so the
// miss-rather-than-guess discipline must yield no transport.
const HOTEL_TABLE_WITH_ROUTE = [
  'Ferry terminal hotel',
  '',
  '| **Hotel** | Pier Hotel (fictional) |',
  '| **Route** | Horta → São Roque do Pico |',
  '| **Check-in** | 9 May 2026 |',
  '| **Check-out** | 10 May 2026 |',
].join('\n');

// Negative control: a table with Route, Depart, and Arrive rows
// but no ferry word anywhere never reaches the ferry reader (the
// parseFerryLegs word gate stays a precondition).
const NON_FERRY_TABLE = [
  'Shuttle timetable',
  '',
  '| **Route** | Horta → São Roque do Pico |',
  '| **Date** | 09 May 2026 |',
  '| **Depart** | 13:00 |',
  '| **Arrive** | 13:35 |',
].join('\n');

describe('parse-table-ferry (Fix C)', () => {
  it('reads the Solvik overnight ferry from its table cells', () => {
    const legs = ferries(SOLVIK_FERRY);
    expect(legs).toHaveLength(1);
    const leg = legs[0];
    expect(leg.fromName).toContain('Ísafjörður');
    expect(leg.toName).toContain('Narsarsuaq');
    expect(leg.dateIso).toBe('2026-03-20');
    expect(leg.departMin).toBe(1320);
    // The arrival clock is 14:00 (840); the leg lands the next
    // day, which arriveDateIso carries (items store the end as
    // 840 + 1440 under the overnight convention).
    expect(leg.arriveMin).toBe(840);
    expect(leg.arriveDateIso).toBe('2026-03-21');
    expect(leg.departureUtc).toBe('2026-03-20T22:00:00.000Z');
    expect(leg.arrivalUtc).toBe('2026-03-21T16:00:00.000Z');
  });

  it('reads the Ruelle 35 minute Horta to Pico ferry from its table cells', () => {
    const legs = ferries(RUELLE_FERRY);
    expect(legs).toHaveLength(1);
    const leg = legs[0];
    expect(leg.fromName).toContain('Horta');
    expect(leg.toName).toContain('São Roque do Pico');
    expect(leg.dateIso).toBe('2026-05-09');
    expect(leg.departMin).toBe(780);
    expect(leg.arriveMin).toBe(815);
    expect(leg.arriveDateIso).toBe('2026-05-09');
  });

  it('still reads the prose ferry shape as before (regression control)', () => {
    const legs = ferries(PROSE_FERRY);
    expect(legs).toHaveLength(1);
    expect(legs[0].dateIso).toBe('2026-05-09');
    expect(legs[0].departMin).toBe(780);
    expect(legs[0].arriveMin).toBe(815);
    expect(legs[0].arriveDateIso).toBe('2026-05-09');
  });

  it('yields no transport for a hotel table with a Route row but no Depart row (negative control)', () => {
    expect(ferries(HOTEL_TABLE_WITH_ROUTE)).toHaveLength(0);
  });

  it('yields no ferry for a non-ferry table (negative control)', () => {
    expect(ferries(NON_FERRY_TABLE)).toHaveLength(0);
  });
});
