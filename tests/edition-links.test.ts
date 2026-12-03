import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  assertEditionPayloadSafe,
  buildEditionSharePayload,
  createEditionShareLink,
  editionPayloadFromLink,
  editionShareView,
  isEditionLink,
  type EditionShareLink,
} from '../src/core/edition-links';
import { editionSnapshotLines, type BuddyEditionsInput } from '../src/core/editions';
import { ShareSafetyError } from '../src/core/share';
import type { BookingDetails, Day, Item, ShareLink, Trip } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { MemorySyncState, SupabaseStore } from '../src/services/supabase-store';
import type { AuthListener, AuthService, AuthUser } from '../src/services/auth';
import { toRemoteId } from '../src/services/id-map';

// ---------------------------------------------------------------------------
// Fictional fixture: one flight with a reference, a cost, and a balance
// due; one stay with a street address and a reference; one anchor.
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
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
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
  costAmount: 675.8,
  costCurrency: 'USD',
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
    balanceDueAmount: 4321.5,
    balanceDueCurrency: 'USD',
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
  }),
});

const ANCHOR = makeItem({ kind: 'anchor', title: 'Santo Domingo Convent visit', startMin: 840, endMin: 960 });

const INPUT: BuddyEditionsInput = {
  trip: TRIP,
  days: [DAY],
  items: [FLIGHT, STAY, ANCHOR],
  checks: [],
  emergencyContacts: CONTACTS,
};

function identity(id: string): { id: string; token: string; createdAtISO: string; createdBy: string } {
  return {
    id,
    token: 'token-' + id,
    createdAtISO: '2026-11-28T00:00:00Z',
    createdBy: 'user_1',
  };
}

function fullShareLink(): ShareLink {
  return {
    id: 'link_full',
    tripId: TRIP.id,
    token: 'token-link_full',
    createdAtISO: '2026-11-28T00:00:00Z',
    revoked: false,
    createdBy: 'user_1',
  };
}

// Payment shaped strings that must never appear in either payload.
const PAYMENT_NEEDLES = ['card', 'cvv', 'iban', 'payment'];

describe('per edition live link payloads', () => {
  it('creates a family link whose payload carries only the family field set', () => {
    const link = createEditionShareLink(INPUT, 'family', identity('link_family'));
    expect(link.edition).toBe('family');
    expect(link.tripId).toBe(TRIP.id);
    expect(link.revoked).toBe(false);
    expect(link.payload.edition).toBe('family');
    const json = JSON.stringify(link.payload);
    expect(json).toContain('Santo Domingo Convent visit');
    expect(json).toContain('Flight to Lima');
    expect(json).toContain('Panama City');
    // No bookings block, no contacts: those are not family fields.
    expect(json).not.toContain('bookings');
    expect(json).not.toContain('emergencyContacts');
    expect(editionPayloadFromLink(link)).toEqual(link.payload);
    expect(isEditionLink(link, 'family')).toBe(true);
    expect(isEditionLink(link, 'buddy')).toBe(false);
  });

  it('creates a buddy link whose payload carries the buddy field set', () => {
    const link = createEditionShareLink(INPUT, 'buddy', identity('link_buddy'));
    expect(link.payload.edition).toBe('buddy');
    const json = JSON.stringify(link.payload);
    expect(json).toContain('TESTREF123');
    expect(json).toContain('123 Avenida Sol, Lima');
    expect(json).toContain('Emergency contact');
    expect(json).toContain('checkInDate');
    expect(editionPayloadFromLink(link)).toEqual(link.payload);
  });

  it('needle scan: family payload has no references, providers, street addresses, balances, costs, or payment data', () => {
    const payload = buildEditionSharePayload(INPUT, 'family');
    const json = JSON.stringify(payload);
    for (const needle of [
      'TESTREF123',
      'STAYREF456',
      'SkyAndes',
      'Hostelworld',
      'Sukhumvit',
      '675.8',
      '675.80',
      '4321.5',
      '4321.50',
      ...PAYMENT_NEEDLES,
    ]) {
      expect(json.toLowerCase()).not.toContain(needle.toLowerCase());
    }
    expect(() => assertEditionPayloadSafe(payload, INPUT)).not.toThrow();
  });

  it('needle scan: buddy payload has no costs, balances, or payment data', () => {
    const payload = buildEditionSharePayload(INPUT, 'buddy');
    const json = JSON.stringify(payload);
    for (const needle of ['675.8', '675.80', '4321.5', '4321.50', ...PAYMENT_NEEDLES]) {
      expect(json.toLowerCase()).not.toContain(needle.toLowerCase());
    }
    expect(() => assertEditionPayloadSafe(payload, INPUT)).not.toThrow();
  });

  it('fails closed: a family link is refused when a title embeds the trip reference', () => {
    const carrier = makeItem({ kind: 'anchor', title: 'Note TESTREF123 here' });
    const input: BuddyEditionsInput = { ...INPUT, items: [...INPUT.items, carrier] };
    expect(() => createEditionShareLink(input, 'family', identity('link_x'))).toThrow(
      ShareSafetyError,
    );
  });

  it('fails closed: the payload assertion rejects a hand built payload carrying a cost', () => {
    const payload = buildEditionSharePayload(INPUT, 'buddy');
    const tampered = {
      ...payload,
      days: payload.days.map((d, i) =>
        i === 0 ? { ...d, title: 'Pay 675.80 at the desk' } : d,
      ),
    } as typeof payload;
    expect(() => assertEditionPayloadSafe(tampered, INPUT)).toThrow(ShareSafetyError);
  });

  it('rejects tampered or raw payloads at read back: extra fields and a raw trip copy fail closed', () => {
    const link = createEditionShareLink(INPUT, 'family', identity('link_family'));
    const withExtra = {
      ...link,
      payload: { ...link.payload, trip: TRIP },
    } as unknown as ShareLink;
    expect(editionPayloadFromLink(withExtra)).toBeNull();
    const rawCopy = {
      ...link,
      payload: { edition: 'family', days: [], rawTrip: TRIP },
    } as unknown as ShareLink;
    expect(editionPayloadFromLink(rawCopy)).toBeNull();
    const mismatched = { ...link, edition: 'buddy' } as unknown as ShareLink;
    expect(editionPayloadFromLink(mismatched)).toBeNull();
    // The plain full share link is not an edition link.
    expect(editionPayloadFromLink(fullShareLink())).toBeNull();
    expect(isEditionLink(fullShareLink())).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Review fixes: read back content pass, full nested shape validation,
// punctuation proof needle folds, and the 13 digit card run.
// ---------------------------------------------------------------------------

// Standard public test card numbers (fictional, published for testing).
const CARD_16 = '4111111111111111';
const CARD_13 = '4222222222222';

type MutablePayload = {
  days: {
    title: string;
    items: { title: string }[];
    bookings?: Record<string, unknown>[];
  }[];
  emergencyContacts?: string[];
};

function tamperedLink(
  kind: 'family' | 'buddy',
  mutate: (payload: MutablePayload) => void,
): ShareLink {
  const link = createEditionShareLink(INPUT, kind, identity('link_tamper'));
  const payload = JSON.parse(JSON.stringify(link.payload)) as MutablePayload;
  mutate(payload);
  return { ...link, payload } as unknown as ShareLink;
}

describe('read back content pass: tampered payload strings fail closed', () => {
  it('family: a card number in an item title is rejected at read back', () => {
    const link = tamperedLink('family', (p) => {
      p.days[0].items[0].title = 'Card ' + CARD_16;
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('family: a booking reference in an item title is rejected at read back', () => {
    const link = tamperedLink('family', (p) => {
      p.days[0].items[0].title = 'Note TESTREF123 here';
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('family: a street address in a day title is rejected at read back', () => {
    const link = tamperedLink('family', (p) => {
      p.days[0].title = 'Meet at 123 Avenida Sol';
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('buddy: a card number in an item title is rejected at read back', () => {
    const link = tamperedLink('buddy', (p) => {
      p.days[0].items[0].title = 'Card ' + CARD_16;
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('buddy: a currency amount in a day title is rejected at read back', () => {
    const link = tamperedLink('buddy', (p) => {
      p.days[0].title = 'Pay $500 at the desk';
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('buddy: references and contacts still pass the content pass', () => {
    const link = createEditionShareLink(INPUT, 'buddy', identity('link_buddy'));
    expect(editionPayloadFromLink(link)).toEqual(link.payload);
  });
});

describe('read back shape validation: nested fields are fully checked', () => {
  it('a booking cutoff with an extra key is rejected', () => {
    const link = tamperedLink('buddy', (p) => {
      p.days[0].bookings![0].cutoffs = [
        { label: 'Check in opens', atISO: '2026-12-28', extra: 'x' },
      ];
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('a booking cutoff missing atISO is rejected, and a well formed cutoff passes', () => {
    const bad = tamperedLink('buddy', (p) => {
      p.days[0].bookings![0].cutoffs = [{ label: 'Check in opens' }];
    });
    expect(editionPayloadFromLink(bad)).toBeNull();
    const good = tamperedLink('buddy', (p) => {
      p.days[0].bookings![0].cutoffs = [{ label: 'Check in opens', atISO: '2026-12-28' }];
    });
    expect(editionPayloadFromLink(good)).not.toBeNull();
  });

  it('a booking cutoff with a non string label is rejected', () => {
    const link = tamperedLink('buddy', (p) => {
      p.days[0].bookings![0].cutoffs = [{ label: 42, atISO: '2026-12-28' }];
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('a booking missing nights is rejected, so the view can never render "undefined nights"', () => {
    const link = tamperedLink('buddy', (p) => {
      delete p.days[0].bookings![0].nights;
    });
    expect(editionPayloadFromLink(link)).toBeNull();
    const view = editionShareView(buildEditionSharePayload(INPUT, 'buddy'));
    expect(JSON.stringify(view)).not.toContain('undefined');
    expect(view.days[0].bookingLines.join('\n')).toContain('4 nights');
  });

  it('booking fields with wrong types are rejected', () => {
    const provider = tamperedLink('buddy', (p) => {
      p.days[0].bookings![0].provider = 123;
    });
    expect(editionPayloadFromLink(provider)).toBeNull();
    const nights = tamperedLink('buddy', (p) => {
      p.days[0].bookings![0].nights = '4';
    });
    expect(editionPayloadFromLink(nights)).toBeNull();
    const subtype = tamperedLink('buddy', (p) => {
      p.days[0].bookings![0].subtype = 'spaceship';
    });
    expect(editionPayloadFromLink(subtype)).toBeNull();
    const carrier = tamperedLink('buddy', (p) => {
      p.days[0].bookings![0].carrier = 7;
    });
    expect(editionPayloadFromLink(carrier)).toBeNull();
  });

  it('item fields are fully checked: missing keys, wrong types, unknown kinds', () => {
    const missing = tamperedLink('family', (p) => {
      delete (p.days[0].items[0] as Record<string, unknown>).toCity;
    });
    expect(editionPayloadFromLink(missing)).toBeNull();
    const wrongType = tamperedLink('family', (p) => {
      (p.days[0].items[0] as Record<string, unknown>).startLabel = 42;
    });
    expect(editionPayloadFromLink(wrongType)).toBeNull();
    const badKind = tamperedLink('family', (p) => {
      (p.days[0].items[0] as Record<string, unknown>).kind = 'ticket';
    });
    expect(editionPayloadFromLink(badKind)).toBeNull();
  });

  it('a day missing its title key is rejected', () => {
    const link = tamperedLink('family', (p) => {
      delete (p.days[0] as Record<string, unknown>).title;
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });
});

describe('needle folds strip punctuation on both sides', () => {
  it('a provider split by a hyphen in a title fails the family build closed', () => {
    const carrier = makeItem({ kind: 'anchor', title: 'Fly Sky-Andes home' });
    const input: BuddyEditionsInput = { ...INPUT, items: [...INPUT.items, carrier] };
    expect(() => createEditionShareLink(input, 'family', identity('link_x'))).toThrow(
      ShareSafetyError,
    );
  });

  it('a reference split by a dot in a title fails the family build closed', () => {
    const carrier = makeItem({ kind: 'anchor', title: 'Note TESTREF.123 here' });
    const input: BuddyEditionsInput = { ...INPUT, items: [...INPUT.items, carrier] };
    expect(() => createEditionShareLink(input, 'family', identity('link_x'))).toThrow(
      ShareSafetyError,
    );
  });

  it('a reference split by a slash in a title fails the family build closed', () => {
    const carrier = makeItem({ kind: 'anchor', title: 'Note TESTREF/123 here' });
    const input: BuddyEditionsInput = { ...INPUT, items: [...INPUT.items, carrier] };
    expect(() => createEditionShareLink(input, 'family', identity('link_x'))).toThrow(
      ShareSafetyError,
    );
  });

  it('the payload scan itself folds punctuation: a hyphen split provider in a hand built payload is rejected', () => {
    const payload = buildEditionSharePayload(INPUT, 'family');
    const tampered = {
      ...payload,
      days: payload.days.map((d, i) =>
        i === 0
          ? {
              ...d,
              items: d.items.map((item, j) =>
                j === 0 ? { ...item, title: 'Fly Sky-Andes home' } : item,
              ),
            }
          : d,
      ),
    } as typeof payload;
    expect(() => assertEditionPayloadSafe(tampered, INPUT)).toThrow(ShareSafetyError);
  });
});

describe('card run covers 13 digit card numbers', () => {
  function tamperedBuddy(mutate: (payload: MutablePayload) => void): MutablePayload {
    const payload = buildEditionSharePayload(INPUT, 'buddy');
    const clone = JSON.parse(JSON.stringify(payload)) as MutablePayload;
    mutate(clone);
    return clone;
  }

  it('a 13 digit card in a buddy item title is rejected by the payload scan and at read back', () => {
    const clone = tamperedBuddy((p) => {
      p.days[0].items[0].title = 'Card ' + CARD_13;
    });
    expect(() =>
      assertEditionPayloadSafe(clone as unknown as ReturnType<typeof buildEditionSharePayload>, INPUT),
    ).toThrow(ShareSafetyError);
    const link = tamperedLink('buddy', (p) => {
      p.days[0].items[0].title = 'Card ' + CARD_13;
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('a 13 digit card in a buddy booking provider is rejected by the payload scan', () => {
    const clone = tamperedBuddy((p) => {
      p.days[0].bookings![0].provider = CARD_13;
    });
    expect(() => assertEditionPayloadSafe(clone as unknown as ReturnType<typeof buildEditionSharePayload>, INPUT)).toThrow(ShareSafetyError);
  });

  it('a 13 digit card in a buddy emergency contact is rejected by the payload scan', () => {
    const clone = tamperedBuddy((p) => {
      p.emergencyContacts = ['Card ' + CARD_13];
    });
    expect(() => assertEditionPayloadSafe(clone as unknown as ReturnType<typeof buildEditionSharePayload>, INPUT)).toThrow(ShareSafetyError);
  });
});

describe('edition share view (the public page model)', () => {
  it('renders the family payload as days, times, and places only', () => {
    const view = editionShareView(buildEditionSharePayload(INPUT, 'family'));
    expect(view.heading).toBe('Share with family');
    expect(view.emergencyContacts).toEqual([]);
    expect(view.days).toHaveLength(1);
    expect(view.days[0].lines.join('\n')).toContain('Santo Domingo Convent visit');
    expect(view.days[0].lines.join('\n')).toContain('Panama City to Lima');
    expect(view.days[0].bookingLines).toEqual([]);
    expect(JSON.stringify(view)).not.toContain('TESTREF123');
  });

  it('renders the buddy payload with contacts and booking detail lines', () => {
    const view = editionShareView(buildEditionSharePayload(INPUT, 'buddy'));
    expect(view.heading).toBe('Share with a trusted contact');
    expect(view.emergencyContacts).toEqual(CONTACTS);
    const bookings = view.days[0].bookingLines.join('\n');
    expect(bookings).toContain('TESTREF123');
    expect(bookings).toContain('123 Avenida Sol, Lima');
    expect(bookings).toContain('check in 2026-12-29');
    expect(JSON.stringify(view)).not.toContain('675.8');
  });
});

describe('independent revocation through the repo', () => {
  it('revoking the family link leaves the buddy link and the full share link active', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const family = createEditionShareLink(INPUT, 'family', identity('link_family'));
    const buddy = createEditionShareLink(INPUT, 'buddy', identity('link_buddy'));
    const full = fullShareLink();
    await repo.saveShareLink(family);
    await repo.saveShareLink(buddy);
    await repo.saveShareLink(full);
    expect(await repo.findShareLink(family.token)).toEqual(family);
    expect(await repo.findShareLink(buddy.token)).toEqual(buddy);

    await repo.saveShareLink({ ...family, revoked: true });
    expect(await repo.findShareLink(family.token)).toBeNull();
    expect(await repo.findShareLink(buddy.token)).toEqual(buddy);
    expect(await repo.findShareLink(full.token)).toEqual(full);

    await repo.saveShareLink({ ...buddy, revoked: true });
    expect(await repo.findShareLink(buddy.token)).toBeNull();
    expect(await repo.findShareLink(full.token)).toEqual(full);

    const listed = await repo.listShareLinks(TRIP.id);
    expect(listed.filter((l) => !l.revoked).map((l) => l.id)).toEqual(['link_full']);
  });
});

// ---------------------------------------------------------------------------
// The server command path: a minimal rpc fake playing the
// create_share_link / revoke_share_link commands from the schema (the
// full transport fake lives in tests/share-commands.test.ts). Proves
// the edition payload rides the existing command unchanged, as payload.
// ---------------------------------------------------------------------------

const USER: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'traveller@example.com',
  displayName: null,
  avatarUrl: null,
  provider: 'email',
};

class FakeAuthService implements AuthService {
  private user: AuthUser | null = USER;
  async init(): Promise<void> {}
  currentUser(): AuthUser | null {
    return this.user;
  }
  async signInWithMagicLink(): Promise<void> {}
  async signInWithGoogle(): Promise<void> {}
  async signInWithPassword(): Promise<void> {}
  async signUpWithPassword(): Promise<void> {}
  async signInWithApple(): Promise<void> {}
  async handleAuthRedirect(): Promise<boolean> { return false; }
  async signOut(): Promise<void> {
    this.user = null;
  }
  onAuthStateChange(_listener: AuthListener): () => void {
    return () => undefined;
  }
}

interface FakeRow {
  id: string;
  trip_id: string;
  payload: Record<string, unknown> | null;
  deleted: boolean;
}

class FakeRpcClient {
  rows = new Map<string, FakeRow>();
  rpcCalls: string[] = [];

  async rpc(
    fn: string,
    args: Record<string, unknown>,
  ): Promise<{ data: FakeRow | null; error: { message: string } | null }> {
    this.rpcCalls.push(fn);
    if (fn === 'create_share_link') {
      const row: FakeRow = {
        id: args.p_id as string,
        trip_id: args.p_trip_id as string,
        payload: args.p_payload as Record<string, unknown>,
        deleted: false,
      };
      this.rows.set(row.id, row);
      return { data: row, error: null };
    }
    if (fn === 'revoke_share_link') {
      const row = this.rows.get(args.p_id as string);
      if (!row) return { data: null, error: { message: 'share link not found' } };
      row.deleted = true;
      row.payload = { ...(row.payload ?? {}), revoked: true };
      return { data: row, error: null };
    }
    return { data: null, error: { message: 'unknown function ' + fn } };
  }
}

describe('edition links through the server share commands', () => {
  it('creates both links as payload, and revoking one on the server leaves the other live', async () => {
    const local = new MemoryStore();
    await local.init();
    const client = new FakeRpcClient();
    const remote = new SupabaseStore({
      local,
      client: client as unknown as SupabaseClient,
      auth: new FakeAuthService(),
      persistence: new MemorySyncState(),
    });

    const family = createEditionShareLink(INPUT, 'family', identity('link_family'));
    const buddy = createEditionShareLink(INPUT, 'buddy', identity('link_buddy'));
    const storedFamily = (await remote.createShareLink(family)) as EditionShareLink;
    const storedBuddy = (await remote.createShareLink(buddy)) as EditionShareLink;
    expect(client.rpcCalls).toEqual(['create_share_link', 'create_share_link']);
    expect(storedFamily.payload).toEqual(family.payload);
    expect(storedBuddy.payload.edition).toBe('buddy');

    // The server rows carry the edition payloads verbatim.
    const familyRow = client.rows.get(toRemoteId('link_family'));
    expect((familyRow!.payload as { edition: string }).edition).toBe('family');
    expect(JSON.stringify(familyRow!.payload)).not.toContain('TESTREF123');
    const buddyRow = client.rows.get(toRemoteId('link_buddy'));
    expect((buddyRow!.payload as { edition: string }).edition).toBe('buddy');
    expect(JSON.stringify(buddyRow!.payload)).toContain('TESTREF123');

    const revoked = await remote.revokeShareLink(storedFamily);
    expect(revoked.revoked).toBe(true);
    expect(client.rows.get(toRemoteId('link_family'))!.deleted).toBe(true);
    expect(client.rows.get(toRemoteId('link_buddy'))!.deleted).toBe(false);

    const repo = new Repo(local);
    expect(await repo.findShareLink(buddy.token)).toEqual(buddy);
    expect(await repo.findShareLink(family.token)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Fix leg: pre existing links without a snapshot stay valid (finding 1),
// and a present snapshot is validated semantically (finding 6).
// ---------------------------------------------------------------------------

type MutableSnapshot = {
  snapshot?: {
    edition: string;
    generatedDate: string;
    tripStartDate: string;
    tripEndDate: string;
    includedSections: string[];
    includesBookingReferences: boolean;
    includesBarcodesOrDocumentImages: boolean;
    lines: string[];
  };
  days: unknown[];
};

function snapshotTamperedLink(
  kind: 'family' | 'buddy',
  mutate: (payload: MutableSnapshot) => void,
): ShareLink {
  const link = createEditionShareLink(INPUT, kind, identity('link_snap'));
  const payload = JSON.parse(JSON.stringify(link.payload)) as MutableSnapshot;
  mutate(payload);
  return { ...link, payload } as unknown as ShareLink;
}

describe('fix leg: master era links without a snapshot stay valid (finding 1)', () => {
  it('a family payload with no snapshot key resolves and renders unlabeled', () => {
    const link = createEditionShareLink(INPUT, 'family', identity('link_family'));
    const payload = JSON.parse(JSON.stringify(link.payload)) as Record<string, unknown>;
    delete payload.snapshot;
    const legacy = { ...link, payload } as unknown as ShareLink;
    const resolved = editionPayloadFromLink(legacy);
    expect(resolved).not.toBeNull();
    expect(resolved).toEqual(payload);
    expect(isEditionLink(legacy, 'family')).toBe(true);
    const view = editionShareView(resolved!);
    expect(view.snapshotLines).toEqual([]);
    expect(view.days[0].lines.join('\n')).toContain('Santo Domingo Convent visit');
  });

  it('a buddy payload with no snapshot key resolves and renders unlabeled', () => {
    const link = createEditionShareLink(INPUT, 'buddy', identity('link_buddy'));
    const payload = JSON.parse(JSON.stringify(link.payload)) as Record<string, unknown>;
    delete payload.snapshot;
    const legacy = { ...link, payload } as unknown as ShareLink;
    const resolved = editionPayloadFromLink(legacy);
    expect(resolved).not.toBeNull();
    expect(isEditionLink(legacy, 'buddy')).toBe(true);
    const view = editionShareView(resolved!);
    expect(view.snapshotLines).toEqual([]);
    expect(view.days[0].bookingLines.join('\n')).toContain('TESTREF123');
  });

  it('a payload whose snapshot has an extra or a missing key still fails closed', () => {
    const extra = snapshotTamperedLink('family', (p) => {
      (p.snapshot as unknown as Record<string, unknown>).extra = 'x';
    });
    expect(editionPayloadFromLink(extra)).toBeNull();
    const missing = snapshotTamperedLink('family', (p) => {
      delete (p.snapshot as unknown as Record<string, unknown>).lines;
    });
    expect(editionPayloadFromLink(missing)).toBeNull();
  });
});

describe('fix leg: snapshot semantics are validated at the link layer (finding 6)', () => {
  it('a snapshot naming the wrong edition for the payload kind fails closed', () => {
    const link = snapshotTamperedLink('family', (p) => {
      p.snapshot!.edition = 'Share with a trusted contact';
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('a snapshot with an invented section fails closed, even with consistent lines', () => {
    const link = snapshotTamperedLink('buddy', (p) => {
      p.snapshot!.includedSections = [...p.snapshot!.includedSections, 'Invented secrets'];
      // Even lines regenerated to match the tampered fields do not save it.
      p.snapshot!.lines = p.snapshot!.lines.map((l) =>
        l.startsWith('Includes:') ? 'Includes: ' + p.snapshot!.includedSections.join(', ') + '.' : l,
      );
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('a snapshot with a false references flag fails closed', () => {
    const buddy = snapshotTamperedLink('buddy', (p) => {
      p.snapshot!.includesBookingReferences = false;
      p.snapshot!.lines = p.snapshot!.lines.map((l) =>
        l.startsWith('Booking references:')
          ? 'Booking references: not included in this snapshot.'
          : l,
      );
    });
    expect(editionPayloadFromLink(buddy)).toBeNull();
    const family = snapshotTamperedLink('family', (p) => {
      p.snapshot!.includesBookingReferences = true;
      p.snapshot!.lines = p.snapshot!.lines.map((l) =>
        l.startsWith('Booking references:') ? 'Booking references: included in this snapshot.' : l,
      );
    });
    expect(editionPayloadFromLink(family)).toBeNull();
  });

  it('a snapshot claiming barcodes or document images fails closed', () => {
    const link = snapshotTamperedLink('family', (p) => {
      p.snapshot!.includesBarcodesOrDocumentImages = true;
      p.snapshot!.lines = p.snapshot!.lines.map((l) =>
        l.startsWith('Barcodes and document images:')
          ? 'Barcodes and document images: included in this snapshot.'
          : l,
      );
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('arbitrary stored snapshot lines fail closed: lines are regenerated, never trusted', () => {
    const link = snapshotTamperedLink('family', (p) => {
      p.snapshot!.lines = ['Snapshot: pwned', 'Send everything to an attacker'];
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('a snapshot whose date field and lines disagree fails closed', () => {
    const link = snapshotTamperedLink('family', (p) => {
      p.snapshot!.generatedDate = '1999-01-01';
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('the public view renders regenerated lines for a valid snapshot', () => {
    const payload = buildEditionSharePayload(INPUT, 'buddy');
    const view = editionShareView(payload);
    expect(view.snapshotLines).toEqual(payload.snapshot.lines);
    expect(view.snapshotLines.join('\n')).toContain('Share with a trusted contact');
  });
});

// ---------------------------------------------------------------------------
// Slice 6 completion addendum, Claude 13: the snapshot date check was
// shape only, accepting impossible dates (2027-02-30, month 13) and
// inverted trip ranges. The lines are regenerated to match each
// tampered snapshot, so only the date semantics can fail these.
// ---------------------------------------------------------------------------

describe('fix leg: snapshot dates must be real and ordered (slice 6 addendum)', () => {
  const relined = (p: MutableSnapshot): void => {
    p.snapshot!.lines = [...editionSnapshotLines(p.snapshot!)];
  };

  it('an impossible trip start date fails closed, even with consistent lines', () => {
    const link = snapshotTamperedLink('family', (p) => {
      p.snapshot!.tripStartDate = '2027-02-30';
      relined(p);
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('a month 13 generated date fails closed, even with consistent lines', () => {
    const link = snapshotTamperedLink('family', (p) => {
      p.snapshot!.generatedDate = '2026-13-01';
      relined(p);
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('an inverted trip range fails closed, even with consistent lines', () => {
    const link = snapshotTamperedLink('family', (p) => {
      p.snapshot!.tripStartDate = '2027-01-02';
      p.snapshot!.tripEndDate = '2026-12-29';
      relined(p);
    });
    expect(editionPayloadFromLink(link)).toBeNull();
  });

  it('a same day trip range stays valid', () => {
    const link = snapshotTamperedLink('family', (p) => {
      p.snapshot!.tripEndDate = p.snapshot!.tripStartDate;
      relined(p);
    });
    expect(editionPayloadFromLink(link)).not.toBeNull();
  });
});
