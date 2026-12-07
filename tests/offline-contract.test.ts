import { describe, expect, it } from 'vitest';
import {
  buildOfflineContract,
  OFFLINE_READY_LINE,
  type OfflineBundleLike,
} from '../src/core/offline-contract';
import { phrasesForPlace } from '../src/data/phrases';
import { contentForPlace } from '../src/data/essentials-content';
import type { BookingDetails, Check, Day, Item, Trip } from '../src/core/types';

// Offline readiness contract (core/offline-contract.ts). All data
// fictional. The honesty rule under test: a ticket is on device only
// when the bundle manifest verified its vault blob; a merely
// referenced ticket goes to needs a connection, by the manifest's
// own name for the miss.

const trip: Trip = {
  id: 'trip_1',
  title: 'Sample Portugal trip',
  startDate: '2027-03-12',
  endDate: '2027-03-14',
  destinations: ['Lisbon', 'Porto'],
  createdBy: 'traveler',
  createdAtISO: '2027-03-01T00:00:00Z',
};

const days: Day[] = [
  { id: 'day_1', tripId: 'trip_1', date: '2027-03-12', title: 'Lisbon', note: '' },
  { id: 'day_2', tripId: 'trip_1', date: '2027-03-13', title: 'Porto', note: '' },
  { id: 'day_3', tripId: 'trip_1', date: '2027-03-14', title: 'Porto', note: '' },
];

const NOW = '2027-03-12T20:00:00Z';

function booking(over: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...over };
}

function item(o: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_2',
    kind: 'anchor',
    title: o.id,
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
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'traveler',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...o,
  };
}

function bundle(o: Partial<OfflineBundleLike> = {}): OfflineBundleLike {
  const missing = o.missing ?? [];
  return {
    dayId: 'day_2',
    tripId: 'trip_1',
    date: '2027-03-13',
    ticketsSaved: 0,
    ticketsTotal: 0,
    photosSaved: 0,
    photosTotal: 0,
    missing,
    // The real bundle sets complete from its own verification
    // (missing.length === 0); mirror that unless a test overrides it.
    complete: missing.length === 0,
    ...o,
  };
}

const stayItem = item({
  id: 'stay_1',
  dayId: 'day_1',
  kind: 'booking',
  title: 'Casa Exemplo Suites',
  startMin: 1200,
  booking: booking({
    subtype: 'hotel',
    address: 'Rua das Flores 12, Lisbon',
    checkInDate: '2027-03-12',
    checkOutDate: '2027-03-14',
    nights: 2,
  }),
});

const flight = item({
  id: 'item_flight',
  dayId: 'day_2',
  kind: 'booking',
  title: 'Flight to Porto',
  startMin: 540,
  booking: booking({ subtype: 'flight', provider: 'Sample Air', reference: 'FAKE1' }),
});
const train = item({
  id: 'item_train',
  dayId: 'day_2',
  kind: 'booking',
  title: 'Train to Coimbra',
  startMin: 700,
  booking: booking({ subtype: 'transport', provider: 'Sample Rail', reference: 'FAKE2' }),
});

function build(o: Partial<Parameters<typeof buildOfflineContract>[0]> = {}) {
  return buildOfflineContract({
    trip,
    days,
    items: [stayItem, flight, train],
    bundle: bundle({ ticketsSaved: 2, ticketsTotal: 2 }),
    // The default is a place with no bundled pack, so the not bundled
    // line is what most tests see; the real resolution paths (a place
    // with a pack, a place without) are exercised in the phrases
    // describe below.
    phrasePack: null,
    emergency: (() => {
      const c = contentForPlace('Lisbon');
      return c ? { country: c.country, numbers: c.emergency } : null;
    })(),
    now: NOW,
    currentDayId: 'day_1',
    ...o,
  });
}

describe('buildOfflineContract: on device, verified only', () => {
  it('lists stay, first booking, verified tickets, phrases and emergency numbers on device', () => {
    const c = build();
    expect(c.tomorrowDate).toBe('2027-03-13');
    expect(c.tonightStay).toEqual({ name: 'Casa Exemplo Suites', address: 'Rua das Flores 12, Lisbon' });
    expect(c.tomorrowFirstBooking).toEqual({ id: 'item_flight', title: 'Flight to Porto', timeLabel: '9:00 AM' });
    expect(c.onDevice).toContain("Tonight's stay: Casa Exemplo Suites");
    expect(c.onDevice).toContain("Tonight's stay address: Rua das Flores 12, Lisbon");
    expect(c.onDevice).toContain("Tomorrow's first booking: Flight to Porto at 9:00 AM");
    expect(c.onDevice).toContain('Ticket saved offline: Flight to Porto');
    expect(c.onDevice).toContain('Ticket saved offline: Train to Coimbra');
    expect(c.onDevice.some((l) => l.startsWith('Phrase pack on device'))).toBe(false);
    expect(c.needsConnection).toContain(
      'Phrase pack for tomorrow: not bundled, needs a connection for translation',
    );
    // A real bundled pack (Thailand, via Bangkok) counts its phrases.
    const thai = build({ phrasePack: phrasesForPlace('Bangkok') });
    expect(thai.onDevice.some((l) => l.startsWith('Phrase pack on device: Thai for Thailand ('))).toBe(true);
    expect(c.onDevice.some((l) => l.includes('Emergency number on device: Portugal'))).toBe(true);
    expect(c.readyOffline).toBe(true);
    expect(c.confirmationLine).toBe(OFFLINE_READY_LINE);
    expect(c.confirmationLine).toBe('Tomorrow is ready offline');
    expect(c.missingNames).toEqual([]);
  });

  it('a ticket the manifest names as missing is needs a connection, never on device', () => {
    const c = build({
      bundle: bundle({
        ticketsSaved: 1,
        ticketsTotal: 2,
        missing: [{ kind: 'ticket', refId: 'item_train', label: 'Train to Coimbra' }],
      }),
    });
    expect(c.onDevice).toContain('Ticket saved offline: Flight to Porto');
    expect(c.onDevice).not.toContain('Ticket saved offline: Train to Coimbra');
    expect(c.needsConnection).toContain('Ticket not saved offline: Train to Coimbra');
    expect(c.missingNames).toEqual(['Train to Coimbra']);
    expect(c.readyOffline).toBe(false);
    expect(c.confirmationLine).toBe('Tomorrow is not ready offline: not saved: Train to Coimbra');
  });

  it('with no bundle, no ticket is claimed on device and every ticket is unchecked', () => {
    const c = build({ bundle: null });
    expect(c.onDevice.some((l) => l.startsWith('Ticket saved offline'))).toBe(false);
    expect(c.needsConnection).toContain('Ticket not checked for offline storage: Flight to Porto');
    expect(c.needsConnection).toContain('Ticket not checked for offline storage: Train to Coimbra');
    expect(c.readyOffline).toBe(false);
    expect(c.confirmationLine).toBe('Tomorrow has not been checked for offline storage yet.');
    // The booking details themselves are local data and still listed.
    expect(c.onDevice).toContain("Tomorrow's first booking: Flight to Porto at 9:00 AM");
  });

  it('a bundle prepared for another day is ignored, never attributed to tomorrow', () => {
    const c = build({
      bundle: bundle({ dayId: 'day_3', ticketsSaved: 2, ticketsTotal: 2 }),
    });
    expect(c.readyOffline).toBe(false);
    expect(c.onDevice.some((l) => l.startsWith('Ticket saved offline'))).toBe(false);
    expect(c.needsConnection).toContain('Ticket not checked for offline storage: Flight to Porto');
  });

  it('a photo miss is named as a photo, and verified photos count generically', () => {
    const c = build({
      bundle: bundle({
        ticketsSaved: 2,
        ticketsTotal: 2,
        photosSaved: 1,
        photosTotal: 2,
        missing: [{ kind: 'photo', refId: 'photo_2', label: 'harbor.jpg' }],
      }),
    });
    expect(c.onDevice).toContain('1 photo saved offline (verified)');
    expect(c.needsConnection).toContain('Photo not saved offline: harbor.jpg');
    expect(c.readyOffline).toBe(false);
  });
});

describe('buildOfflineContract: phrases, emergency, and standing needs', () => {
  it('no phrase pack and no emergency content puts both under needs a connection', () => {
    const c = build({ phrasePack: null, emergency: null });
    expect(c.onDevice.some((l) => l.startsWith('Phrase pack on device'))).toBe(false);
    expect(c.onDevice.some((l) => l.startsWith('Emergency number on device'))).toBe(false);
    expect(c.needsConnection).toContain(
      'Phrase pack for tomorrow: not bundled, needs a connection for translation',
    );
    expect(c.needsConnection).toContain(
      "Emergency numbers for tomorrow's country: needs a connection to look up",
    );
  });

  it('always lists the by nature online services under needs a connection, never on device', () => {
    const c = build();
    for (const line of [
      'Live flight and transport status: needs a connection',
      'Maps, directions and travel times: needs a connection',
      'Weather forecast updates: needs a connection',
    ]) {
      expect(c.needsConnection).toContain(line);
      expect(c.onDevice).not.toContain(line);
    }
  });

  it('never lists a buddy phone line', () => {
    const c = build();
    expect(JSON.stringify(c).toLowerCase()).not.toContain('buddy');
  });

  it('lists an open check due tomorrow on device, and excludes done and other days', () => {
    const checks: Check[] = [
      {
        id: 'c1', tripId: 'trip_1', dayId: null, itemId: null,
        title: 'Book the sample museum entry', deadline: '2027-03-13', done: false,
        createdBy: 'traveler', createdAtISO: '2027-03-01T00:00:00Z',
      },
      {
        id: 'c2', tripId: 'trip_1', dayId: null, itemId: null,
        title: 'Done check', deadline: '2027-03-13', done: true,
        createdBy: 'traveler', createdAtISO: '2027-03-01T00:00:00Z',
      },
    ];
    const c = build({ checks });
    expect(c.onDevice).toContain('Check due tomorrow: Book the sample museum entry');
    expect(c.onDevice.some((l) => l.includes('Done check'))).toBe(false);
  });

  it('explicit tonight stay and first booking win over derivation', () => {
    const c = build({
      tonightStay: { name: 'Explicit Stay', address: null },
      tomorrowFirstBooking: { id: 'x', title: 'Explicit ferry', startMin: null },
    });
    expect(c.onDevice).toContain("Tonight's stay: Explicit Stay");
    expect(c.onDevice).toContain("Tomorrow's first booking: Explicit ferry");
    expect(c.onDevice.some((l) => l.includes('stay address'))).toBe(false);
  });
});

describe('buildOfflineContract: the bundle must verify before anything is claimed', () => {
  it('a hand built bundle with complete false and nothing saved claims no ticket and is not ready', () => {
    // The cross review probe: {ticketsSaved: 0, ticketsTotal: 0,
    // missing: [], complete: false} used to yield "Tomorrow is ready
    // offline" with both tickets claimed saved.
    const c = build({
      bundle: bundle({ ticketsSaved: 0, ticketsTotal: 0, missing: [], complete: false }),
    });
    expect(c.readyOffline).toBe(false);
    expect(c.confirmationLine).not.toBe(OFFLINE_READY_LINE);
    expect(c.confirmationLine).toBe('Tomorrow has not been checked for offline storage yet.');
    expect(c.onDevice.some((l) => l.startsWith('Ticket saved offline'))).toBe(false);
    expect(c.needsConnection).toContain('Ticket not checked for offline storage: Flight to Porto');
    expect(c.needsConnection).toContain('Ticket not checked for offline storage: Train to Coimbra');
  });

  it('complete true with counts that do not cover tomorrow is not ready, and only the verified count is named', () => {
    const c = build({
      bundle: bundle({ ticketsSaved: 1, ticketsTotal: 1, missing: [], complete: true }),
    });
    expect(c.readyOffline).toBe(false);
    expect(c.confirmationLine).not.toBe(OFFLINE_READY_LINE);
    expect(c.onDevice).toContain('Ticket saved offline: Flight to Porto');
    expect(c.onDevice).not.toContain('Ticket saved offline: Train to Coimbra');
    expect(c.needsConnection).toContain('Ticket not checked for offline storage: Train to Coimbra');
  });

  it('the verified saved id lists govern over the counts when the manifest exposes them', () => {
    const c = build({
      bundle: bundle({
        ticketsSaved: 2,
        ticketsTotal: 2,
        photosSaved: 3,
        photosTotal: 3,
        savedTicketDocumentIds: ['doc_flight'],
        savedPhotoDocumentIds: ['photo_a'],
        missing: [],
        complete: true,
      }),
    });
    expect(c.onDevice).toContain('Ticket saved offline: Flight to Porto');
    expect(c.onDevice).not.toContain('Ticket saved offline: Train to Coimbra');
    expect(c.onDevice).toContain('1 photo saved offline (verified)');
    expect(c.onDevice).not.toContain('3 photos saved offline (verified)');
    expect(c.readyOffline).toBe(false);
  });

  it('a title collision under claims: when one of two same titled bookings is missing, neither is named saved', () => {
    const twin = item({
      id: 'item_train_twin',
      dayId: 'day_2',
      kind: 'booking',
      title: 'Train to Coimbra',
      startMin: 800,
      booking: booking({ subtype: 'transport', provider: 'Sample Rail', reference: 'FAKE3' }),
    });
    const c = build({
      items: [stayItem, flight, train, twin],
      bundle: bundle({
        ticketsSaved: 2,
        ticketsTotal: 3,
        missing: [{ kind: 'ticket', refId: 'item_train', label: 'Train to Coimbra' }],
      }),
    });
    expect(c.onDevice).toContain('Ticket saved offline: Flight to Porto');
    expect(c.onDevice).not.toContain('Ticket saved offline: Train to Coimbra');
    expect(c.needsConnection).toContain('Ticket not saved offline: Train to Coimbra');
    expect(c.readyOffline).toBe(false);
  });
});

describe('buildOfflineContract: a bundle must prove it belongs to this trip and tomorrow', () => {
  it('a bundle with no dayId is treated as no bundle', () => {
    const c = build({ bundle: bundle({ dayId: undefined, ticketsSaved: 2, ticketsTotal: 2 }) });
    expect(c.readyOffline).toBe(false);
    expect(c.confirmationLine).toBe('Tomorrow has not been checked for offline storage yet.');
    expect(c.onDevice.some((l) => l.startsWith('Ticket saved offline'))).toBe(false);
    expect(c.needsConnection).toContain('Ticket not checked for offline storage: Flight to Porto');
  });

  it('a bundle with no tripId is treated as no bundle', () => {
    const c = build({ bundle: bundle({ tripId: undefined, ticketsSaved: 2, ticketsTotal: 2 }) });
    expect(c.readyOffline).toBe(false);
    expect(c.confirmationLine).toBe('Tomorrow has not been checked for offline storage yet.');
    expect(c.onDevice.some((l) => l.startsWith('Ticket saved offline'))).toBe(false);
    expect(c.needsConnection).toContain('Ticket not checked for offline storage: Train to Coimbra');
  });

  it('a bundle for another trip is treated as no bundle', () => {
    const c = build({ bundle: bundle({ tripId: 'trip_other', ticketsSaved: 2, ticketsTotal: 2 }) });
    expect(c.readyOffline).toBe(false);
    expect(c.onDevice.some((l) => l.startsWith('Ticket saved offline'))).toBe(false);
    expect(c.needsConnection).toContain('Ticket not checked for offline storage: Flight to Porto');
  });

  it('a bundle whose date is not tomorrow is treated as no bundle', () => {
    const c = build({ bundle: bundle({ date: '2027-03-12', ticketsSaved: 2, ticketsTotal: 2 }) });
    expect(c.readyOffline).toBe(false);
    expect(c.confirmationLine).toBe('Tomorrow has not been checked for offline storage yet.');
    expect(c.onDevice.some((l) => l.startsWith('Ticket saved offline'))).toBe(false);
    expect(c.needsConnection).toContain('Ticket not checked for offline storage: Flight to Porto');
  });
});

describe('buildOfflineContract: phrase packs resolve through phrasesForPlace', () => {
  it('Lisbon and Porto resolve to the Portugal pack, so tomorrow there has the pack on device', () => {
    expect(phrasesForPlace('Lisbon')?.country).toBe('Portugal');
    expect(phrasesForPlace('Porto')?.country).toBe('Portugal');
    const withPack = build({ phrasePack: phrasesForPlace('Lisbon') });
    expect(withPack.onDevice.some((l) => l.startsWith('Phrase pack on device'))).toBe(true);
  });

  it('a place with no bundled pack gets the not bundled line', () => {
    expect(phrasesForPlace('Stockholm')).toBeNull();
    const c = build({ phrasePack: phrasesForPlace('Stockholm') });
    expect(c.onDevice.some((l) => l.startsWith('Phrase pack on device'))).toBe(false);
    expect(c.needsConnection).toContain(
      'Phrase pack for tomorrow: not bundled, needs a connection for translation',
    );
  });

  it('a Rio de Janeiro tomorrow yields the bundled Portuguese pack for Brazil on device', () => {
    const pack = phrasesForPlace('Rio de Janeiro');
    expect(pack?.country).toBe('Brazil');
    expect(pack?.language).toBe('Portuguese');
    const rioTrip: Trip = { ...trip, id: 'trip_rio', title: 'Sample Brazil trip' };
    const rioDays: Day[] = [
      { id: 'rio_1', tripId: 'trip_rio', date: '2027-04-10', title: 'Rio de Janeiro', note: '' },
      { id: 'rio_2', tripId: 'trip_rio', date: '2027-04-11', title: 'Rio de Janeiro', note: '' },
    ];
    const c = buildOfflineContract({
      trip: rioTrip,
      days: rioDays,
      items: [],
      bundle: null,
      phrasePack: phrasesForPlace('Rio de Janeiro'),
      emergency: null,
      now: '2027-04-10T20:00:00Z',
      currentDayId: 'rio_1',
    });
    expect(
      c.onDevice.some((l) => l.startsWith('Phrase pack on device: Portuguese for Brazil (')),
    ).toBe(true);
    expect(c.needsConnection).not.toContain(
      'Phrase pack for tomorrow: not bundled, needs a connection for translation',
    );
  });
});

describe('buildOfflineContract: last day', () => {
  it('reports the trip ends and claims no tomorrow readiness', () => {
    const c = build({ currentDayId: 'day_3', now: '2027-03-14T20:00:00Z' });
    expect(c.tripEnds).toBe(true);
    expect(c.tomorrowDayId).toBeNull();
    expect(c.readyOffline).toBe(false);
    expect(c.confirmationLine).toBe('This is the last day of the trip.');
    expect(c.needsConnection).toEqual([]);
  });
});

describe('buildOfflineContract: gapped trip days', () => {
  // Stored days July 1, July 3, July 5: the calendar day after
  // July 1 is July 2, which has no stored day. The contract must
  // not prepare July 3's tickets under tomorrow's name.
  const gapDays: Day[] = [
    { id: 'gap_1', tripId: 'trip_1', date: '2027-07-01', title: 'First', note: '' },
    { id: 'gap_3', tripId: 'trip_1', date: '2027-07-03', title: 'Third', note: '' },
    { id: 'gap_5', tripId: 'trip_1', date: '2027-07-05', title: 'Fifth', note: '' },
  ];

  it('covers no false tomorrow when the next stored day is two calendar days out', () => {
    const c = buildOfflineContract({
      trip,
      days: gapDays,
      items: [],
      bundle: null,
      now: '2027-07-01T20:00:00',
      currentDayId: 'gap_1',
    });
    expect(c.todayDayId).toBe('gap_1');
    expect(c.tomorrowDayId).toBeNull();
    expect(c.tomorrowDate).toBeNull();
    expect(c.tripEnds).toBe(true);
    expect(c.onDevice.some((l) => l.startsWith("Tomorrow's plan"))).toBe(false);
    expect(c.confirmationLine).toBe('This is the last day of the trip.');
  });

  it('finds the stored day that is exactly the next calendar day', () => {
    const c = buildOfflineContract({
      trip,
      days: gapDays,
      items: [],
      bundle: null,
      now: '2027-07-02T20:00:00',
      currentDayId: null,
    });
    // Today (July 2) has no stored day; tomorrow is July 3, which does.
    expect(c.todayDayId).toBeNull();
    expect(c.tomorrowDayId).toBe('gap_3');
    expect(c.tomorrowDate).toBe('2027-07-03');
    expect(c.tripEnds).toBe(false);
  });
});
