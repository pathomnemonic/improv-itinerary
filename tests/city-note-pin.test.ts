import { describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { cityKey, cityNotePinHtml, cityNotePins } from '../src/ui/city-note-pin';

// City note pins: the first day in each city carries that city's
// Essentials safety notes at the top of its Plan day card. Cities and
// stays here are fictional; Lisbon and Tokyo resolve to the bundled
// Essentials city notes.

function makeDay(overrides: Partial<Day> = {}): Day {
  return {
    id: 'day_1',
    tripId: 'trip_1',
    date: '2027-03-01',
    title: '',
    note: '',
    ...overrides,
  };
}

function stay(dayId: string, city: string, overrides: Partial<Item> = {}): Item {
  return {
    id: 'stay_' + dayId,
    tripId: 'trip_1',
    dayId,
    kind: 'booking',
    title: 'Fictional Hotel ' + city,
    notes: '',
    startMin: 900,
    endMin: 960,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: {
      subtype: 'hotel',
      provider: 'Fictional Stays',
      reference: 'FAKE99',
      address: '1 Fictional Street, ' + city,
      cutoffs: [],
    },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

describe('cityNotePins', () => {
  it('pins only the first day in each city', () => {
    const days = [
      makeDay({ id: 'day_1', date: '2027-03-01' }),
      makeDay({ id: 'day_2', date: '2027-03-02' }),
      makeDay({ id: 'day_3', date: '2027-03-03' }),
      makeDay({ id: 'day_4', date: '2027-03-04' }),
    ];
    const items = [
      stay('day_1', 'Lisbon'),
      stay('day_2', 'Lisbon'),
      stay('day_3', 'Tokyo'),
      stay('day_4', 'Tokyo'),
    ];
    const pins = cityNotePins(days, items);
    expect([...pins.keys()]).toEqual(['day_1', 'day_3']);
    expect(pins.get('day_1')?.city).toBe('Lisbon');
    expect(pins.get('day_1')?.notes.length).toBeGreaterThanOrEqual(1);
    expect(pins.get('day_3')?.city).toBe('Tokyo');
  });

  it('decides first days by date order, not input order', () => {
    const days = [
      makeDay({ id: 'day_2', date: '2027-03-02' }),
      makeDay({ id: 'day_1', date: '2027-03-01' }),
    ];
    const items = [stay('day_1', 'Lisbon'), stay('day_2', 'Lisbon')];
    const pins = cityNotePins(days, items);
    expect([...pins.keys()]).toEqual(['day_1']);
  });

  it('a returning visit to the same city does not pin again', () => {
    const days = [
      makeDay({ id: 'day_1', date: '2027-03-01' }),
      makeDay({ id: 'day_2', date: '2027-03-02' }),
      makeDay({ id: 'day_3', date: '2027-03-03' }),
    ];
    const items = [stay('day_1', 'Lisbon'), stay('day_2', 'Tokyo'), stay('day_3', 'Lisbon')];
    const pins = cityNotePins(days, items);
    expect([...pins.keys()]).toEqual(['day_1', 'day_2']);
  });

  it('folds diacritics in the city dedup key, so accented and unaccented spellings are one city', () => {
    expect(cityKey('Reykjavík')).toBe(cityKey('Reykjavik'));
    expect(cityKey('  São   Paulo ')).toBe('sao paulo');
    expect(cityKey('Zürich')).toBe('zurich');
    // And through the pin dedup itself: Lisbon spelled with an
    // accent on a later day keys the same as the pinned first day.
    expect(cityKey('Lisbón')).toBe(cityKey('Lisbon'));
    const days = [
      makeDay({ id: 'day_1', date: '2027-03-01' }),
      makeDay({ id: 'day_2', date: '2027-03-02' }),
    ];
    const items = [stay('day_1', 'Lisbon'), stay('day_2', 'Lisbon')];
    const pins = cityNotePins(days, items);
    expect([...pins.keys()]).toEqual(['day_1']);
  });

  it('a city with no bundled safety notes gets no pin', () => {
    // China has an essentials entry but no city notes for its places.
    const days = [makeDay({ id: 'day_1' })];
    const items = [stay('day_1', 'Beijing')];
    expect(cityNotePins(days, items).size).toBe(0);
  });

  it('a day with no resolvable city gets no pin', () => {
    const days = [makeDay({ id: 'day_1', title: '' })];
    expect(cityNotePins(days, []).size).toBe(0);
  });
});

describe('cityNotePinHtml', () => {
  it('renders the notes with a route to the full Essentials section', () => {
    const html = cityNotePinHtml(
      { dayId: 'day_1', city: 'Lisbon', notes: ['Watch the trams.'] },
      'trip_1',
    );
    expect(html).toContain('Safety in Lisbon');
    expect(html).toContain('Watch the trams.');
    expect(html).toContain('href="#/trip/trip_1/essentials"');
    expect(html).toContain('Full Essentials for Lisbon');
  });

  it('escapes user shaped city and note text', () => {
    const html = cityNotePinHtml(
      { dayId: 'day_1', city: '<City>', notes: ['a & b'] },
      'trip_1',
    );
    expect(html).not.toContain('<City>');
    expect(html).toContain('&lt;City&gt;');
    expect(html).toContain('a &amp; b');
  });
});
