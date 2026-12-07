import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';

const first = (text: string) => parseTier1(text).bookings[0] as unknown as Record<string, unknown> | undefined;

describe('battery fixes', () => {
  it('reads a flight whose cities are written in Japanese', () => {
    const b = first('便名 NH112 東京(HND) → 大阪(ITM)\n2027年6月5日 08:00 - 09:15');
    expect(b).toMatchObject({ kind: 'flight', flightNumber: 'NH112', fromCode: 'HND', toCode: 'ITM', dateIso: '2027-06-05', departMin: 480 });
  });
  it('reads four digit clocks after Dep and Arr labels', () => {
    const b = first('Flight BA 548\nFrom LHR London Heathrow   To FCO Rome Fiumicino\nDate 14JUN27   Dep 0645   Arr 1005');
    expect(b).toMatchObject({ kind: 'flight', departMin: 405, arriveMin: 605 });
  });
  it('does not turn an unlabeled four digit number into a time', () => {
    expect(first('Booking reference 0645\nSome other text 1005')).toBeUndefined();
  });
  it('reads an unlabeled event ticket with doors and show times', () => {
    const b = first('Your tickets\nOrder number: TESTEV1\nSummer Concert at Royal Albert Hall\nFri 2 Jul 2027, doors 6:30 PM, show 7:30 PM\nStalls Row F Seat 12');
    expect(b).toMatchObject({ kind: 'event', title: 'Summer Concert', venue: 'Royal Albert Hall', dateIso: '2027-07-02', startMin: 1170, doorsMin: 1110, row: 'F', seat: '12' });
  });
  it('refuses an event line with no ticket wording or two candidate titles', () => {
    expect(first('Summer Concert at Royal Albert Hall\nFri 2 Jul 2027, show 7:30 PM')).toBeUndefined();
    expect(first('Your tickets\nSummer Concert at Royal Albert Hall\nWinter Show at Wembley Arena\nFri 2 Jul 2027, show 7:30 PM')).toBeUndefined();
  });
  it('reads the abbreviation Jul as July in a stay', () => {
    const b = first('Hotel Aurora Lisbon\nCheck-in: 2 Jul 2027\nCheck-out: 5 Jul 2027');
    expect(b).toMatchObject({ kind: 'hotel', checkInDate: '2027-07-02', checkOutDate: '2027-07-05' });
  });
});
