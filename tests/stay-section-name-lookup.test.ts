import { describe, expect, it } from 'vitest';
import { parseTier1, type ParsedStay } from '../src/parse/tier1';

// fix/stay-section-name-lookup: an all caps property name is title cased
// by displayNameCase, but staySectionText used to locate the property
// line by case sensitive comparison. The section came back empty and
// withStayExtras lost the balance, address, cutoffs, cancellation
// and arrival details. After the fix, the lookup is case insensitive.

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

describe('stay section name lookup for all caps properties', () => {
  it('reads balance due, address, cutoffs, cancellation and arrival details for an all caps property', () => {
    const text = [
      'RUNWAY FERN HOTEL',
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'Double Room',
      'Address: 42 Airport Road, Auckland',
      'Balance due: NZD 180.00',
      'Check-in closes: 11:00 PM',
      'Free cancellation before Mar 10, 2027',
      'Entrance: Side door past the lobby',
      'Booking reference: ALLCAPS1',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    // The name is title cased from the all caps banner.
    expect(found[0].propertyName).toBe('Runway Fern Hotel');
    // All extras must be read from the stay section despite the
    // case mismatch between propertyName and the printed line.
    expect(found[0].balanceDueAmount).toBe(180);
    expect(found[0].balanceDueCurrency).toBe('NZD');
    expect(found[0].address).toBe('42 Airport Road, Auckland');
    expect(found[0].cutoffs).toEqual([
      { label: 'Check-in closes', atISO: '2027-03-12T23:00:00' },
    ]);
    expect(found[0].cancellationDeadlineISO).toBe('2027-03-10');
    expect(found[0].arrival?.entrance).toBe('Side door past the lobby');
  });

  it('reads extras for all caps property in a combined flight and stay paste', () => {
    const text = [
      'ZZ Airways booking confirmation',
      'Booking reference: COMBO1',
      'ZZ300 London (LHR) to Auckland (AKL)',
      'Thu, Mar 11, 2027 9:00 AM - Fri, Mar 12, 2027 7:00 AM',
      'Total paid USD 900.00',
      '',
      'RUNWAY FERN HOTEL',
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'Balance due: NZD 180.00',
      'Address: 42 Airport Road, Auckland',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].propertyName).toBe('Runway Fern Hotel');
    expect(found[0].balanceDueAmount).toBe(180);
    expect(found[0].balanceDueCurrency).toBe('NZD');
    expect(found[0].address).toBe('42 Airport Road, Auckland');
  });

  it('still reads extras for a mixed case property (no regression)', () => {
    const text = [
      'Harbor Lights Hotel',
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'Address: 7 Waterfront Drive, Auckland',
      'Balance due: NZD 90.00',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].propertyName).toBe('Harbor Lights Hotel');
    expect(found[0].balanceDueAmount).toBe(90);
    expect(found[0].address).toBe('7 Waterfront Drive, Auckland');
  });
});
