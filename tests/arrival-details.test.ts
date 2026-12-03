import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import {
  extractArrivalDetails,
  parseTier1,
  type ParsedFlight,
  type ParsedStay,
} from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore, SqliteStore } from '../src/services/store';
import { sanitizeTripForShare } from '../src/core/share';
import {
  buildFamilyEdition,
  buildInfographicEdition,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  buildShareItinerary,
  sharePresetSelection,
  type BuddyEditionsInput,
  type EditionsInput,
} from '../src/core/editions';
import { EXPANSION_STRINGS, mount } from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { Day, Item, Trip } from '../src/core/types';

// Arrival details (round 2 item 10c): the last 200 metres. Tier 1
// reads them only from labeled segments of the confirmation, scoped
// to the booking's own section of a combined paste; apply stores
// them on BookingDetails.arrival; both stores round trip them; the
// expansion shows them in their own block labeled as from the
// confirmation; and no share or edition payload ever carries them.
// Every fixture below is fictional: invented properties, carriers,
// and references.

const S = EXPANSION_STRINGS;

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

const STAY_TEXT = [
  'Lantern Court Hostel',
  'Check-in: Fri, Mar 12, 2027',
  'Check-out: Sun, Mar 14, 2027',
  '2 nights',
  'Dorm Bed, Mixed',
  'Address: 14 Lantern Alley, Old Town',
  'Entrance: Side gate on Lantern Alley, blue door',
  'Reception: Ground floor desk beside the courtyard',
  'Check-in: 3:00 PM - 11:00 PM',
  'Late arrival: Ring the courtyard bell after 11 PM and the night host will open the gate',
].join('\n');

const FLIGHT_TEXT = [
  'ZZ Airways booking confirmation',
  'Booking reference: TESTF9',
  'Passenger: Alex Rivera',
  'ZZ200 Porto (OPO) to Lisbon (LIS)',
  'Sat, May 15, 2027 8:00 AM - 9:40 AM, Terminal 1',
  'Meeting point: ZZ Airways transfer desk, arrivals hall B',
].join('\n');

// ---------------------------------------------------------------------------
// Tier 1 extraction: labeled segments only, disagreement is a miss.
// ---------------------------------------------------------------------------

describe('arrival details extraction', () => {
  it('reads every labeled field from a stay confirmation', () => {
    const found = stays(STAY_TEXT);
    expect(found).toHaveLength(1);
    expect(found[0].arrival).toEqual({
      entrance: 'Side gate on Lantern Alley, blue door',
      reception: 'Ground floor desk beside the courtyard',
      checkInWindow: '3:00 PM - 11:00 PM',
      lateArrival:
        'Ring the courtyard bell after 11 PM and the night host will open the gate',
    });
  });

  it('reads the value on the next line under a bare label', () => {
    const details = extractArrivalDetails(
      ['Entrance:', 'Side gate on Lantern Alley, blue door'].join('\n'),
    );
    expect(details).toEqual({ entrance: 'Side gate on Lantern Alley, blue door' });
  });

  it('reads a meeting point for a flight, on the first segment only', () => {
    const found = flights(FLIGHT_TEXT);
    expect(found).toHaveLength(1);
    expect(found[0].arrival).toEqual({
      meetingPoint: 'ZZ Airways transfer desk, arrivals hall B',
    });
  });

  it('scopes each booking to its own section of a combined paste', () => {
    const combined = [FLIGHT_TEXT, STAY_TEXT].join('\n');
    const foundFlights = flights(combined);
    const foundStays = stays(combined);
    expect(foundFlights).toHaveLength(1);
    expect(foundStays).toHaveLength(1);
    // The stay's entrance never lands on the flight, and the
    // flight's meeting point never lands on the stay.
    expect(foundFlights[0].arrival).toEqual({
      meetingPoint: 'ZZ Airways transfer desk, arrivals hall B',
    });
    expect(foundStays[0].arrival?.entrance).toBe('Side gate on Lantern Alley, blue door');
    expect(foundStays[0].arrival?.meetingPoint).toBeUndefined();
  });

  it('reads nothing from unlabeled prose about doors and desks', () => {
    const text = [
      'Lantern Court Hostel',
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'The entrance is through the garden and the reception staff are friendly.',
      'If you arrive late the garden gate may be locked.',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].arrival).toBeUndefined();
  });

  it('drops a field whose labeled lines disagree', () => {
    const details = extractArrivalDetails(
      ['Entrance: Side gate on Lantern Alley', 'Entrance: Front door on Harbor Road'].join('\n'),
    );
    expect(details).toBeUndefined();
  });

  it('never reads a check in date line or a closes line as a window', () => {
    const text = [
      'Lantern Court Hostel',
      'Check-in: Fri, Mar 12, 2027',
      'Check-out: Sun, Mar 14, 2027',
      '2 nights',
      'Check-in closes: 11:00 PM',
    ].join('\n');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].arrival?.checkInWindow).toBeUndefined();
    // The closes line is a cutoff, as before, not a window.
    expect(found[0].cutoffs).toEqual([{ label: 'Check-in closes', atISO: '2027-03-12T23:00:00' }]);
  });

  it('never reads a check in by cutoff as a window', () => {
    const details = extractArrivalDetails('Check-in by 10:00 PM');
    expect(details?.checkInWindow).toBeUndefined();
  });

  // Cross review finding 1: the bare label fallback took the next
  // non empty line unconditionally, so a labeled line was read as
  // the previous label's value, verbatim.
  it('never reads a labeled line as the value under a bare label', () => {
    const details = extractArrivalDetails(
      ['Entrance:', 'Reception: Ground floor desk'].join('\n'),
    );
    expect(details?.entrance).toBeUndefined();
    expect(details?.reception).toBe('Ground floor desk');
  });

  it('never presents the postal address as the entrance under a bare label', () => {
    const details = extractArrivalDetails(
      ['Entrance:', 'Address: 14 Lantern Alley, Old Town'].join('\n'),
    );
    expect(details?.entrance).toBeUndefined();
  });

  it('never reads a check in or check out line as the value under a bare label', () => {
    const checkIn = extractArrivalDetails(
      ['Entrance:', 'Check-in: Fri, Mar 12, 2027'].join('\n'),
    );
    expect(checkIn?.entrance).toBeUndefined();
    const checkOut = extractArrivalDetails(
      ['Reception:', 'Check-out: Sun, Mar 14, 2027'].join('\n'),
    );
    expect(checkOut?.reception).toBeUndefined();
  });

  it('never reads a labeled line as the value under a bare check in label', () => {
    const details = extractArrivalDetails(
      ['Check-in window:', 'Late arrival: Ring the courtyard bell'].join('\n'),
    );
    expect(details?.checkInWindow).toBeUndefined();
    expect(details?.lateArrival).toBe('Ring the courtyard bell');
  });

  // Cross review finding 2: cutoff spellings beyond "closes" and
  // "by" were read as windows, cutoff word inside the value.
  it('never reads a check in deadline as a window', () => {
    const details = extractArrivalDetails('Check-in deadline: 11:00 PM');
    expect(details?.checkInWindow).toBeUndefined();
  });

  it('never reads a check in closure as a window', () => {
    const details = extractArrivalDetails('Check-in closure: 11:00 PM');
    expect(details?.checkInWindow).toBeUndefined();
  });

  it('never reads a range carrying a cutoff word as a window', () => {
    const details = extractArrivalDetails('Check-in: 3:00 PM - 11:00 PM latest');
    expect(details?.checkInWindow).toBeUndefined();
  });

  // Cross review finding 4: a window must be an actual time range
  // as written; a single time or prose around the range is a miss
  // or is cleaned, never restated as a window.
  it('never reads a single check in time as a window', () => {
    const details = extractArrivalDetails('Check-in: 3:00 PM');
    expect(details?.checkInWindow).toBeUndefined();
  });

  it('cleans leading label prose off a stated window range', () => {
    const details = extractArrivalDetails('Check-in is from 3:00 PM to 11:00 PM');
    expect(details?.checkInWindow).toBe('3:00 PM to 11:00 PM');
  });

  it('reads a window stated with a to separator', () => {
    const details = extractArrivalDetails('Check-in time: 3:00 PM to 11:00 PM');
    expect(details?.checkInWindow).toBe('3:00 PM to 11:00 PM');
  });

  it('reads a window stated with an en dash separator', () => {
    const details = extractArrivalDetails('Check-in: 3:00 PM – 11:00 PM');
    expect(details?.checkInWindow).toBe('3:00 PM – 11:00 PM');
  });

  it('leaves buildingName traveler entry only, even when a name line is printed', () => {
    const details = extractArrivalDetails(
      ['Building name: Casa Azul', 'Local name: Casa Azul'].join('\n'),
    );
    expect(details?.buildingName).toBeUndefined();
  });

  it('sets nothing when a confirmation states no arrival details', () => {
    const found = stays(
      [
        'Harbor Lights Hotel',
        'Check-in: Fri, Mar 12, 2027',
        'Check-out: Sun, Mar 14, 2027',
        '2 nights',
        'Double Room, Sea View',
      ].join('\n'),
    );
    expect(found).toHaveLength(1);
    expect(found[0].arrival).toBeUndefined();
    expect(flights(FLIGHT_TEXT.replace('Meeting point: ZZ Airways transfer desk, arrivals hall B', ''))[0].arrival).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Apply and store round trips.
// ---------------------------------------------------------------------------

const TRIP: Trip = {
  id: 'trip_arrival',
  title: 'Fictional arrival trip',
  startDate: '2027-03-12',
  endDate: '2027-03-14',
  destinations: [],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

async function newRepo(): Promise<Repo> {
  const store = new MemoryStore();
  await store.init();
  return new Repo(store);
}

describe('arrival details apply and stores', () => {
  it('stores the extracted details on the booking at apply', async () => {
    const repo = await newRepo();
    const result = await applyParsedBookings(repo, TRIP, parseTier1(STAY_TEXT).bookings, 'tester');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].booking?.arrival).toEqual({
      entrance: 'Side gate on Lantern Alley, blue door',
      reception: 'Ground floor desk beside the courtyard',
      checkInWindow: '3:00 PM - 11:00 PM',
      lateArrival:
        'Ring the courtyard bell after 11 PM and the night host will open the gate',
    });
  });

  it('round trips through both stores, traveler entered fields included', async () => {
    const repo = await newRepo();
    const result = await applyParsedBookings(repo, TRIP, parseTier1(STAY_TEXT).bookings, 'tester');
    // buildingName stands in for a traveler entered field: apply
    // never sets it, the traveler adds it by hand, and it must round
    // trip like every other arrival field.
    const item: Item = {
      ...result.items[0],
      booking: {
        ...result.items[0].booking!,
        arrival: { ...result.items[0].booking!.arrival, buildingName: 'Casa Azul (blue house)' },
      },
    };

    const expectedArrival = item.booking?.arrival;
    expect(expectedArrival).toBeDefined();

    const memory = new MemoryStore();
    await memory.init();
    await memory.put('items', item);
    expect((await memory.get<Item>('items', item.id))?.booking?.arrival).toEqual(expectedArrival);

    const sqlite = new SqliteStore({
      persist: false,
      locateWasm: (file: string) => join(process.cwd(), 'node_modules', 'sql.js', 'dist', file),
    });
    await sqlite.init();
    await sqlite.put('items', item);
    expect((await sqlite.get<Item>('items', item.id))?.booking?.arrival).toEqual(expectedArrival);
  });
});

// ---------------------------------------------------------------------------
// Expansion display: their own block, labeled as from the confirmation.
// ---------------------------------------------------------------------------

function installDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: TRIP.id,
    dayId: 'day_1',
    kind: 'booking',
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
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function arrivalBlock(container: FakeElement): FakeElement | undefined {
  return findAll(container, 'div').find((d) => d.className === 'expansion__arrival');
}

function ownArrivalBlock(container: FakeElement): FakeElement | undefined {
  return findAll(container, 'div').find((d) => d.className === 'expansion__arrival-own');
}

describe('arrival details expansion', () => {
  it('shows a stay arrival block labeled as from the confirmation, apart from the notes', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Lantern Court Hostel',
      notes: 'My own note: bring a padlock.',
      booking: {
        subtype: 'hotel',
        provider: 'Hostelworld',
        reference: 'HL-123',
        address: '14 Lantern Alley, Old Town',
        cutoffs: [],
        checkInDate: '2027-03-12',
        checkOutDate: '2027-03-14',
        nights: 2,
        arrival: {
          entrance: 'Side gate on Lantern Alley, blue door',
          buildingName: 'Casa Azul (blue house)',
          reception: 'Ground floor desk beside the courtyard',
          checkInWindow: '3:00 PM - 11:00 PM',
          lateArrival: 'Ring the courtyard bell after 11 PM',
        },
      },
    });
    mount(container as unknown as HTMLElement, { item });
    const block = arrivalBlock(container);
    expect(block).toBeDefined();
    const text = block!.textContent;
    expect(text).toContain(S.arrivalDetails);
    expect(text).toContain(S.fromConfirmation);
    expect(text).toContain(S.entrance);
    expect(text).toContain('Side gate on Lantern Alley, blue door');
    expect(text).toContain(S.reception);
    expect(text).toContain(S.checkInWindow);
    expect(text).toContain('3:00 PM - 11:00 PM');
    expect(text).toContain(S.lateArrival);
    // Cross review finding 3: buildingName is traveler entry only,
    // so it must not sit under the from the confirmation claim. It
    // renders in its own block, labeled as added by the traveler.
    expect(text).not.toContain(S.buildingName);
    expect(text).not.toContain('Casa Azul (blue house)');
    const own = ownArrivalBlock(container);
    expect(own).toBeDefined();
    const ownText = own!.textContent;
    expect(ownText).toContain(S.addedByYou);
    expect(ownText).not.toContain(S.fromConfirmation);
    expect(ownText).toContain(S.buildingName);
    expect(ownText).toContain('Casa Azul (blue house)');
    // The traveler's own note renders as the Notes row, never
    // inside the confirmation block.
    expect(text).not.toContain('bring a padlock');
    expect(container.textContent).toContain('bring a padlock');
  });

  it('makes no confirmation claim when only traveler entered details exist', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Lantern Court Hostel',
      booking: {
        subtype: 'hotel',
        provider: 'Hostelworld',
        reference: 'HL-123',
        address: '14 Lantern Alley, Old Town',
        cutoffs: [],
        checkInDate: '2027-03-12',
        checkOutDate: '2027-03-14',
        nights: 2,
        arrival: { buildingName: 'Casa Azul (blue house)' },
      },
    });
    mount(container as unknown as HTMLElement, { item });
    expect(arrivalBlock(container)).toBeUndefined();
    expect(container.textContent).not.toContain(S.fromConfirmation);
    const own = ownArrivalBlock(container);
    expect(own).toBeDefined();
    expect(own!.textContent).toContain(S.addedByYou);
    expect(own!.textContent).toContain('Casa Azul (blue house)');
  });

  it('shows a flight meeting point in the arrival block', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'ZZ200 Porto to Lisbon',
      booking: {
        subtype: 'flight',
        provider: 'ZZ Airways',
        reference: 'TESTF9',
        address: '',
        cutoffs: [],
        flightNumber: 'ZZ200',
        arrival: { meetingPoint: 'ZZ Airways transfer desk, arrivals hall B' },
      },
    });
    mount(container as unknown as HTMLElement, { item });
    const block = arrivalBlock(container);
    expect(block).toBeDefined();
    expect(block!.textContent).toContain(S.meetingPoint);
    expect(block!.textContent).toContain('ZZ Airways transfer desk, arrivals hall B');
    expect(block!.textContent).not.toContain(S.entrance);
  });

  it('shows only the meeting point for a flight, even when stay fields are stated', () => {
    // The arrival block's own rule: stays show every stated field,
    // flights show what a flight can state (a meeting point). A
    // flight record carrying stay fields renders none of them.
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'ZZ200 Porto to Lisbon',
      booking: {
        subtype: 'flight',
        provider: 'ZZ Airways',
        reference: 'TESTF9',
        address: '',
        cutoffs: [],
        flightNumber: 'ZZ200',
        arrival: {
          entrance: 'Side gate on Lantern Alley, blue door',
          reception: 'Ground floor desk beside the courtyard',
          checkInWindow: '3:00 PM - 11:00 PM',
          lateArrival: 'Ring the courtyard bell',
          meetingPoint: 'ZZ Airways transfer desk, arrivals hall B',
        },
      },
    });
    mount(container as unknown as HTMLElement, { item });
    const block = arrivalBlock(container);
    expect(block).toBeDefined();
    expect(block!.textContent).toContain('ZZ Airways transfer desk, arrivals hall B');
    expect(block!.textContent).not.toContain('Side gate on Lantern Alley');
    expect(block!.textContent).not.toContain('Ground floor desk');
    expect(block!.textContent).not.toContain('3:00 PM - 11:00 PM');
    expect(block!.textContent).not.toContain('courtyard bell');
    expect(container.textContent).not.toContain(S.entrance);
    expect(container.textContent).not.toContain(S.reception);
    expect(container.textContent).not.toContain(S.checkInWindow);
    expect(container.textContent).not.toContain(S.lateArrival);
  });

  it('shows no block at all when no arrival details are stated', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Harbor Lights Hotel',
      booking: {
        subtype: 'hotel',
        provider: 'Hotel',
        reference: 'HL-9',
        address: '',
        cutoffs: [],
        checkInDate: '2027-03-12',
        checkOutDate: '2027-03-14',
        nights: 2,
      },
    });
    mount(container as unknown as HTMLElement, { item });
    expect(arrivalBlock(container)).toBeUndefined();
    expect(container.textContent).not.toContain(S.arrivalDetails);
  });
});

// ---------------------------------------------------------------------------
// Share and edition payloads: arrival details never leave the device
// copy. They carry where the traveler will be and when, like the
// address, so every payload (print included) is checked for both the
// values and the field names.
// ---------------------------------------------------------------------------

describe('arrival details share and editions boundary', () => {
  const VALUES = [
    'Side gate on Lantern Alley, blue door',
    'Ground floor desk beside the courtyard',
    '3:00 PM - 11:00 PM',
    'courtyard bell',
  ];
  const FIELD_NAMES = ['"arrival":', 'entrance', 'reception', 'checkInWindow', 'lateArrival', 'meetingPoint', 'buildingName'];

  async function appliedState(): Promise<{ days: Day[]; item: Item }> {
    const repo = await newRepo();
    const result = await applyParsedBookings(repo, TRIP, parseTier1(STAY_TEXT).bookings, 'tester');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].booking?.arrival).toBeDefined();
    const days = await repo.listDays(TRIP.id);
    return { days, item: result.items[0] };
  }

  function expectClean(json: string): void {
    for (const v of VALUES) expect(json).not.toContain(v);
    for (const f of FIELD_NAMES) expect(json).not.toContain(f);
  }

  it('never reaches the sanitized share', async () => {
    const { days, item } = await appliedState();
    const sharedItem: Item = { ...item, visibility: 'shared' };
    expectClean(JSON.stringify(sanitizeTripForShare(TRIP, days, [sharedItem])));
  });

  it('never reaches the family, buddy, print, infographic, or configurable share payloads', async () => {
    const { days, item } = await appliedState();
    const input: EditionsInput = { trip: TRIP, days, items: [item], checks: [] };
    const buddy: BuddyEditionsInput = { ...input, emergencyContacts: [] };
    const payloads = [
      JSON.stringify(buildFamilyEdition(input)),
      JSON.stringify(buildSafetyBuddyEdition(buddy)),
      JSON.stringify(buildPrintEssentials(buddy)),
      JSON.stringify(buildShareItinerary(buddy, sharePresetSelection('everything'))),
      JSON.stringify(buildShareItinerary(buddy, sharePresetSelection('buddy'))),
      JSON.stringify(buildShareItinerary(buddy, sharePresetSelection('family'))),
      JSON.stringify(buildInfographicEdition(TRIP, days, [{ ...item, visibility: 'shared' }])),
    ];
    for (const json of payloads) expectClean(json);
  });

  it('keeps a flight meeting point out of the sanitized share', async () => {
    const repo = await newRepo();
    const result = await applyParsedBookings(repo, TRIP, parseTier1(FLIGHT_TEXT).bookings, 'tester');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].booking?.arrival?.meetingPoint).toBe(
      'ZZ Airways transfer desk, arrivals hall B',
    );
    const days = await repo.listDays(TRIP.id);
    const sharedItem: Item = { ...result.items[0], visibility: 'shared' };
    const json = JSON.stringify(sanitizeTripForShare(TRIP, days, [sharedItem]));
    expect(json).not.toContain('transfer desk');
    expect(json).not.toContain('meetingPoint');
    expect(json).not.toContain('"arrival":');
  });
});
