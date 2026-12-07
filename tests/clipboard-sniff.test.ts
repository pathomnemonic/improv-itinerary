import { describe, expect, it } from 'vitest';
import { looksLikeBooking } from '../src/core/clipboard-sniff';

describe('looksLikeBooking', () => {
  it('recognizes fictional confirmations', () => {
    expect(looksLikeBooking('Booking confirmed. Flight ZZ214 departs 14 May at 08:40 from London. Booking reference: TESTA1. Gate opens 07:50, terminal 5.')).toMatchObject({ yes: true, kind: 'flight' });
    expect(looksLikeBooking('Your reservation is confirmed. Check-in 14 May 2027, check-out 17 May. 3 nights, 2 guests, room with a view at the Sample Guesthouse.')).toMatchObject({ yes: true, kind: 'stay' });
    expect(looksLikeBooking('Booking confirmation: train 9:15 on 2027-05-16, coach C, platform 4, Sample Rail. Reference TESTB2 for two passengers.')).toMatchObject({ yes: true, kind: 'train' });
  });
  it('rejects near misses', () => {
    expect(looksLikeBooking('milk\neggs\nbread\nbutter\ncheese\ntomatoes\nrice\ncoffee\nsoap\npaper towels\nbatteries').yes).toBe(false);
    expect(looksLikeBooking('Roses are red, violets are blue, a flight of fancy, and a poem for you, written at the table on a quiet afternoon in May.').yes).toBe(false);
    expect(looksLikeBooking('Hey, are we still on for dinner at 7:30? I booked nothing yet, let me know what works for you and the others tonight.').yes).toBe(false);
  });
  it('handles empty, huge and hostile input', () => {
    expect(looksLikeBooking('').yes).toBe(false);
    expect(looksLikeBooking('confirmation 10:00 flight '.repeat(1000)).yes).toBe(false);
    expect(looksLikeBooking(null as unknown as string).yes).toBe(false);
  });
});
