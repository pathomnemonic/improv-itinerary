import { describe, expect, it } from 'vitest';
import {
  buildLifeline,
  buildLifelineText,
  lifelineTextFilename,
  renderLifelineText,
} from '../src/core/lifeline';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

// Lifeline as plain text (core/lifeline.ts renderLifelineText and
// buildLifelineText): the same facts as the lock screen image, for
// the paper and text path. All data fictional.

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'wren',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function booking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: 'Test Provider', reference: 'TESTBK', address: '', cutoffs: [], ...overrides };
}

function makeDay(overrides: Partial<Day> = {}): Day {
  return { id: 'day_1', tripId: 'trip_1', date: '2027-05-14', title: '', note: '', ...overrides };
}

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Iberia in spring',
  startDate: '2027-05-14',
  endDate: '2027-05-15',
  destinations: ['Lisbon'],
  createdBy: 'wren',
  createdAtISO: '2027-03-01T00:00:00Z',
};

function fixture() {
  const days = [
    makeDay({ id: 'day_1', date: '2027-05-14', title: 'Arrival' }),
    makeDay({ id: 'day_2', date: '2027-05-15', title: 'Old town' }),
  ];
  const stay = makeItem({
    dayId: 'day_1',
    kind: 'booking',
    title: 'Casa Exemplo Suites',
    startMin: 1200,
    booking: booking({
      subtype: 'hotel',
      address: 'Rua das Flores 12, Lisbon',
      checkInDate: '2027-05-14',
      checkOutDate: '2027-05-16',
      nights: 2,
    }),
  });
  const items = [
    makeItem({ dayId: 'day_1', kind: 'anchor', title: 'Castle viewpoint', startMin: 900, endMin: 1020 }),
    makeItem({
      dayId: 'day_1', kind: 'booking', title: 'Flight to Lisbon', startMin: 570, endMin: 690,
      booking: booking({ subtype: 'flight', fromCity: 'Madrid', toCity: 'Lisbon', reference: 'FLT-LIS-1' }),
    }),
    stay,
    makeItem({ dayId: 'day_1', kind: 'bench', title: 'Bench idea not in the text', startMin: 800 }),
  ];
  return { days, items };
}

describe('lifeline plain text', () => {
  it('carries the same facts as the image: date, anchors in order, stay and address, emergency numbers', () => {
    const { days, items } = fixture();
    const text = buildLifelineText({ trip: TRIP, day: days[0], days, items });
    expect(text).toContain('LIFELINE');
    expect(text).toContain('May 14, 2027');
    expect(text).toContain('Arrival');
    expect(text).toContain('9:30 AM to 11:30 AM: Flight to Lisbon');
    expect(text).toContain('3:00 PM to 5:00 PM: Castle viewpoint');
    expect(text.indexOf('Flight to Lisbon')).toBeLessThan(text.indexOf('Castle viewpoint'));
    expect(text).toContain('Tonight');
    expect(text).toContain('Casa Exemplo Suites');
    expect(text).toContain('Rua das Flores 12, Lisbon');
    expect(text).toContain('Emergency in Portugal');
    expect(text).toContain('All emergencies: 112');
    expect(lifelineTextFilename(days[0])).toBe('lifeline-2027-05-14.txt');
    // Same exclusions as the image: no bench, no references, no buddy.
    expect(text).not.toContain('Bench idea');
    expect(text).not.toContain('FLT-LIS-1');
    expect(text).not.toContain('TESTBK');
    expect(text.toLowerCase()).not.toContain('buddy');
  });

  it('matches renderLifelineText over buildLifeline, and is deterministic', () => {
    const { days, items } = fixture();
    const lifeline = buildLifeline({ trip: TRIP, day: days[0], days, items });
    expect(renderLifelineText(lifeline)).toBe(buildLifelineText({ trip: TRIP, day: days[0], days, items }));
    expect(buildLifelineText({ trip: TRIP, day: days[0], days, items })).toBe(
      buildLifelineText({ trip: TRIP, day: days[0], days, items }),
    );
  });

  it('does not truncate a long address or title the way the image canvas must', () => {
    const longAddress =
      'Rua das Flores 12, Bairro Alto District, Lisbon 4050-262, Portugal, Europe, Building C, Third Floor, Reception Desk';
    const day = makeDay({ id: 'day_1', date: '2027-05-14' });
    const stay = makeItem({
      dayId: 'day_1', kind: 'booking',
      title: 'Casa Exemplo Suites Grand Deluxe Riverside Residence and Spa Lisboa',
      startMin: 1200,
      booking: booking({ subtype: 'hotel', address: longAddress, checkInDate: '2027-05-14', checkOutDate: '2027-05-15', nights: 1 }),
    });
    const text = buildLifelineText({ trip: TRIP, day, days: [day], items: [stay] });
    expect(text).toContain(longAddress);
    expect(text).toContain('Casa Exemplo Suites Grand Deluxe Riverside Residence and Spa Lisboa');
    expect(text).not.toContain('…');
  });

  it('omits the stay and emergency blocks for a morning with neither', () => {
    const trip: Trip = { ...TRIP, destinations: ['Atlantis City'] };
    const day = makeDay({ id: 'day_1', date: '2027-06-01', title: 'Atlantis City' });
    const items = [makeItem({ dayId: 'day_1', kind: 'anchor', title: 'Harbor walk', startMin: 540 })];
    const text = buildLifelineText({ trip, day, days: [day], items });
    expect(text).toContain('9:00 AM: Harbor walk');
    expect(text).not.toContain('Tonight');
    expect(text).not.toContain('Emergency in');
  });

  it('renders the current morning day: the second day resolves its own anchors and the covering stay', () => {
    const { days, items } = fixture();
    const withDay2 = [
      ...items,
      makeItem({ dayId: 'day_2', kind: 'anchor', title: 'Tram ride', startMin: 600, endMin: 660 }),
    ];
    const text = buildLifelineText({ trip: TRIP, day: days[1], days, items: withDay2 });
    expect(text).toContain('May 15, 2027');
    expect(text).toContain('10:00 AM to 11:00 AM: Tram ride');
    expect(text).toContain('Casa Exemplo Suites');
    expect(text).not.toContain('Flight to Lisbon');
  });
});
