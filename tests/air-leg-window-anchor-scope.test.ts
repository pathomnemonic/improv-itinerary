import { describe, expect, it } from 'vitest';
import { parseTier1, type ParsedTransport } from '../src/parse/tier1';

function airLegs(text: string): ParsedTransport[] {
  return parseTier1(text).bookings.filter(
    (b): b is ParsedTransport => b.kind === 'transport' && b.mode === 'air',
  );
}

// fix/air-leg-window-anchor-scope: the labeled time reads in
// parseAirLegs (ETD, ETA, Departure, Arrival) used to match
// against the whole 13 line window, so a neighbouring sector's
// labeled times printed above this leg's route line supplied this
// leg's departure and arrival. The reads now run in anchor order:
// the leg's own route line forward, wrapping.
describe('fix/air-leg-window-anchor-scope', () => {
  it('reads the second sector its own ETD and ETA, not the first sector\u2019s', () => {
    const text = [
      'Helicopter transfers, 15 May 2027',
      'Nerlerit Inaat (CNP) -> Ittoqqortoormiit Heliport (OBY)',
      'ETD: 09:45 | ETA: 10:02',
      'Ittoqqortoormiit Heliport (OBY) -> Kulusuk Airport (KUS)',
      'ETD: 11:20 | ETA: 11:55',
    ].join('\n');
    const legs = airLegs(text);
    expect(legs).toHaveLength(2);
    const first = legs.find((l) => l.fromName === 'Nerlerit Inaat');
    const second = legs.find((l) => l.fromName === 'Ittoqqortoormiit Heliport');
    expect(first?.departMin).toBe(9 * 60 + 45);
    expect(first?.arriveMin).toBe(10 * 60 + 2);
    // Before the fix these read 09:45 and 10:02, the first
    // sector's times, from the whole window match.
    expect(second?.departMin).toBe(11 * 60 + 20);
    expect(second?.arriveMin).toBe(11 * 60 + 55);
  });

  it('reads the second sector its own Departure and Arrival labels', () => {
    const text = [
      'Helicopter transfers, 15 May 2027',
      'Nerlerit Inaat (CNP) -> Ittoqqortoormiit Heliport (OBY)',
      'Departure: 09:45 | Arrival: 10:02',
      'Ittoqqortoormiit Heliport (OBY) -> Kulusuk Airport (KUS)',
      'Departure: 11:20 | Arrival: 11:55',
    ].join('\n');
    const legs = airLegs(text);
    expect(legs).toHaveLength(2);
    const second = legs.find((l) => l.fromName === 'Ittoqqortoormiit Heliport');
    expect(second?.departMin).toBe(11 * 60 + 20);
    expect(second?.arriveMin).toBe(11 * 60 + 55);
  });

  it('still reads a single sector\u2019s labeled times as before', () => {
    const text = [
      'Helicopter transfer, 15 May 2027',
      'Nerlerit Inaat (CNP) -> Ittoqqortoormiit Heliport (OBY)',
      'ETD: 09:45 | ETA: 10:02',
    ].join('\n');
    const legs = airLegs(text);
    expect(legs).toHaveLength(1);
    expect(legs[0].departMin).toBe(9 * 60 + 45);
    expect(legs[0].arriveMin).toBe(10 * 60 + 2);
  });
});
