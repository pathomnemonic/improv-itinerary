// Pass 3, slice 26 (tier1 parser): the verified critical and major
// findings from the Claude Opus 4.6 review of slice 26, each with a
// negative control that fails on the unmodified code.

import { describe, expect, it } from 'vitest';
import * as tier1 from '../src/parse/tier1';
import { parseTier1 } from '../src/parse/tier1';
import { nextCardFlightLine } from '../src/ui/next-card';
import type { Item } from '../src/core/types';

describe('deprecated static offset table (finding 1)', () => {
  it('is no longer exported from tier1', () => {
    expect('AIRPORT_OFFSETS_MIN' in tier1).toBe(false);
  });
});

describe('fare table dot amounts (finding 3)', () => {
  const withTable = [
    'Flight confirmation',
    'SkyAndes SK 204',
    'Lima (LIM) to Cusco (CUZ)',
    'Date: Mar 12, 2027',
    'Fare breakdown (EUR)',
    'Base fare        112.50',
    'Taxes             12.50',
    '08:35 - 09:55',
    'Booking reference: XKCD42',
  ].join('\n');

  it('does not read a fare table amount row as a time', () => {
    const flight = parseTier1(withTable).bookings[0];
    expect(flight?.kind).toBe('flight');
    if (flight?.kind !== 'flight') return;
    // On the unmodified code the tax row "12.50" read as 12:50 and
    // became the departure (departMin 770).
    expect(flight.departMin).toBe(515);
    expect(flight.arriveMin).toBe(595);
  });

  it('still reads European dot form times printed below a fare table', () => {
    const dotTimes = [
      'Flight confirmation',
      'SkyAndes SK 204',
      'Lima (LIM) to Cusco (CUZ)',
      'Date: Mar 12, 2027',
      'Fare breakdown (EUR)',
      'Base fare        112.50',
      'Taxes             12.50',
      'Departs 8.35, arrives 9.55',
      'Booking reference: XKCD42',
    ].join('\n');
    const flight = parseTier1(dotTimes).bookings[0];
    expect(flight?.kind).toBe('flight');
    if (flight?.kind !== 'flight') return;
    expect(flight.departMin).toBe(515);
    expect(flight.arriveMin).toBe(595);
  });
});

describe('promotional nights lines (finding 5)', () => {
  const stayBase = [
    'Booking.com confirmation',
    'Casa Miradouro Azul',
    'Check-in: Fri, Mar 12, 2027',
    'Check-out: Tue, Mar 16, 2027',
    'Guests: 2',
    'Total: EUR 412.00',
  ];

  it('keeps a stay whose paste carries a marketing nights line', () => {
    const text = [
      ...stayBase.slice(0, 5),
      'Special offer: Book 3 nights and get 1 free on your next stay!',
      stayBase[5],
    ].join('\n');
    const bookings = parseTier1(text).bookings;
    // On the unmodified code the promotional 3 contradicted the
    // computed 4 and the whole stay was dropped.
    expect(bookings).toHaveLength(1);
    expect(bookings[0]?.kind).toBe('hotel');
    if (bookings[0]?.kind === 'hotel') expect(bookings[0].nights).toBe(4);
  });

  it('still drops a stay whose own stated count contradicts its dates', () => {
    const text = [...stayBase.slice(0, 5), 'Nights: 3', stayBase[5]].join('\n');
    expect(parseTier1(text).bookings).toHaveLength(0);
  });
});

describe('carrier names (finding 9)', () => {
  it('names a major carrier instead of printing its code raw', () => {
    const text = [
      'Flight confirmation',
      'Lufthansa LH 204',
      'Frankfurt (FRA) to Munich (MUC)',
      'Date: Mar 12, 2027',
      '08:35 - 09:55',
      'Booking reference: XKCD42',
    ].join('\n');
    const flight = parseTier1(text).bookings[0];
    expect(flight?.kind).toBe('flight');
    if (flight?.kind !== 'flight') return;
    expect(flight.carrierName).toBe('Lufthansa');
  });
});

describe('next card route fallback (finding 7)', () => {
  it('shows airport codes when the stored cities are empty strings', () => {
    const item: Item = {
      id: 'item-1',
      tripId: 'trip-1',
      dayId: 'day-1',
      kind: 'booking',
      title: 'SK 204',
      notes: '',
      startMin: 515,
      endMin: 595,
      durationMin: null,
      leaveByBufferMin: null,
      conditions: null,
      booking: {
        subtype: 'flight',
        provider: 'SkyAndes',
        reference: 'XKCD42',
        address: '',
        cutoffs: [],
        carrier: 'SK',
        flightNumber: '204',
        fromCity: '',
        toCity: '',
        fromCode: 'LIM',
        toCode: 'CUZ',
      },
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: 0,
      costAmount: null,
      costCurrency: null,
      createdBy: 'maya',
      visibility: 'private',
      createdAtISO: '2027-03-01T00:00:00Z',
    };
    // On the unmodified code ?? kept the empty strings and the route
    // part of the line vanished entirely.
    expect(nextCardFlightLine(item)).toBe('SK 204 · LIM → CUZ · Ref XKCD42');
  });
});
