import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedStay } from '../src/parse/tier1';

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

describe('parseTableStays provider detection', () => {
  const tableTemplate = (providerLine: string) =>
    [
      providerLine,
      'Booking reference: TABLE01',
      '<table>',
      '<tr><th>Property</th><th>Check-in</th><th>Check-out</th><th>Nights</th></tr>',
      '<tr><td>Seaside Lodge</td><td>Jun 10, 2027</td><td>Jun 13, 2027</td><td>3</td></tr>',
      '</table>',
    ].join('\n');

  it('detects Hostelworld as the provider for a table stay', () => {
    const found = stays(tableTemplate('Hostelworld booking confirmation'));
    expect(found).toHaveLength(1);
    expect(found[0].provider).toBe('Hostelworld');
  });

  it('detects Expedia as the provider for a table stay', () => {
    const found = stays(tableTemplate('Expedia itinerary confirmation'));
    expect(found).toHaveLength(1);
    expect(found[0].provider).toBe('Expedia');
  });

  it('detects Booking.com as the provider for a table stay', () => {
    const found = stays(tableTemplate('Your Booking.com reservation'));
    expect(found).toHaveLength(1);
    expect(found[0].provider).toBe('Booking.com');
  });

  it('defaults to Hotel when no provider is detected', () => {
    const found = stays(tableTemplate('Your reservation'));
    expect(found).toHaveLength(1);
    expect(found[0].provider).toBe('Hotel');
  });
});
