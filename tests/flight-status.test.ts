import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { checkFlights, flightQueryFor, httpFlightStatusProvider, type FlightStatusProvider } from '../src/services/flight-status';

const flight = (id: string, depUtc: string): Item =>
  ({ id, tripId: 't', dayId: 'd', kind: 'booking', title: 'Flight', notes: '', booking: { subtype: 'flight', provider: 'X', reference: 'SECRETREF', address: '', cutoffs: [], carrier: 'AB', flightNumber: 'AB123', departureUtc: depUtc } }) as unknown as Item;

describe('live flight status seam', () => {
  const now = new Date('2027-05-14T08:00:00Z');
  it('asks only for flight number and date, never the reference', async () => {
    const asked: unknown[] = [];
    const provider: FlightStatusProvider = { lookup: async (q) => (asked.push(q), { state: 'delayed', delayMin: 45, gate: 'B4' }) };
    const out = await checkFlights([flight('a', '2027-05-14T12:00:00Z')], provider, now);
    expect(JSON.stringify(asked)).not.toContain('SECRETREF');
    expect(asked[0]).toEqual({ carrier: 'AB', flightNumber: '123', date: '2027-05-14' });
    expect(out[0].line).toBe('AB123 is delayed 45 min, gate B4.');
  });
  it('skips far flights, quiet on time flights, failures, and no provider', async () => {
    const onTime: FlightStatusProvider = { lookup: async () => ({ state: 'on-time', delayMin: 0 }) };
    expect(await checkFlights([flight('a', '2027-05-14T12:00:00Z')], onTime, now)).toEqual([]);
    expect(await checkFlights([flight('b', '2027-06-14T12:00:00Z')], { lookup: async () => ({ state: 'cancelled', delayMin: 0 }) }, now)).toEqual([]);
    expect(await checkFlights([flight('c', '2027-05-14T12:00:00Z')], { lookup: async () => { throw new Error('x'); } }, now)).toEqual([]);
    expect(await checkFlights([flight('d', '2027-05-14T12:00:00Z')], null, now)).toEqual([]);
    expect(flightQueryFor({ ...flight('e', 'nope') } as Item)).toBeNull();
  });
  it('reads an http provider answer defensively', async () => {
    const p = httpFlightStatusProvider('https://x.test/s', async (u) => ({ ok: true, json: async () => (u.includes('carrier=AB') ? { state: 'on-time', delayMin: 30 } : {}) }));
    expect(await p.lookup({ carrier: 'AB', flightNumber: '123', date: '2027-05-14' })).toMatchObject({ state: 'delayed', delayMin: 30 });
  });
});

describe('flightQueryFor carrier prefixes', () => {
  const mk = (carrier: string, flightNumber: string): Item =>
    ({ ...flight('x', '2027-05-14T12:00:00Z'), booking: { ...(flight('x', '2027-05-14T12:00:00Z') as { booking: object }).booking, carrier, flightNumber } }) as unknown as Item;
  it('strips letter, digit-bearing and spaced carrier prefixes', () => {
    expect(flightQueryFor(mk('B6', 'B6 123'))?.flightNumber).toBe('123');
    expect(flightQueryFor(mk('9W', '9W402'))?.flightNumber).toBe('402');
    expect(flightQueryFor(mk('CI', 'CI35'))?.flightNumber).toBe('35');
    expect(flightQueryFor(mk('CI', '35'))?.flightNumber).toBe('35');
  });
});
