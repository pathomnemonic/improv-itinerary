
import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedStay } from '../src/parse/tier1';

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

describe('parseTableStays table boundaries', () => {
  it('reads two tables with different column orders as separate stays', () => {
    // Table 1: columns are Property, Check-in, Check-out, Nights
    // Table 2: columns are Check-in, Property, Nights, Check-out (different order)
    const text = [
      '<table>',
      '<tr><th>Property</th><th>Check-in</th><th>Check-out</th><th>Nights</th></tr>',
      '<tr><td>Seaside Lodge</td><td>Mar 10, 2027</td><td>Mar 13, 2027</td><td>3</td></tr>',
      '</table>',
      '<table>',
      '<tr><th>Check-in</th><th>Property / destination</th><th>Nights</th><th>Check-out</th></tr>',
      '<tr><td>Apr 1, 2027</td><td>Mountain Retreat</td><td>2</td><td>Apr 3, 2027</td></tr>',
      '</table>',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(2);

    // First table
    expect(found[0].propertyName).toBe('Seaside Lodge');
    expect(found[0].checkInDate).toBe('2027-03-10');
    expect(found[0].checkOutDate).toBe('2027-03-13');
    expect(found[0].nights).toBe(3);

    // Second table: different column order must be respected
    expect(found[1].propertyName).toBe('Mountain Retreat');
    expect(found[1].checkInDate).toBe('2027-04-01');
    expect(found[1].checkOutDate).toBe('2027-04-03');
    expect(found[1].nights).toBe(2);
  });

  it('stops data rows at a new header row within the same table', () => {
    // One <table> with two header rows and data rows under each
    const text = [
      '<table>',
      '<tr><th>Property</th><th>Check-in</th><th>Check-out</th><th>Nights</th></tr>',
      '<tr><td>Hotel Alpha</td><td>Jun 1, 2027</td><td>Jun 3, 2027</td><td>2</td></tr>',
      '<tr><th>Accommodation</th><th>Check-in</th><th>Check-out</th><th>Nights</th></tr>',
      '<tr><td>Hotel Beta</td><td>Jun 5, 2027</td><td>Jun 8, 2027</td><td>3</td></tr>',
      '</table>',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(2);
    expect(found[0].propertyName).toBe('Hotel Alpha');
    expect(found[0].nights).toBe(2);
    expect(found[1].propertyName).toBe('Hotel Beta');
    expect(found[1].nights).toBe(3);
  });

  it('reads a single table with multiple rows correctly', () => {
    const text = [
      '<table>',
      '<tr><th>Component</th><th>Property / destination</th><th>Check-in</th><th>Check-out</th><th>Nights</th></tr>',
      '<tr><td>Stay</td><td>Coral Beach Inn</td><td>May 1, 2027</td><td>May 4, 2027</td><td>3</td></tr>',
      '<tr><td>Stay</td><td>Hilltop Villa</td><td>May 4, 2027</td><td>May 6, 2027</td><td>2</td></tr>',
      '</table>',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(2);
    expect(found[0].propertyName).toBe('Coral Beach Inn');
    expect(found[0].nights).toBe(3);
    expect(found[1].propertyName).toBe('Hilltop Villa');
    expect(found[1].nights).toBe(2);
  });

  it('does not read a second table row through the first table column indexes', () => {
    // The defect: when two tables have different column orders, the second
    // table's rows would be read using the first table's column indexes,
    // producing wrong dates or names. This test verifies the fix by
    // swapping property and check-in columns in the second table.
    const text = [
      '<table>',
      '<tr><th>Property</th><th>Check-in</th><th>Check-out</th><th>Nights</th></tr>',
      '<tr><td>First Hotel</td><td>Jan 10, 2027</td><td>Jan 12, 2027</td><td>2</td></tr>',
      '</table>',
      '<table>',
      '<tr><th>Check-in</th><th>Destination</th><th>Check-out</th><th>Nights</th></tr>',
      '<tr><td>Feb 20, 2027</td><td>Second Hotel</td><td>Feb 22, 2027</td><td>2</td></tr>',
      '</table>',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(2);
    // If the bug were present, Second Hotel would have its check-in and
    // property swapped (the first table's indexes would be used).
    expect(found[0].propertyName).toBe('First Hotel');
    expect(found[0].checkInDate).toBe('2027-01-10');
    expect(found[1].propertyName).toBe('Second Hotel');
    expect(found[1].checkInDate).toBe('2027-02-20');
    expect(found[1].checkOutDate).toBe('2027-02-22');
  });
});