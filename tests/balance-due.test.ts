import { describe, expect, it } from 'vitest';
import { extractBalanceDue, parseTier1, type ParsedStay } from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { buildMoneyView, moneySummary } from '../src/core/money';
import { sanitizeTripForShare } from '../src/core/share';
import {
  buildFamilyEdition,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  type BuddyEditionsInput,
  type EditionsInput,
} from '../src/core/editions';
import { balanceDueLabel, mount } from '../src/ui/expansion';
import { FakeElement } from './fake-dom';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';

// Balance due at the property, end to end: tier 1 extraction, the apply
// step, the Money view, the stay expansion, and the share boundaries.
// Every fixture below is fictional: invented properties, no references.

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

function stayText(extraLines: string[]): string {
  return [
    'Harbor Lights Hotel',
    'Check-in: Fri, Mar 12, 2027',
    'Check-out: Sun, Mar 14, 2027',
    '2 nights',
    'Double Room, Sea View',
    ...extraLines,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Tier 1 extraction: a due phrase plus an amount, or nothing.
// ---------------------------------------------------------------------------

describe('balance due extraction', () => {
  it('reads "pay at the property" with a code first amount', () => {
    const found = stays(stayText(['Total: USD 240.00', 'Pay at the property: USD 96.00']));
    expect(found).toHaveLength(1);
    expect(found[0].balanceDueAmount).toBe(96);
    expect(found[0].balanceDueCurrency).toBe('USD');
  });

  it('reads "amount due at property" with a symbol amount', () => {
    const found = stays(stayText(['Amount due at property: €58.50']));
    expect(found).toHaveLength(1);
    expect(found[0].balanceDueAmount).toBe(58.5);
    expect(found[0].balanceDueCurrency).toBe('EUR');
  });

  it('reads "balance due" with a code last amount and thousands separators', () => {
    const found = stays(stayText(['Balance due: 1,258 THB']));
    expect(found).toHaveLength(1);
    expect(found[0].balanceDueAmount).toBe(1258);
    expect(found[0].balanceDueCurrency).toBe('THB');
  });

  it('reads "payable at check in" with a code last amount', () => {
    const found = stays(stayText(['Payable at check in: 45.00 EUR']));
    expect(found).toHaveLength(1);
    expect(found[0].balanceDueAmount).toBe(45);
    expect(found[0].balanceDueCurrency).toBe('EUR');
  });

  it('reads the amount on the line after a bare label ending in a colon', () => {
    const found = stays(stayText(['Balance due:', 'USD 33.00']));
    expect(found).toHaveLength(1);
    expect(found[0].balanceDueAmount).toBe(33);
    expect(found[0].balanceDueCurrency).toBe('USD');
  });

  it('sets nothing when an amount appears with no due phrase', () => {
    const found = stays(stayText(['Total: USD 200.00', 'Paid online: USD 200.00']));
    expect(found).toHaveLength(1);
    expect(found[0].balanceDueAmount).toBeUndefined();
    expect(found[0].balanceDueCurrency).toBeUndefined();
  });

  it('sets nothing when two due lines disagree on the amount', () => {
    const found = stays(stayText(['Balance due: USD 50.00', 'Pay at the property: USD 60.00']));
    expect(found).toHaveLength(1);
    expect(found[0].balanceDueAmount).toBeUndefined();
  });

  it('sets nothing for a printed zero balance', () => {
    expect(extractBalanceDue('Balance due: USD 0.00')).toBeNull();
  });

  it('ignores amounts on lines the due phrase does not touch', () => {
    // The total is on its own line with no due phrase: only the due
    // line's amount counts.
    const found = stays(stayText(['Total: THB 2,516', 'Balance due: THB 1,258']));
    expect(found[0].balanceDueAmount).toBe(1258);
  });
});

// ---------------------------------------------------------------------------
// Apply: the parsed balance lands on the booking details.
// ---------------------------------------------------------------------------

const TRIP: Trip = {
  id: 'trip_balance',
  title: 'Fictional balance trip',
  startDate: '2027-03-12',
  endDate: '2027-03-14',
  destinations: [],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

describe('applyParsedBookings balance due', () => {
  it('carries the balance onto the stay item booking details', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const parsed = stays(stayText(['Pay at the property: USD 96.00']));
    const result = await applyParsedBookings(repo, TRIP, parsed, 'tester');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].booking?.balanceDueAmount).toBe(96);
    expect(result.items[0].booking?.balanceDueCurrency).toBe('USD');
  });
});

// ---------------------------------------------------------------------------
// Money view: per stay balances and per currency Still due totals.
// ---------------------------------------------------------------------------

const DAY1: Day = { id: 'day_1', tripId: TRIP.id, date: '2027-03-12', title: 'Arrival', note: '' };
const DAY2: Day = { id: 'day_2', tripId: TRIP.id, date: '2027-03-13', title: 'Second day', note: '' };

let seq = 0;

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: TRIP.id,
    dayId: DAY1.id,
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
    createdBy: 'tester',
    visibility: 'shared',
    createdAtISO: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function hotelStay(overrides: Partial<Item> = {}, booking: Partial<BookingDetails> = {}): Item {
  return makeItem({
    kind: 'booking',
    booking: makeBooking({ subtype: 'hotel', provider: 'TestStays', ...booking }),
    ...overrides,
  });
}

const DUE_A = hotelStay(
  { title: 'Hotel One', costAmount: 240, costCurrency: 'USD' },
  { checkInDate: '2027-03-12', balanceDueAmount: 96, balanceDueCurrency: 'usd' },
);
const DUE_B = hotelStay(
  { title: 'Hotel Two', dayId: DAY2.id, costAmount: 100, costCurrency: 'USD' },
  { checkInDate: '2027-03-13', balanceDueAmount: 40, balanceDueCurrency: 'USD' },
);
const DUE_THB = hotelStay(
  { title: 'Hotel Three', dayId: DAY2.id, costAmount: 2516, costCurrency: 'THB' },
  { checkInDate: '2027-03-13', balanceDueAmount: 1258, balanceDueCurrency: 'THB' },
);
const NO_DUE = hotelStay(
  { title: 'Hotel Paid', costAmount: 80, costCurrency: 'USD' },
  { checkInDate: '2027-03-12' },
);
const DROPPED_DUE = hotelStay(
  { title: 'Hotel Gone', status: 'dropped', costAmount: 500, costCurrency: 'USD' },
  { checkInDate: '2027-03-12', balanceDueAmount: 500, balanceDueCurrency: 'USD' },
);

describe('money view balances due', () => {
  const view = buildMoneyView({
    trip: TRIP,
    days: [DAY1, DAY2],
    items: [DUE_A, DUE_B, DUE_THB, NO_DUE, DROPPED_DUE],
  });

  it('reads each stay balance from its booking details', () => {
    const one = view.balancesDue.find((b) => b.title === 'Hotel One');
    expect(one?.balanceDue).toBe(96);
    // The balance currency is normalized like every other currency.
    expect(one?.balanceCurrency).toBe('USD');
    expect(one?.balanceKnown).toBe(true);
    const paid = view.balancesDue.find((b) => b.title === 'Hotel Paid');
    expect(paid?.balanceDue).toBeNull();
    expect(paid?.balanceKnown).toBe(false);
  });

  it('sums still due per currency and excludes dropped stays', () => {
    expect(view.stillDueByCurrency).toEqual([
      { currency: 'THB', amount: 1258, itemCount: 1 },
      { currency: 'USD', amount: 136, itemCount: 2 },
    ]);
  });

  it('treats a zero or negative balance as no balance due anywhere in the view', () => {
    const zero = hotelStay(
      { title: 'Hotel Zero', costAmount: 90, costCurrency: 'EUR' },
      { checkInDate: '2027-03-12', balanceDueAmount: 0, balanceDueCurrency: 'EUR' },
    );
    const negative = hotelStay(
      { title: 'Hotel Overpaid', dayId: DAY2.id, costAmount: 90, costCurrency: 'EUR' },
      { checkInDate: '2027-03-13', balanceDueAmount: -5, balanceDueCurrency: 'EUR' },
    );
    const v = buildMoneyView({ trip: TRIP, days: [DAY1, DAY2], items: [zero, negative] });
    for (const stay of v.balancesDue) {
      expect(stay.balanceDue).toBeNull();
      expect(stay.balanceKnown).toBe(false);
      expect(stay.balanceCurrency).toBeNull();
    }
    // Nothing is summed into still due, not even a count.
    expect(v.stillDueByCurrency).toEqual([]);
    const lines = moneySummary(v);
    expect(lines.join('\n')).not.toContain('Still due');
    expect(lines.join('\n')).not.toContain('balance due at property');
  });

  it('prints a Still due line per currency and the balance on its stay row', () => {
    const lines = moneySummary(view);
    expect(lines).toContain('Still due: 136.00 USD');
    expect(lines).toContain('Still due: 1258.00 THB');
    const one = lines.find((l) => l.includes('Hotel One'));
    expect(one).toContain('balance due at property 96.00 USD');
    // A stay with no recorded balance gets no balance wording at all.
    const paid = lines.find((l) => l.includes('Hotel Paid'));
    expect(paid).not.toContain('balance');
    expect(lines.join('\n')).not.toContain('balance due unknown');
  });
});

// ---------------------------------------------------------------------------
// Share and editions: the balance is money data and never leaves.
// ---------------------------------------------------------------------------

const SECRET_DUE = 77777;

const SHARED_STAY = hotelStay(
  { title: 'Harbor Lights Hotel', costAmount: null, costCurrency: null },
  {
    provider: 'TestStays',
    reference: 'TESTH7',
    checkInDate: '2027-03-12',
    checkOutDate: '2027-03-14',
    nights: 2,
    balanceDueAmount: SECRET_DUE,
    balanceDueCurrency: 'USD',
  },
);

describe('balance due stays out of shares and editions', () => {
  it('never reaches the sanitized share', () => {
    const share = sanitizeTripForShare(TRIP, [DAY1, DAY2], [SHARED_STAY]);
    const json = JSON.stringify(share);
    expect(json).not.toContain(String(SECRET_DUE));
    expect(json).not.toContain('balanceDue');
  });

  it('never reaches the family, safety buddy, or print editions', () => {
    const input: EditionsInput = {
      trip: TRIP,
      days: [DAY1, DAY2],
      items: [SHARED_STAY],
      checks: [],
    };
    const buddy: BuddyEditionsInput = { ...input, emergencyContacts: [] };
    expect(JSON.stringify(buildFamilyEdition(input))).not.toContain(String(SECRET_DUE));
    expect(JSON.stringify(buildSafetyBuddyEdition(buddy))).not.toContain(String(SECRET_DUE));
    // Print essentials carries the traveler's own costs by design, from
    // costAmount; the balance is not a cost and is not printed either.
    expect(JSON.stringify(buildPrintEssentials(buddy))).not.toContain(String(SECRET_DUE));
  });
});

// ---------------------------------------------------------------------------
// Stay expansion: the need to know row appears only when a balance is set.
// ---------------------------------------------------------------------------

function installFakeDom(): void {
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    activeElement: null,
  };
  (globalThis as { document?: unknown }).document = doc;
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

describe('expansion balance due row', () => {
  it('formats the label from the booking fields', () => {
    expect(balanceDueLabel(makeBooking({ balanceDueAmount: 96, balanceDueCurrency: 'usd' }))).toBe(
      '96.00 USD',
    );
    expect(balanceDueLabel(makeBooking({ balanceDueAmount: 58.5, balanceDueCurrency: 'EUR' }))).toBe(
      '58.50 EUR',
    );
    expect(balanceDueLabel(makeBooking({ balanceDueAmount: 40 }))).toBe('40.00');
    expect(balanceDueLabel(makeBooking({}))).toBeNull();
    expect(balanceDueLabel(null)).toBeNull();
  });

  it('keeps the trailing zero the booking states', () => {
    expect(balanceDueLabel(makeBooking({ balanceDueAmount: 10.1, balanceDueCurrency: 'EUR' }))).toBe(
      '10.10 EUR',
    );
  });

  it('returns no label for a zero or negative balance', () => {
    expect(balanceDueLabel(makeBooking({ balanceDueAmount: 0, balanceDueCurrency: 'EUR' }))).toBeNull();
    expect(
      balanceDueLabel(makeBooking({ balanceDueAmount: -5, balanceDueCurrency: 'EUR' })),
    ).toBeNull();
  });

  it('renders no balance row for a zero or negative balance', () => {
    installFakeDom();
    for (const amount of [0, -5]) {
      const container = new FakeElement('div');
      const stay = hotelStay(
        { title: 'Hotel Settled' },
        { balanceDueAmount: amount, balanceDueCurrency: 'EUR' },
      );
      mount(container as unknown as HTMLElement, { item: stay });
      expect(container.textContent).not.toContain('Balance due');
    }
  });

  it('renders a Balance due at property row for a stay that carries one', () => {
    installFakeDom();
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, { item: SHARED_STAY });
    expect(container.textContent).toContain('Balance due at property');
    expect(container.textContent).toContain('77777.00 USD');
  });

  it('renders no balance row for a stay without one', () => {
    installFakeDom();
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, { item: NO_DUE });
    expect(container.textContent).not.toContain('Balance due');
  });
});
