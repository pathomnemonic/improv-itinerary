import { describe, expect, it } from 'vitest';
import {
  blankDeadSections,
  parseTier1,
  type ParsedFlight,
  type ParsedStay,
} from '../src/parse/tier1';

// Slice 18 tier 1 safety fixes, part A (Dec 1, 2026): dead
// section blanking in both directions, and label aware flight
// schedule reading. Every fixture is fictional and built from
// the record's run proven examples
// (files/code-pass-01-slice-18-record-2026-12-01.md): GPT 1,
// GPT 2, GPT 3, GPT 6, and Claude 7.7.

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

const STAY_LINES = [
  'Harbor Lights Hotel',
  'Check-in: Fri, Mar 12, 2027',
  'Check-out: Sun, Mar 14, 2027',
  '2 nights',
];

describe('dead sections: cancelled headings (GPT 1)', () => {
  it('imports the stay when no cancellation heading is present (control)', () => {
    expect(stays(STAY_LINES.join('\n'))).toHaveLength(1);
  });

  it('does not import a stay headed "Booking cancelled"', () => {
    const text = ['Booking cancelled', ...STAY_LINES].join('\n');
    expect(stays(text)).toHaveLength(0);
    // The whole section is blanked, property line included.
    const blanked = blankDeadSections(text).split('\n');
    expect(blanked[1]).toBe('');
    expect(blanked[2]).toBe('');
    expect(blanked[3]).toBe('');
  });

  it('does not import a stay headed "Booking canceled" (American spelling)', () => {
    const text = ['Booking canceled', ...STAY_LINES].join('\n');
    expect(stays(text)).toHaveLength(0);
  });

  it('a live stay printing a cancellation policy still imports', () => {
    const text = [...STAY_LINES, 'Free cancellation until Mar 9, 2027'].join('\n');
    expect(stays(text)).toHaveLength(1);
  });

  it('a mid sentence "frequently cancelled" warning is not a cancellation stamp', () => {
    // Ravi's IndiGo warning (round 3 corpus): the word sits mid
    // sentence in a live confirmation, and the bookings printed
    // after it must survive.
    const text = [
      'BA123',
      'London (LHR) to Paris (CDG)',
      '14 March 2027 09:00 11:00',
      'Flights frequently cancelled Mar–Apr. Travel insurance strongly recommended.',
      'BA456',
      'Paris (CDG) to London (LHR)',
      '16 March 2027 12:00 13:30',
    ].join('\n');
    expect(flights(text).map((f) => f.flightNumber)).toEqual(['BA123', 'BA456']);
  });
});

describe('dead sections: negated cancellation (GPT 2(a))', () => {
  it('"Your booking is not cancelled" does not open a dead section', () => {
    const text = ['Your booking is not cancelled', ...STAY_LINES].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].propertyName).toBe('Harbor Lights Hotel');
  });

  it('"never cancelled" does not open a dead section', () => {
    const text = ['This reservation was never cancelled', ...STAY_LINES].join('\n');
    expect(stays(text)).toHaveLength(1);
  });

  it('"has not been canceled" does not open a dead section', () => {
    const text = ['Your flight has not been canceled', ...STAY_LINES].join('\n');
    expect(stays(text)).toHaveLength(1);
  });

  it('"no cancellation" does not open a dead section (noun form)', () => {
    // "no cancellation" does not match DEAD_CANCELLED_RE (which
    // requires "cancelled" or "canceled"), so this line is not a
    // dead marker at all and must pass through unchanged.
    const text = ['There is no cancellation on file', ...STAY_LINES].join('\n');
    expect(stays(text)).toHaveLength(1);
  });

  it('a plain "Booking cancelled" still opens a dead section (control)', () => {
    const text = ['Booking cancelled', ...STAY_LINES].join('\n');
    expect(stays(text)).toHaveLength(0);
  });

  it('"is not cancelled" with a flight block preserves the flight', () => {
    const text = [
      'Your booking is not cancelled',
      'BA123',
      'London (LHR) to Paris (CDG)',
      '14 March 2027 09:00 11:00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].flightNumber).toBe('BA123');
  });

  it('the negated line itself is blanked but nothing below it', () => {
    const text = ['Your booking is not cancelled', ...STAY_LINES].join('\n');
    const blanked = blankDeadSections(text).split('\n');
    // The negated cancel line is blanked (hasDeadMarker fires),
    // but isDeadSectionHeader returns false so no section opens.
    expect(blanked[0]).toBe('');
    expect(blanked[1]).toBe('Harbor Lights Hotel');
    expect(blanked[2]).toBe('Check-in: Fri, Mar 12, 2027');
    expect(blanked[3]).toBe('Check-out: Sun, Mar 14, 2027');
  });
});

describe('dead sections: warning sentences blank alone (GPT 2, Claude 7.7)', () => {
  it('a "do not use" warning about a thing in the world does not eat the live stay under it', () => {
    const text = ['Do not use the old entrance', ...STAY_LINES, 'End of itinerary'].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].checkInDate).toBe('2027-03-12');
    // Only the warning line itself is blanked; the stay and the
    // End line survive untouched.
    const blanked = blankDeadSections(text).split('\n');
    expect(blanked[0]).toBe('');
    expect(blanked[1]).toBe('Harbor Lights Hotel');
    expect(blanked[blanked.length - 1]).toBe('End of itinerary');
  });

  it('a backward looking "was superseded" sentence does not eat the live flight after it', () => {
    const text = [
      'This quotation was superseded',
      'BA123 London (LHR) to Paris (CDG)',
      '14 March 2027 09:00 11:00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(540);
    expect(found[0].arriveMin).toBe(660);
  });

  it('"do not use" aimed at the document itself is still a header', () => {
    const text = ['Do not use for travel', ...STAY_LINES].join('\n');
    expect(stays(text)).toHaveLength(0);
  });
});

describe('dead sections: unclosed sections blank their booking lines (GPT 3)', () => {
  it('blanks a VOID section whose property line carries no signal', () => {
    const text = [
      'VOID',
      'Property: Example Hotel',
      'Check-in: 14 March 2027',
      'Check-out: 16 March 2027',
    ].join('\n');
    expect(blankDeadSections(text).split('\n')).toEqual(['', '', '', '']);
  });

  it('blanks a VOID section whose property name stands bare, with no label', () => {
    const text = ['VOID', ...STAY_LINES].join('\n');
    expect(stays(text)).toHaveLength(0);
    const blanked = blankDeadSections(text).split('\n');
    expect(blanked[1]).toBe('');
    expect(blanked[2]).toBe('');
    expect(blanked[3]).toBe('');
  });

  it('blanks the corpus ferry stamp and its block, but nothing past a blank line', () => {
    const text = [
      'VOID — DO NOT USE FOR TRAVEL',
      'Ferry: Old Boat',
      'Departure: 07:00',
      '',
      ...STAY_LINES,
      'End of itinerary',
    ].join('\n');
    const blanked = blankDeadSections(text).split('\n');
    expect(blanked[1]).toBe('');
    expect(blanked[2]).toBe('');
    expect(blanked[4]).toBe('Harbor Lights Hotel');
    expect(blanked[blanked.length - 1]).toBe('End of itinerary');
    expect(stays(text)).toHaveLength(1);
  });
});

describe('dead sections: closed sections', () => {
  it('blanks through the section’s own End line and no further', () => {
    const text = [
      '----- Earlier quotation, retained for context; NOT A BOOKING -----',
      'Arrival 13/07/27',
      'Departure 15/07/27',
      '----- End superseded quotation -----',
      ...STAY_LINES,
    ].join('\n');
    const blanked = blankDeadSections(text).split('\n');
    expect(blanked.slice(0, 4)).toEqual(['', '', '', '']);
    expect(blanked[4]).toBe('Harbor Lights Hotel');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].checkInDate).toBe('2027-03-12');
  });

  it('an End line across a blank line does not close the section', () => {
    const text = [
      'VOID',
      'Property: Example Hotel',
      'Check-in: 14 March 2027',
      '',
      'Check-out: 16 March 2027',
      'End of itinerary',
    ].join('\n');
    const blanked = blankDeadSections(text).split('\n');
    // The first block is the dead section; what follows the
    // blank line is a new block and stays.
    expect(blanked[1]).toBe('');
    expect(blanked[2]).toBe('');
    expect(blanked[4]).toBe('Check-out: 16 March 2027');
    expect(blanked[5]).toBe('End of itinerary');
  });
});

describe('flight schedule: labels govern (GPT 6)', () => {
  it('a check in cutoff never becomes the departure', () => {
    const text = [
      'BA123',
      'London (LHR) to Paris (CDG)',
      '14 March 2027',
      'Check-in closes: 08:00',
      'Departure: 09:00',
      'Arrival: 11:00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(540);
    expect(found[0].arriveMin).toBe(660);
    // The cutoff is still read as a cutoff on the same booking.
    expect(found[0].cutoffs).toEqual([{ label: 'Check-in closes', atISO: '2027-03-14T08:00:00' }]);
  });

  it('a boarding time never becomes the departure of an unlabeled schedule', () => {
    const text = [
      'BA123',
      'London (LHR) to Paris (CDG)',
      '14 March 2027',
      'Boarding: 08:30',
      '09:00 11:00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(540);
    expect(found[0].arriveMin).toBe(660);
  });

  it('an unlabeled chunk keeps the positional reading (control)', () => {
    const text = ['BA123', 'London (LHR) to Paris (CDG)', '14 March 2027 09:00 11:00'].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(540);
    expect(found[0].arriveMin).toBe(660);
  });

  it('reads the label and value layout: the value on the next line', () => {
    const text = [
      'BA123',
      'London (LHR) to Paris (CDG)',
      '14 March 2027',
      'Departure:',
      '09:00',
      'Arrival:',
      '11:00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(540);
    expect(found[0].arriveMin).toBe(660);
  });

  it('a labeled departure pairs with the unlabeled arrival after it, not its own echo', () => {
    const text = [
      'BA123',
      'London (LHR) to Paris (CDG)',
      '14 March 2027',
      'Departure: 09:00',
      '09:00 11:00',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(540);
    expect(found[0].arriveMin).toBe(660);
  });

  it('a +1 marker after the labeled arrival still rolls the arrival date', () => {
    const text = [
      'BA123',
      'London (LHR) to Paris (CDG)',
      '14 March 2027',
      'Check-in closes: 08:00',
      'Departure: 23:30',
      'Arrival: 01:15 +1',
    ].join('\n');
    const found = flights(text);
    expect(found).toHaveLength(1);
    expect(found[0].departMin).toBe(1410);
    expect(found[0].arriveMin).toBe(75);
    expect(found[0].arriveDateIso).toBe('2027-03-15');
  });
});
