import { describe, expect, it } from 'vitest';
import {
  buildSafetyBuddyEdition,
  type BuddyEditionsInput,
} from '../src/core/editions';
import {
  createEditionShareLink,
  editionPayloadFromLink,
} from '../src/core/edition-links';
import { safetyBuddyEditionGoogleDoc } from '../src/core/google-doc';
import { ShareSafetyError } from '../src/core/share';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// ---------------------------------------------------------------------------
// The user controlled booking reference strip for the safety buddy
// edition (owner ruling, Nov 29, 2026): a checkbox in the share flow,
// off by default, never an imposed default. All fixture data fictional.
// ---------------------------------------------------------------------------

const TRIP: Trip = {
  id: 'trip_test',
  title: 'Andes and Altiplano',
  startDate: '2026-12-29',
  endDate: '2027-01-02',
  destinations: ['Lima', 'Cusco'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY: Day = {
  id: 'day_1',
  tripId: TRIP.id,
  date: '2026-12-29',
  title: 'Lima arrival',
  note: '',
};

const CONTACTS = ['Emergency contact, +1 520-555-0142'];

let seq = 0;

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

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: TRIP.id,
    dayId: DAY.id,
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

const FLIGHT = makeItem({
  kind: 'booking',
  title: 'Flight to Lima',
  startMin: 990,
  endMin: 1125,
  booking: makeBooking({
    subtype: 'flight',
    provider: 'SkyAndes',
    reference: 'TESTREF123',
    carrier: 'SA',
    flightNumber: '835',
    fromCode: 'PTY',
    toCode: 'LIM',
    fromCity: 'Panama City',
    toCity: 'Lima',
    departureUtc: '2026-12-29T08:30:00Z',
    arrivalUtc: '2026-12-29T11:45:00Z',
  }),
});

const STAY = makeItem({
  kind: 'booking',
  title: 'Llama House hostel',
  startMin: 1200,
  endMin: null,
  booking: makeBooking({
    subtype: 'hotel',
    provider: 'Hostelworld',
    reference: 'STAYREF456',
    address: '123 Avenida Sol, Lima',
    checkInDate: '2026-12-29',
    checkOutDate: '2027-01-02',
    nights: 4,
    cutoffs: [{ label: 'Free cancellation until Dec 20', atISO: '2026-12-20' }],
  }),
});

const ANCHOR = makeItem({ kind: 'anchor', title: 'Santo Domingo Convent visit', startMin: 840, endMin: 960 });

const BUDDY_INPUT: BuddyEditionsInput = {
  trip: TRIP,
  days: [DAY],
  items: [FLIGHT, STAY, ANCHOR],
  checks: [],
  emergencyContacts: CONTACTS,
};

const STRIPPED_INPUT: BuddyEditionsInput = { ...BUDDY_INPUT, stripBookingReferences: true };

describe('buildSafetyBuddyEdition: default (strip off) is unchanged', () => {
  it('carries the references, lists the section, and flags the snapshot true', () => {
    for (const input of [BUDDY_INPUT, { ...BUDDY_INPUT, stripBookingReferences: false }]) {
      const edition = buildSafetyBuddyEdition(input);
      const json = JSON.stringify(edition);
      expect(json).toContain('TESTREF123');
      expect(json).toContain('STAYREF456');
      expect(edition.snapshot.includesBookingReferences).toBe(true);
      expect(edition.snapshot.includedSections).toContain('Booking references');
      const flight = edition.days[0].bookings.find((b) => b.title === 'Flight to Lima');
      expect(flight?.reference).toBe('TESTREF123');
    }
  });
});

describe('buildSafetyBuddyEdition: strip on', () => {
  it('removes every reference value but keeps bookings, providers, addresses, and cutoffs', () => {
    const edition = buildSafetyBuddyEdition(STRIPPED_INPUT);
    const json = JSON.stringify(edition);
    expect(json).not.toContain('TESTREF123');
    expect(json).not.toContain('STAYREF456');
    // Case folded survivals count too: no folded form of either value.
    expect(json.toLowerCase()).not.toContain('testref123');
    expect(json.toLowerCase()).not.toContain('stayref456');

    const bookings = edition.days[0].bookings;
    expect(bookings).toHaveLength(2);
    const flight = bookings.find((b) => b.title === 'Flight to Lima');
    expect(flight?.reference).toBe('');
    expect(flight?.provider).toBe('SkyAndes');
    expect(flight?.flightNumber).toBe('835');
    const stay = bookings.find((b) => b.title === 'Llama House hostel');
    expect(stay?.reference).toBe('');
    expect(stay?.provider).toBe('Hostelworld');
    expect(stay?.address).toBe('123 Avenida Sol, Lima');
    expect(stay?.cutoffs).toHaveLength(1);

    expect(edition.snapshot.includesBookingReferences).toBe(false);
    expect(edition.snapshot.includedSections).not.toContain('Booking references');
    expect(edition.snapshot.includedSections).toContain('Booking providers');
    expect(edition.snapshot.includedSections).toContain('Booking addresses');
    expect(edition.snapshot.lines).toContain(
      'Booking references: not included in this snapshot.',
    );
    expect(edition.emergencyContacts).toEqual(CONTACTS);
  });

  it('redacts a reference typed into an item title, exactly and in another case', () => {
    const typed = makeItem({
      kind: 'anchor',
      title: 'Show the TESTREF123 code at the desk',
      startMin: 700,
    });
    const typedLower = makeItem({
      kind: 'anchor',
      title: 'Backup code stayref456 lives here',
      startMin: 710,
    });
    const edition = buildSafetyBuddyEdition({
      ...STRIPPED_INPUT,
      items: [...BUDDY_INPUT.items, typed, typedLower],
    });
    const json = JSON.stringify(edition);
    expect(json).not.toContain('TESTREF123');
    expect(json.toLowerCase()).not.toContain('stayref456');
    const titles = edition.days[0].items.map((i) => i.title);
    expect(titles).toContain('Show the [reference hidden] code at the desk');
    expect(titles).toContain('Backup code [reference hidden] lives here');
    // Without stripping, the same titles ride verbatim (buddy may see them).
    const unstripped = buildSafetyBuddyEdition({
      ...BUDDY_INPUT,
      items: [...BUDDY_INPUT.items, typed, typedLower],
    });
    expect(unstripped.days[0].items.map((i) => i.title)).toContain(
      'Show the TESTREF123 code at the desk',
    );
  });

  it('fails closed when a reference survives only in obfuscated form', () => {
    const split = makeItem({
      kind: 'anchor',
      title: 'Code is TEST REF 123, split up',
      startMin: 700,
    });
    expect(() =>
      buildSafetyBuddyEdition({ ...STRIPPED_INPUT, items: [...BUDDY_INPUT.items, split] }),
    ).toThrow(ShareSafetyError);
  });

  it('the Google Docs file built from a stripped edition carries no reference', () => {
    const file = safetyBuddyEditionGoogleDoc(buildSafetyBuddyEdition(STRIPPED_INPUT));
    expect(file.content).not.toContain('TESTREF123');
    expect(file.content).not.toContain('STAYREF456');
    expect(file.content).toContain('SkyAndes');
    expect(file.content).toContain('123 Avenida Sol, Lima');
    expect(file.content).toContain('Booking references: not included in this snapshot.');
  });

  it('a stripped buddy live link payload carries no reference and still validates', () => {
    const link = createEditionShareLink(STRIPPED_INPUT, 'buddy', {
      id: 'link_stripped',
      token: 'token-link_stripped',
      createdAtISO: '2026-11-29T00:00:00Z',
      createdBy: 'user_1',
    });
    const json = JSON.stringify(link.payload);
    expect(json).not.toContain('TESTREF123');
    expect(json).not.toContain('STAYREF456');
    expect(json).toContain('SkyAndes');
    // The stored payload passes the reader's shape and snapshot
    // semantics checks (its references flag agrees: false).
    expect(editionPayloadFromLink(link)).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// UI level: the exports view's buddy card checkbox.
// ---------------------------------------------------------------------------

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

type AppViews = {
  renderExports(tripId: string): Promise<void>;
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
  buddyStripSelections: Map<string, boolean>;
};

async function setup(): Promise<{ repo: Repo; root: StubRoot; views: AppViews }> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await repo.saveTrip(TRIP);
  await repo.saveDay(DAY);
  for (const item of BUDDY_INPUT.items) await repo.saveItem(item);
  const root = new StubRoot();
  const app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  return { repo, root, views: app as unknown as AppViews };
}

function buddyCard(html: string): string {
  const start = html.indexOf('export-card--buddy');
  const end = html.indexOf('export-card--infographic');
  return html.slice(start, end);
}

describe('exports view: the buddy strip checkbox', () => {
  it('renders the checkbox unchecked by default and the buddy card carries the reference', async () => {
    const { root, views } = await setup();
    await views.renderExports(TRIP.id);
    const card = buddyCard(root.innerHTML);
    expect(card).toContain('id="buddy-strip-references"');
    expect(card).toContain('Hide booking references');
    expect(card).not.toContain('id="buddy-strip-references" checked');
    expect(card).toContain('TESTREF123');
    // The honesty line stays on the card.
    expect(card).toContain(
      'Sharing your itinerary does not mean anyone is watching it or will respond in an emergency.',
    );
  });

  it('with the selection set, the rendered buddy card lacks every reference', async () => {
    const { root, views } = await setup();
    views.buddyStripSelections.set(TRIP.id, true);
    await views.renderExports(TRIP.id);
    const card = buddyCard(root.innerHTML);
    expect(card).toContain('id="buddy-strip-references" checked');
    expect(card).not.toContain('TESTREF123');
    expect(card).not.toContain('STAYREF456');
    expect(card).toContain('SkyAndes');
    expect(card).toContain('123 Avenida Sol, Lima');
    expect(card).toContain('Booking references: not included in this snapshot.');
  });

  it('a buddy live link created while the selection is set carries no reference', async () => {
    const { repo, views } = await setup();
    (globalThis as { location?: unknown }).location = {
      hash: '#/trip/' + TRIP.id + '/exports',
    };
    (globalThis as { window?: unknown }).window = {
      scrollTo: () => undefined,
      addEventListener: () => undefined,
    };
    views.buddyStripSelections.set(TRIP.id, true);
    await views.handleAction(
      { action: 'edition-share-create', trip: TRIP.id, edition: 'buddy' },
      null,
    );
    const links = (await repo.listShareLinks(TRIP.id)).filter((l) => !l.revoked);
    expect(links).toHaveLength(1);
    const json = JSON.stringify(links[0]);
    expect(json).not.toContain('TESTREF123');
    expect(json).not.toContain('STAYREF456');
    expect(json).toContain('SkyAndes');
  });
});
