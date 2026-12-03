import { describe, expect, it } from 'vitest';
import type { BookingDetails, Item } from '../src/core/types';
import {
  balanceUrlClosers,
  costLabel,
  expansionKind,
  fallbackArtKey,
  flightLocalLabel,
  linkifySegments,
  notesRowValue,
  showsTicketAction,
  urlInText,
} from '../src/ui/expansion';

let seq = 0;

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Untitled',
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
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return {
    subtype: 'other',
    provider: '',
    reference: '',
    address: '',
    cutoffs: [],
    ...overrides,
  };
}

describe('expansionKind', () => {
  it('maps a flight booking to flight', () => {
    const item = makeItem({ kind: 'booking', booking: makeBooking({ subtype: 'flight' }) });
    expect(expansionKind(item)).toBe('flight');
  });

  it('maps a hotel booking to stay', () => {
    const item = makeItem({ kind: 'booking', booking: makeBooking({ subtype: 'hotel' }) });
    expect(expansionKind(item)).toBe('stay');
  });

  it('maps tour and other bookings to booking', () => {
    for (const subtype of ['tour', 'other'] as const) {
      const item = makeItem({ kind: 'booking', booking: makeBooking({ subtype }) });
      expect(expansionKind(item), subtype).toBe('booking');
    }
  });

  it('maps a transport booking to transport', () => {
    const item = makeItem({ kind: 'booking', booking: makeBooking({ subtype: 'transport' }) });
    expect(expansionKind(item)).toBe('transport');
  });

  it('maps a booking kind without details to booking', () => {
    expect(expansionKind(makeItem({ kind: 'booking', booking: null }))).toBe('booking');
  });

  it('maps an anchor item to anchor', () => {
    expect(expansionKind(makeItem({ kind: 'anchor' }))).toBe('anchor');
  });

  it('maps a bench item to bench even when it carries booking details', () => {
    const item = makeItem({
      kind: 'bench',
      booking: makeBooking({ subtype: 'flight' }),
    });
    expect(expansionKind(item)).toBe('bench');
  });
});

describe('showsTicketAction', () => {
  it('is true for flight, stay, and generic bookings', () => {
    for (const subtype of ['flight', 'hotel', 'tour', 'transport', 'other'] as const) {
      const item = makeItem({ kind: 'booking', booking: makeBooking({ subtype }) });
      expect(showsTicketAction(item), subtype).toBe(true);
    }
    expect(showsTicketAction(makeItem({ kind: 'booking', booking: null }))).toBe(true);
  });

  it('is false for anchors and bench Ideas, even ones carrying booking details', () => {
    expect(showsTicketAction(makeItem({ kind: 'anchor' }))).toBe(false);
    expect(
      showsTicketAction(makeItem({ kind: 'bench', booking: makeBooking({ subtype: 'flight' }) })),
    ).toBe(false);
  });

  it('is true for a booking whose title classifies it as a restaurant', () => {
    // A generic booking with a Cuisine line gets expansionKind 'restaurant',
    // but showsTicketAction must still return true because item.kind is 'booking'.
    const item = makeItem({
      kind: 'booking',
      title: 'Dinner at Fictional Table',
      notes: 'Cuisine: Fictional Fusion.',
      booking: makeBooking({ subtype: 'other', reference: 'REST-123' }),
    });
    expect(expansionKind(item)).toBe('restaurant');
    expect(showsTicketAction(item)).toBe(true);
  });

  it('is true for a booking whose title classifies it as an appointment', () => {
    // A generic booking with appointment signals gets expansionKind 'appointment',
    // but showsTicketAction must still return true because item.kind is 'booking'.
    const item = makeItem({
      kind: 'booking',
      title: 'Interview with Fictional Program',
      notes: 'Platform: Fictional Meet. Join at https://meet.example.test/room.',
      booking: makeBooking({ subtype: 'other', reference: 'APPT-456' }),
    });
    expect(expansionKind(item)).toBe('appointment');
    expect(showsTicketAction(item)).toBe(true);
  });

  it('is false for an anchor that classifies as a restaurant', () => {
    const item = makeItem({
      kind: 'anchor',
      title: 'Dinner somewhere',
      notes: 'Cuisine: Thai.',
    });
    expect(expansionKind(item)).toBe('restaurant');
    expect(showsTicketAction(item)).toBe(false);
  });
});

describe('notesRowValue', () => {
  it('returns the remainder after the gloss sentence when the gloss came from the notes', () => {
    const item = makeItem({ notes: 'First sentence. Second sentence stays.' });
    expect(notesRowValue(item, false)).toBe('Second sentence stays.');
  });

  it('returns the full notes when a gloss was supplied, for bookings too', () => {
    const item = makeItem({
      kind: 'booking',
      booking: makeBooking({ subtype: 'flight' }),
      notes: 'First sentence. Second sentence stays.',
    });
    expect(notesRowValue(item, true)).toBe('First sentence. Second sentence stays.');
  });

  it('returns the remainder for a booking when the gloss came from the notes', () => {
    const item = makeItem({
      kind: 'booking',
      booking: makeBooking({ subtype: 'hotel' }),
      notes: 'Check in at the front desk. Ask for a quiet room.',
    });
    expect(notesRowValue(item, false)).toBe('Ask for a quiet room.');
  });

  it('is empty when the notes are a single sentence consumed by the gloss', () => {
    expect(notesRowValue(makeItem({ notes: 'Only one sentence.' }), false)).toBe('');
  });

  it('is empty when there are no notes', () => {
    expect(notesRowValue(makeItem({ notes: '' }), false)).toBe('');
    expect(notesRowValue(makeItem({ notes: '' }), true)).toBe('');
  });
});

// Every flight, carrier route, and instant below is fictional. The
// expected labels are hard coded from the IANA rules for each zone,
// in the same style as the tz hostile matrix: the expansion's Arrives
// row must carry the day change marker the ticket view already shows,
// because the expansion is the flight's main detail surface.
describe('flightLocalLabel day change marker', () => {
  // Date line: Auckland (NZDT, UTC+13) to Los Angeles (PST, UTC-8).
  // Departing Sat Jan 16, 2027 at 12:30 AM NZDT is Jan 15 11:30 UTC;
  // arriving Jan 15 23:30 UTC is Fri Jan 15 3:30 PM in Los Angeles,
  // one local day EARLIER than the departure.
  const AKL_DEP_UTC = '2027-01-15T11:30:00.000Z';
  const LAX_ARR_UTC = '2027-01-15T23:30:00.000Z';
  const AKL_REF = { iso: AKL_DEP_UTC, code: 'AKL', city: 'Auckland' };

  it('marks a date line arrival with -1 day, before the city suffix', () => {
    expect(flightLocalLabel(LAX_ARR_UTC, 'LAX', 'Los Angeles', AKL_REF)).toBe(
      'Fri, Jan 15 · 3:30 PM · -1 day · Los Angeles',
    );
  });

  it('leaves the departure row unchanged', () => {
    expect(flightLocalLabel(AKL_DEP_UTC, 'AKL', 'Auckland')).toBe(
      'Sat, Jan 16 · 12:30 AM · Auckland',
    );
  });

  it('marks an arrival one local day after departure with +1 day', () => {
    // Overnight: Phoenix (MST, UTC-7) Fri Jun 11, 2027 10:55 PM is
    // Jun 12 05:55 UTC; Denver (MDT, UTC-6) Sat Jun 12 1:40 AM is
    // Jun 12 07:40 UTC.
    expect(
      flightLocalLabel('2027-06-12T07:40:00.000Z', 'DEN', 'Denver', {
        iso: '2027-06-12T05:55:00.000Z',
        code: 'PHX',
        city: 'Phoenix',
      }),
    ).toBe('Sat, Jun 12 · 1:40 AM · +1 day · Denver');
  });

  it('renders a same day arrival byte identical to the pre change label', () => {
    // Los Angeles to San Francisco, both on Fri Jun 11, 2027 local:
    // 9:00 AM PDT (16:00 UTC) to 11:30 AM PDT (18:30 UTC).
    const withRef = flightLocalLabel('2027-06-11T18:30:00.000Z', 'SFO', 'San Francisco', {
      iso: '2027-06-11T16:00:00.000Z',
      code: 'LAX',
      city: 'Los Angeles',
    });
    expect(withRef).toBe('Fri, Jun 11 · 11:30 AM · San Francisco');
    expect(withRef).toBe(flightLocalLabel('2027-06-11T18:30:00.000Z', 'SFO', 'San Francisco'));
  });

  it('marks an arrival whose code is unmapped but whose city resolves through the fallback', () => {
    // TKX is not in AIRPORT_ZONES; Tokyo resolves through CITY_ZONES
    // (Asia/Tokyo), the path ticket.ts cannot cover. Departing Los
    // Angeles Fri Jan 15, 2027 10:00 AM PST (18:00 UTC), arriving
    // Sat Jan 16 3:00 PM JST (06:00 UTC): +1 day through the fallback.
    expect(
      flightLocalLabel('2027-01-16T06:00:00.000Z', 'TKX', 'Tokyo', {
        iso: '2027-01-15T18:00:00.000Z',
        code: 'LAX',
        city: 'Los Angeles',
      }),
    ).toBe('Sat, Jan 16 · 3:00 PM · +1 day · Tokyo');
  });
});

describe('fallbackArtKey', () => {
  it('picks sunrise for a sunrise title, ahead of the temple word in it', () => {
    expect(fallbackArtKey(makeItem({ title: 'Sunrise at Angkor' }))).toBe('sunrise');
  });

  it('picks train for a night train title', () => {
    expect(fallbackArtKey(makeItem({ title: 'Night train to Hanoi' }))).toBe('train');
  });

  it('picks temple, market, waterfall, beach, mountain, and food from title words', () => {
    expect(fallbackArtKey(makeItem({ title: 'Wat Pho at opening' }))).toBe('temple');
    expect(fallbackArtKey(makeItem({ title: 'Chatuchak Weekend Market' }))).toBe('market');
    expect(fallbackArtKey(makeItem({ title: 'Kuang Si Waterfall swim' }))).toBe('waterfall');
    expect(fallbackArtKey(makeItem({ title: 'Beach afternoon on the island' }))).toBe('beach');
    expect(fallbackArtKey(makeItem({ title: 'Mountain hike to the peak' }))).toBe('mountain');
    expect(fallbackArtKey(makeItem({ title: 'Cooking class and food tour' }))).toBe('food');
  });

  it('picks circus and massage, the two categories the spec examples name', () => {
    expect(fallbackArtKey(makeItem({ title: 'Phare, the Cambodian Circus' }))).toBe('circus');
    expect(fallbackArtKey(makeItem({ title: 'Massage and spa afternoon' }))).toBe('massage');
    // The new categories sit behind the existing ones: a title that
    // already matched keeps its category.
    expect(fallbackArtKey(makeItem({ title: 'Sunrise circus performance' }))).toBe('sunrise');
    expect(fallbackArtKey(makeItem({ title: 'Mountain spa hike' }))).toBe('mountain');
  });

  it('is case insensitive and ignores punctuation', () => {
    expect(fallbackArtKey(makeItem({ title: 'SUNRISE, finally!' }))).toBe('sunrise');
  });

  it('falls back to generic for an unknown title', () => {
    expect(fallbackArtKey(makeItem({ title: 'Quarterly planning review' }))).toBe('generic');
    expect(fallbackArtKey(makeItem({ title: '' }))).toBe('generic');
  });

  it('does not match on substrings of longer words', () => {
    expect(fallbackArtKey(makeItem({ title: 'Watercolor workshop' }))).toBe('generic');
    expect(fallbackArtKey(makeItem({ title: 'Trainspotting the movie' }))).toBe('generic');
  });

  it('matches an accented word that is the title only food signal', () => {
    // "Café" classifies as a restaurant through the Unicode aware
    // titleHas; the art pick must agree instead of falling through
    // to generic the way the old ASCII only token split did.
    expect(fallbackArtKey(makeItem({ title: 'Café' }))).toBe('food');
    expect(fallbackArtKey(makeItem({ title: 'Café Nero' }))).toBe('food');
    // The boundary rule still holds: 'cafe' inside a longer word
    // is not a match.
    expect(fallbackArtKey(makeItem({ title: 'Cafeteria' }))).toBe('generic');
  });
});

describe('costLabel', () => {
  it('renders exactly two decimals, keeping a trailing zero', () => {
    expect(costLabel(makeItem({ costAmount: 10.1, costCurrency: 'eur' }))).toBe('10.10 EUR');
    expect(costLabel(makeItem({ costAmount: 25, costCurrency: 'USD' }))).toBe('25.00 USD');
    expect(costLabel(makeItem({ costAmount: 58.5 }))).toBe('58.50');
  });

  it('is null without a finite cost', () => {
    expect(costLabel(makeItem({}))).toBeNull();
    expect(costLabel(makeItem({ costAmount: Number.NaN }))).toBeNull();
  });
});

describe('urlInText balanced parentheses', () => {
  it('extracts a join URL with balanced parentheses whole', () => {
    expect(
      urlInText('Join: https://example.test/room/team(alpha)'),
    ).toBe('https://example.test/room/team(alpha)');
  });

  it('extracts a join URL with nested balanced parentheses', () => {
    expect(
      urlInText('Join: https://example.test/wiki/Foo_(bar_(baz))'),
    ).toBe('https://example.test/wiki/Foo_(bar_(baz))');
  });

  it('strips an unmatched trailing paren that is surrounding prose', () => {
    // The ) here belongs to the prose parenthetical, not the URL
    expect(
      urlInText('Join: (https://example.test/page)'),
    ).toBe('https://example.test/page');
  });

  it('strips trailing sentence punctuation after balanced parens', () => {
    expect(
      urlInText('Join: https://example.test/room/team(alpha).'),
    ).toBe('https://example.test/room/team(alpha)');
  });

  it('still returns null when no join label is present', () => {
    expect(urlInText('See https://example.test/room/team(alpha) for info')).toBeNull();
  });
});

describe('linkifySegments balanced parentheses', () => {
  it('keeps balanced parentheses inside a URL', () => {
    expect(
      linkifySegments('Join: https://example.test/room/team(alpha) now'),
    ).toEqual([
      { kind: 'text', text: 'Join: ' },
      { kind: 'link', url: 'https://example.test/room/team(alpha)' },
      { kind: 'text', text: ' now' },
    ]);
  });

  it('strips only unmatched trailing closers', () => {
    expect(
      linkifySegments('(see https://example.test/page)'),
    ).toEqual([
      { kind: 'text', text: '(see ' },
      { kind: 'link', url: 'https://example.test/page' },
      { kind: 'text', text: ')' },
    ]);
  });

  it('keeps balanced brackets inside a URL', () => {
    expect(
      linkifySegments('API: https://example.test/api?q=[test] done'),
    ).toEqual([
      { kind: 'text', text: 'API: ' },
      { kind: 'link', url: 'https://example.test/api?q=[test]' },
      { kind: 'text', text: ' done' },
    ]);
  });
});
