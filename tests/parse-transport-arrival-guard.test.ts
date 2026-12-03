import { describe, expect, it } from 'vitest';
import {
  parseTier1,
  parseTransports,
  type ParsedTransport,
} from '../src/parse/tier1';

// ---------------------------------------------------------------------------
// Transport arrival date guard (fix/transport-arrival-date-guard, GPT 5).
//
// A leg whose arriveDateIso precedes its dateIso is physically impossible
// and must be refused centrally in parseTransports. These tests verify
// that coach, hire, and transfer shape A legs with a backwards arrival
// date are dropped, while valid legs pass through unchanged.
// ---------------------------------------------------------------------------

function transports(text: string): ParsedTransport[] {
  return parseTier1(text).bookings.filter(
    (b): b is ParsedTransport => b.kind === 'transport',
  );
}

describe('transport arrival date guard', () => {
  it('refuses a coach leg whose arrival date precedes its departure date', () => {
    const text = [
      'National Express coach service',
      'Booking reference: COACH-01',
      'BOARDING CITY: Madrid',
      'DESTINATION CITY: Lisbon',
      'Departure: May 20, 2027 08:00',
      'Arrival: May 19, 2027 22:00',
    ].join('\n');
    const found = transports(text);
    expect(found).toHaveLength(0);
  });

  it('accepts a coach leg whose arrival date equals its departure date', () => {
    const text = [
      'National Express coach service',
      'Booking reference: COACH-02',
      'BOARDING CITY: Madrid',
      'DESTINATION CITY: Lisbon',
      'Departure: May 20, 2027 08:00',
      'Arrival: May 20, 2027 14:00',
    ].join('\n');
    const found = transports(text);
    expect(found).toHaveLength(1);
    expect(found[0].mode).toBe('coach');
    expect(found[0].dateIso).toBe('2027-05-20');
    expect(found[0].arriveDateIso).toBe('2027-05-20');
  });

  it('accepts a coach leg whose arrival date is after its departure date', () => {
    const text = [
      'National Express coach service',
      'Booking reference: COACH-03',
      'BOARDING CITY: Madrid',
      'DESTINATION CITY: Lisbon',
      'Departure: May 20, 2027 22:00',
      'Arrival: May 21, 2027 06:00',
    ].join('\n');
    const found = transports(text);
    expect(found).toHaveLength(1);
    expect(found[0].arriveDateIso).toBe('2027-05-21');
  });

  it('refuses a hire whose return date precedes its collection date', () => {
    const text = [
      'Island Vehicle Hire',
      'Vehicle hire confirmation',
      'Hire docket: HIRE-01',
      'Collect',
      'May 20, 2027 09:00',
      'Chatham Airport Depot',
      'Return',
      'May 18, 2027 09:00',
      'Chatham Airport Depot',
      'Vehicle: Compact AWD, automatic',
    ].join('\n');
    const found = transports(text);
    expect(found).toHaveLength(0);
  });

  it('refuses a transfer shape A leg whose drop-off date precedes its pickup date', () => {
    const text = [
      'Expedition Transfer Voucher',
      'Booking reference: TRNS-01',
      'Pickup: May 20, 2027 06:00 (Kungrad Railway Station)',
      'Drop-off: May 19, 2027 18:00 at Aral Seabed Camp',
    ].join('\n');
    const found = transports(text);
    expect(found).toHaveLength(0);
  });
});
