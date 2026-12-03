import { describe, expect, it } from 'vitest';
import { parseTier1, type ParsedFlight, type ParsedStay } from '../src/parse/tier1';

function flights(text: string): ParsedFlight[] {
return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

function stays(text: string): ParsedStay[] {
return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

describe('section boundary flight detector (fix/section-boundary-flight-detector)', () => {
it('a bare six digit reference line does not truncate the stay section', () => {
// A stay whose own text prints "Reference: 123456" should not
// have its section cut short at that line: the old weak regex
// matched "12" + "3456" as a flight token.
const text = [
'Seaside Lodge',
'Check-in: Fri, Mar 12, 2027',
'Check-out: Sun, Mar 14, 2027',
'2 nights',
'Reference: 123456',
'Address: 14 Ocean Drive, Seaside Town',
].join('\n');
const found = stays(text);
expect(found).toHaveLength(1);
expect(found[0].propertyName).toBe('Seaside Lodge');
expect(found[0].reference).toBe('123456');
});

it('a hyphenated flight number starts the flight section', () => {
// FO-417 is a valid flight number parseFlights accepts; the
// section boundary finder must also recognise it.
const text = [
'FO-417 Lisbon (LIS) to Porto (OPO)',
'Fri, Mar 12, 2027 09:00 - 10:00',
'Total paid EUR 85.00',
].join('\n');
const found = flights(text);
expect(found).toHaveLength(1);
expect(found[0].flightNumber).toBe('FO417');
expect(found[0].totalPaidAmount).toBe(85);
});

it('a line labeled as a booking reference is not a flight boundary', () => {
// "Booking reference: AB123" should not be treated as a flight
// boundary by the section finders, because NON_FLIGHT_TOKEN_LABEL
// excludes it.
const text = [
'Seaside Lodge',
'Booking reference: AB123',
'Check-in: Fri, Mar 12, 2027',
'Check-out: Sun, Mar 14, 2027',
'2 nights',
'Address: 14 Ocean Drive, Seaside Town',
].join('\n');
const found = stays(text);
expect(found).toHaveLength(1);
expect(found[0].propertyName).toBe('Seaside Lodge');
});

it('a combined flight and stay paste assigns the total to the correct booking with a hyphenated flight', () => {
// The flight section must start at the hyphenated flight number
// line, and the stay section must end there, so the total paid
// printed in the flight section belongs to the flight.
const text = [
'Seaside Lodge',
'Check-in: Fri, Mar 12, 2027',
'Check-out: Sun, Mar 14, 2027',
'2 nights',
'FO-417 Lisbon (LIS) to Porto (OPO)',
'Fri, Mar 14, 2027 09:00 - 10:00',
'Total paid EUR 85.00',
].join('\n');
const foundFlights = flights(text);
const foundStays = stays(text);
expect(foundFlights).toHaveLength(1);
expect(foundStays).toHaveLength(1);
expect(foundFlights[0].totalPaidAmount).toBe(85);
expect(foundStays[0].totalPaidAmount).toBeUndefined();
});

it('a stay section does not truncate at a reference line in a combined paste', () => {
// In a combined paste the stay section's end finder should not
// stop at a bare six digit reference printed inside the stay.
const text = [
'BA502 London Heathrow (LHR) to Lisbon (LIS)',
'Friday 11 June 2027',
'Departs: 07:40',
'Arrives: 10:35',
'Seaside Lodge',
'Check-in: Fri, Jun 11, 2027',
'Check-out: Mon, Jun 14, 2027',
'3 nights',
'Booking reference: 123456',
'Address: 14 Ocean Drive, Seaside Town',
].join('\n');
const foundStays = stays(text);
expect(foundStays).toHaveLength(1);
expect(foundStays[0].address).toBe('14 Ocean Drive, Seaside Town');
});
});
