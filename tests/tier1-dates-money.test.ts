import { describe, expect, it } from 'vitest';
import {
  extractBalanceDue,
  extractTotalPaid,
  parseAirbnbStay,
  parseTier1,
  type ParsedStay,
  type ParsedTransport,
} from '../src/parse/tier1';

// Slice 18 record pins (code-pass-01-slice-18-record-2026-12-01.md):
// European money formats, the multilingual stay range fallback,
// year crossing labelled stays, and ferry / transfer arrival
// instants converted from the stored arrival date.

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

function transports(text: string): ParsedTransport[] {
  return parseTier1(text).bookings.filter((b): b is ParsedTransport => b.kind === 'transport');
}

describe('European money format (Claude 1.6)', () => {
  it('reads a dot grouped, comma decimal total as its real value', () => {
    // The record's run: this printed 25800 before the fix.
    expect(extractTotalPaid('Total paid: 1.258,00 EUR')).toEqual({ amount: 1258, currency: 'EUR' });
  });

  it('reads the European form in every label position', () => {
    expect(extractTotalPaid('Total paid: EUR 1.258,00')).toEqual({ amount: 1258, currency: 'EUR' });
    expect(extractTotalPaid('Total paid: €1.258,00')).toEqual({ amount: 1258, currency: 'EUR' });
    expect(extractBalanceDue('Balance due: 1.258,00 EUR')).toEqual({ amount: 1258, currency: 'EUR' });
  });

  it('reads a bare comma decimal with no thousands grouping', () => {
    expect(extractTotalPaid('Total paid: 258,00 EUR')).toEqual({ amount: 258, currency: 'EUR' });
  });

  it('still reads the US forms', () => {
    expect(extractTotalPaid('Total paid: USD 1,258.00')).toEqual({ amount: 1258, currency: 'USD' });
    expect(extractTotalPaid('Total paid: USD 1258.00')).toEqual({ amount: 1258, currency: 'USD' });
    expect(extractTotalPaid('Total paid: USD 45')).toEqual({ amount: 45, currency: 'USD' });
    expect(extractTotalPaid('Total charged 1,258 THB')).toEqual({ amount: 1258, currency: 'THB' });
  });
});


describe('dot thousands without comma decimal (GPT 5)', () => {
  it('reads €1.234 as 1234 EUR, not 1.23', () => {
    expect(extractTotalPaid('Total paid: €1.234')).toEqual({ amount: 1234, currency: 'EUR' });
  });

  it('reads €1.234 with currency code after', () => {
    expect(extractTotalPaid('Total paid: 1.234 EUR')).toEqual({ amount: 1234, currency: 'EUR' });
  });

  it('reads €1.234 with currency code before', () => {
    expect(extractTotalPaid('Total paid: EUR 1.234')).toEqual({ amount: 1234, currency: 'EUR' });
  });

  it('reads multi-group dot thousands', () => {
    expect(extractTotalPaid('Total paid: €1.234.567')).toEqual({ amount: 1234567, currency: 'EUR' });
  });

  it('still reads a real two-digit decimal as a decimal', () => {
    expect(extractTotalPaid('Total paid: €58.50')).toEqual({ amount: 58.5, currency: 'EUR' });
  });

  it('still reads a one-digit decimal as a decimal', () => {
    expect(extractTotalPaid('Total paid: USD 45.5')).toEqual({ amount: 45.5, currency: 'USD' });
  });

  it('reads dot thousands with comma decimal together', () => {
    expect(extractTotalPaid('Total paid: 1.234,56 EUR')).toEqual({ amount: 1234.56, currency: 'EUR' });
  });

  it('reads balance due with dot thousands', () => {
    expect(extractBalanceDue('Balance due: €1.234')).toEqual({ amount: 1234, currency: 'EUR' });
  });
});

describe('stay range fallback languages (Claude 1.5)', () => {
  it('reads a Portuguese month range', () => {
    const out = stays(['Hotel Lisboa Plaza', 'Fev 15 to Mar 2, 2027'].join('\n'));
    expect(out).toHaveLength(1);
    expect(out[0].propertyName).toBe('Hotel Lisboa Plaza');
    expect(out[0].checkInDate).toBe('2027-02-15');
    expect(out[0].checkOutDate).toBe('2027-03-02');
    expect(out[0].nights).toBe(15);
  });

  it('reads the English control range identically', () => {
    const out = stays(['Hotel Lisboa Plaza', 'Feb 15 to Mar 2, 2027'].join('\n'));
    expect(out).toHaveLength(1);
    expect(out[0].checkInDate).toBe('2027-02-15');
    expect(out[0].checkOutDate).toBe('2027-03-02');
    expect(out[0].nights).toBe(15);
  });
});

describe('year crossing labelled stays (Claude 3.6)', () => {
  const airbnb = (checkIn: string, checkOut: string): string =>
    ['Airbnb', 'Listing: Casa Ano Novo', 'Check-in: ' + checkIn, 'Check-out: ' + checkOut].join('\n');

  it('reads a yearless Dec 31 beside a printed Jan 1, 2027 as Dec 31, 2026', () => {
    const stay = parseAirbnbStay(airbnb('Dec 31', 'Jan 1, 2027'));
    expect(stay?.checkInDate).toBe('2026-12-31');
    expect(stay?.checkOutDate).toBe('2027-01-01');
    expect(stay?.nights).toBe(1);
  });

  it('reads the both years printed control identically', () => {
    const stay = parseAirbnbStay(airbnb('Dec 31, 2026', 'Jan 1, 2027'));
    expect(stay?.checkInDate).toBe('2026-12-31');
    expect(stay?.checkOutDate).toBe('2027-01-01');
    expect(stay?.nights).toBe(1);
  });

  it('rolls a yearless Jan 1 check out past a printed Dec 31, 2026', () => {
    const stay = parseAirbnbStay(airbnb('Dec 31, 2026', 'Jan 1'));
    expect(stay?.checkInDate).toBe('2026-12-31');
    expect(stay?.checkOutDate).toBe('2027-01-01');
    expect(stay?.nights).toBe(1);
  });

  it('still misses a same month reversal with one yearless date', () => {
    expect(parseAirbnbStay(airbnb('Mar 5', 'Mar 3, 2027'))).toBeNull();
  });
});

describe('ferry and transfer arrival instants (GPT 9, 10, 11)', () => {
  it('converts a single leg ferry arrival from its arrival date', () => {
    const out = transports(
      [
        'Ferry crossing',
        'Route: Lisbon → Madrid',
        'Date: 14 March 2027',
        'Departure: 23:30',
        'Arrival: 00:30',
      ].join('\n'),
    );
    expect(out).toHaveLength(1);
    expect(out[0].dateIso).toBe('2027-03-14');
    expect(out[0].departMin).toBe(1410);
    expect(out[0].arriveMin).toBe(30);
    expect(out[0].arriveDateIso).toBe('2027-03-15');
    expect(out[0].departureUtc).toBe('2027-03-14T23:30:00.000Z');
    // Before the fix this read 2027-03-13T23:30:00.000Z, a full day
    // before the departure instant.
    expect(out[0].arrivalUtc).toBe('2027-03-14T23:30:00.000Z');
  });

  it('converts a ferry coupon arrival from its arrival date', () => {
    const out = transports(
      [
        'Ferry coupons',
        'Coupon 1',
        'Lisbon → Madrid',
        'Date: 14 March 2027',
        'Departure: 23:30',
        'Arrival: 00:30',
      ].join('\n'),
    );
    expect(out).toHaveLength(1);
    expect(out[0].arriveDateIso).toBe('2027-03-15');
    expect(out[0].arrivalUtc).toBe('2027-03-14T23:30:00.000Z');
  });

  it('rolls a bracketed transfer block arrival into the next day', () => {
    const out = transports(
      [
        '[1] 14/03/2027',
        'FROM: Lisbon Airport',
        'TO: Madrid Hotel',
        'Pickup: 23:30',
        'Estimated arrival: 00:30',
      ].join('\n'),
    );
    expect(out).toHaveLength(1);
    expect(out[0].dateIso).toBe('2027-03-14');
    expect(out[0].departMin).toBe(1410);
    expect(out[0].arriveMin).toBe(30);
    expect(out[0].arriveDateIso).toBe('2027-03-15');
    expect(out[0].arrivalUtc).toBe('2027-03-14T23:30:00.000Z');
  });

  it('rolls a dated pickup stop arrival into the next day', () => {
    const out = transports(
      [
        'Transfer booking',
        'Pickup: confirmed',
        'Date: 14 March 2027',
        'Time: 23:30 outside Lisbon Hotel',
        'Stop 1: Madrid Plaza (00:30)',
      ].join('\n'),
    );
    expect(out).toHaveLength(1);
    expect(out[0].dateIso).toBe('2027-03-14');
    expect(out[0].departMin).toBe(1410);
    expect(out[0].arriveMin).toBe(30);
    expect(out[0].arriveDateIso).toBe('2027-03-15');
    expect(out[0].arrivalUtc).toBe('2027-03-14T23:30:00.000Z');
  });
});
