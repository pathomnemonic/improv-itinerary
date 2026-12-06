// Round 2 Now imperative: the one instruction at the top, the pure
// Show to driver card, the Now gate, Show this document, and the
// This went wrong landing. All data fictional.
import { beforeEach, describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';
import {
  buildDriverCard,
  buildImperative,
  buildNowView,
  classifyNowDocument,
  defaultBookingNeedsCheck,
  resolveDocumentForBooking,
  type BookingNeedsCheckFn,
} from '../src/core/now-mode';
import { buildPlanB } from '../src/core/plan-b';
import { assembleRecovery } from '../src/core/recovery';
import { mount as mountNowScreen } from '../src/ui/now-screen';
import { mount as mountExpansion } from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

const trip: Trip = {
  id: 'trip_1', title: 'Fictional Iberia trip', startDate: '2027-04-10', endDate: '2027-04-11',
  destinations: ['Lisbon'], createdBy: 'user_1', createdAtISO: '2027-01-01T00:00:00Z',
};
const day1: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-04-10', title: 'Lisbon', note: '' };
const days = [day1];

function booking(over: Partial<BookingDetails>): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...over };
}
function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1', dayId: 'day_1', kind: 'anchor', title: 'Item ' + over.id, notes: '',
    startMin: null, endMin: null, durationMin: null, leaveByBufferMin: null, conditions: null,
    booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 0,
    costAmount: null, costCurrency: null, createdBy: 'user_1', visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z', ...over,
  };
}
function at(hour: number, minute = 0): Date { return new Date(2027, 3, 10, hour, minute); }

const hotel = item({
  id: 'item_hotel', kind: 'booking', title: 'Hotel Miradouro Fictional',
  notes: 'Phone: +351 210 111 222. Local name: Hotel Miradouro do Rio.',
  startMin: 900, endMin: 960, costAmount: 120, costCurrency: 'EUR',
  booking: booking({
    subtype: 'hotel', provider: 'Fictional Stays', reference: 'FH-SECRET-42',
    address: 'Rua Ficticia 9, Lisboa', balanceDueAmount: 40, balanceDueCurrency: 'EUR',
  }),
});
const cleanFlight = item({
  id: 'item_flight', kind: 'booking', title: 'Flight to Porto',
  startMin: 800, endMin: 900,
  booking: booking({
    subtype: 'flight', provider: 'Fictional Air', reference: 'FA-TEST-7',
    carrier: 'FA', carrierName: 'Fictional Air', flightNumber: '101',
    fromCity: 'Lisbon', fromCode: 'LIS', toCity: 'Porto', toCode: 'OPO',
    departureUtc: '2027-04-10T12:00:00Z', arrivalUtc: '2027-04-10T13:00:00Z',
    cutoffs: [{ label: 'Check in closes', atISO: '2027-04-10T11:00:00Z' }],
  }),
});

describe('imperative derivation', () => {
  it('go mode for a stay: go there now, show the address to the driver', () => {
    const view = buildNowView({ trip, days, items: [hotel], now: at(14, 0), leaveByMin: 800 });
    expect(view.suggestedMode).toBe('go');
    expect(view.imperative).toBe('Go to Hotel Miradouro Fictional now. Show this address to the driver.');
    expect(view.imperativeGated).toBe(false);
    expect(view.imperative).not.toContain('?');
  });

  it('prepare mode names the next step without sending the traveler yet', () => {
    const view = buildNowView({ trip, days, items: [hotel], now: at(9, 0), leaveByMin: 800 });
    expect(view.suggestedMode).toBe('prepare');
    expect(view.imperative).toBe('Get ready to go to Hotel Miradouro Fictional.');
  });

  it('a flight in go mode heads for the airport; in prepare it gets ready', () => {
    const go = buildNowView({ trip, days, items: [cleanFlight], now: at(12, 30), leaveByMin: 700 });
    expect(go.imperative).toBe('Head to the airport now for Flight to Porto.');
    const prep = buildNowView({ trip, days, items: [cleanFlight], now: at(9, 0), leaveByMin: 700 });
    expect(prep.imperative).toBe('Get ready for Flight to Porto.');
  });

  it('rest when nothing is left, and the imperative never asks a question', () => {
    const view = buildNowView({ trip, days, items: [hotel], now: at(20, 0) });
    expect(view.imperative).toBe('Rest now. There is nothing left today.');
    for (const mode of ['prepare', 'go', 'rest'] as const) {
      expect(buildImperative({ mode, next: hotel, needsCheck: [] }).text).not.toContain('?');
      expect(buildImperative({ mode, next: null, needsCheck: [] }).text).not.toContain('?');
    }
  });

  it('a stay with no address still gets a go instruction, without the driver sentence', () => {
    const bare = item({
      id: 'item_bare_hotel', kind: 'booking', title: 'Pousada Fictional', startMin: 900, endMin: 960,
      booking: booking({ subtype: 'hotel', reference: 'FH-1' }),
    });
    const view = buildNowView({ trip, days, items: [bare], now: at(14, 0), leaveByMin: 800 });
    expect(view.imperative).toBe('Go to Pousada Fictional now.');
  });
});

describe('the Now gate', () => {
  it('default: a flight with an unconverted time zone and no check in cutoff is gated', () => {
    const risky = item({
      id: 'item_risky', kind: 'booking', title: 'Flight to Nowhere', startMin: 800, endMin: 900,
      booking: booking({
        subtype: 'flight', provider: 'Fictional Air', reference: 'FA-X1',
        fromCode: 'XXX', toCode: 'OPO', fromCity: 'Unknown', toCity: 'Porto',
      }),
    });
    const checks = defaultBookingNeedsCheck(risky);
    expect(checks.map((c) => c.kind)).toContain('unknown-time-zone');
    expect(checks.map((c) => c.kind)).toContain('missing-check-in-cutoff');
    expect(checks.every((c) => c.kind !== 'unknown-time-zone' || c.highConsequence)).toBe(true);
    const view = buildNowView({ trip, days, items: [risky], now: at(12, 0), leaveByMin: 700 });
    expect(view.imperativeGated).toBe(true);
    expect(view.imperative.startsWith('Check this first:')).toBe(true);
    expect(view.imperative).not.toContain('Go to');
    expect(view.imperative).not.toContain('?');
  });

  it('default: an arrival day derived from the times is gated; a stated one is not', () => {
    const overnight = item({
      id: 'item_overnight', kind: 'booking', title: 'Night flight', startMin: 1400, endMin: 1500,
      booking: booking({
        subtype: 'flight', fromCode: 'LIS', toCode: 'OPO',
        // A true local overnight (finding 2): 22:00 Lisbon time on
        // Apr 10 to 02:00 on Apr 11. The old fixture (23:00Z to
        // 01:00Z) was 00:00 to 02:00 Lisbon local, the same local
        // day, and only gated under the old UTC date comparison.
        departureUtc: '2027-04-10T21:00:00Z', arrivalUtc: '2027-04-11T01:00:00Z',
        cutoffs: [{ label: 'Check in closes', atISO: '2027-04-10T20:00:00Z' }],
      }),
    });
    expect(defaultBookingNeedsCheck(overnight).map((c) => c.kind)).toContain('arrival-day-derived');
    const stated = { ...overnight, notes: 'Arrives the next day.' };
    expect(defaultBookingNeedsCheck(stated).map((c) => c.kind)).not.toContain('arrival-day-derived');
  });

  it('default: a clean flight is not gated, and a stay missing only a check in time is not gated', () => {
    expect(defaultBookingNeedsCheck(cleanFlight).filter((c) => c.highConsequence)).toEqual([]);
    const stayChecks = defaultBookingNeedsCheck(item({
      id: 'item_untimed_stay', kind: 'booking', title: 'Untimed stay',
      booking: booking({ subtype: 'hotel', reference: 'FH-2' }),
    }));
    expect(stayChecks).toEqual([
      expect.objectContaining({ kind: 'missing-check-in-time', highConsequence: false }),
    ]);
    const view = buildNowView({
      trip, days, now: at(9, 0),
      items: [item({
        id: 'item_untimed_stay2', kind: 'booking', title: 'Untimed stay',
        booking: booking({ subtype: 'hotel', reference: 'FH-2' }),
      })],
    });
    expect(view.imperativeGated).toBe(false);
  });

  it('the seam: a caller supplied needs check replaces the default entirely', () => {
    const seam: BookingNeedsCheckFn = (b) =>
      b.id === 'item_hotel'
        ? [{ kind: 'custom-flag', field: 'room type', detail: 'Room type was not read', highConsequence: true }]
        : [];
    const gated = buildNowView({ trip, days, items: [hotel], now: at(14, 0), leaveByMin: 800, needsCheck: seam });
    expect(gated.imperativeGated).toBe(true);
    expect(gated.imperative).toBe('Check this first: Room type was not read.');
    expect(gated.needsCheck.map((c) => c.kind)).toEqual(['custom-flag']);
    // A low consequence entry alone never gates.
    const low: BookingNeedsCheckFn = () => [
      { kind: 'note', field: 'note', detail: 'A note is missing', highConsequence: false },
    ];
    const ungated = buildNowView({ trip, days, items: [hotel], now: at(14, 0), leaveByMin: 800, needsCheck: low });
    expect(ungated.imperativeGated).toBe(false);
    expect(ungated.imperative.startsWith('Go to')).toBe(true);
  });
});

describe('driver card purity (core)', () => {
  it('carries name, local name, address, and phone from labeled data only', () => {
    const card = buildDriverCard(hotel);
    expect(card).toEqual({
      bookingId: 'item_hotel',
      name: 'Hotel Miradouro Fictional',
      localName: 'Hotel Miradouro do Rio',
      displayName: 'Hotel Miradouro do Rio',
      address: 'Rua Ficticia 9, Lisboa',
      streetLevelAddress: true,
      area: null,
      meetingPoint: null,
      phone: '+351 210 111 222',
    });
  });

  it('shows what exists and never invents the rest', () => {
    const plain = item({
      id: 'item_plain_stay', kind: 'booking', title: 'Quiet Stay', startMin: 900, endMin: 960,
      notes: 'The reference is FH-PLAIN and the host is nice.',
      booking: booking({ subtype: 'hotel', reference: 'FH-PLAIN', address: 'Rua Simples 1' }),
    });
    const card = buildDriverCard(plain);
    expect(card?.localName).toBeNull();
    expect(card?.displayName).toBe('Quiet Stay');
    expect(card?.phone).toBeNull();
    expect(card?.address).toBe('Rua Simples 1');
    // An unlabeled digit run in the notes is never read as a phone.
    const unlabeled = item({
      id: 'item_unlabeled', kind: 'booking', title: 'Other Stay',
      notes: 'Call 210 111 222 sometime.',
      booking: booking({ subtype: 'hotel', address: 'Rua Outra 2' }),
    });
    expect(buildDriverCard(unlabeled)?.phone).toBeNull();
    // A non booking has no driver card.
    expect(buildDriverCard(item({ id: 'item_anchor' }))).toBeNull();
  });
});

describe('show this document (core)', () => {
  const docs = [
    { id: 'doc_passport', name: 'Passport scan.pdf' },
    { id: 'doc_ticket_hotel', name: 'Hotel voucher ticket.pdf', linkedItemId: 'item_hotel' },
    { id: 'doc_note', name: 'Packing notes.pdf', itemId: 'item_hotel' },
  ];
  it('classifies document names', () => {
    expect(classifyNowDocument('Passport scan.pdf')).toBe('passport');
    expect(classifyNowDocument('Schengen visa.pdf')).toBe('visa');
    expect(classifyNowDocument('Travel insurance policy.pdf')).toBe('insurance');
    expect(classifyNowDocument('Boarding pass.pdf')).toBe('ticket');
    expect(classifyNowDocument('Receipt.pdf')).toBe('other');
  });
  it('a linked ticket class document wins for the active booking', () => {
    expect(resolveDocumentForBooking(hotel, docs)).toEqual({
      documentId: 'doc_ticket_hotel', name: 'Hotel voucher ticket.pdf', kind: 'ticket', linked: true,
    });
  });
  it('falls back to the trip passport, and never claims an unlinked ticket', () => {
    const flightDocs = [
      { id: 'doc_ticket_other', name: 'Boarding pass.pdf' },
      { id: 'doc_visa', name: 'Visa approval.pdf' },
      { id: 'doc_passport2', name: 'Passport.pdf' },
    ];
    expect(resolveDocumentForBooking(cleanFlight, flightDocs)).toEqual({
      documentId: 'doc_passport2', name: 'Passport.pdf', kind: 'passport', linked: false,
    });
    expect(resolveDocumentForBooking(cleanFlight, [{ id: 'doc_t', name: 'Boarding pass.pdf' }])).toBeNull();
    expect(resolveDocumentForBooking(cleanFlight, [])).toBeNull();
    const view = buildNowView({ trip, days, items: [hotel], now: at(9, 0), documents: docs });
    expect(view.document?.documentId).toBe('doc_ticket_hotel');
  });
});

describe('recovery first action on the Now view', () => {
  it('carries the Plan B first action for the active booking', () => {
    const alt = item({
      id: 'item_bench_alt', kind: 'bench', title: 'Ferry fallback',
      booking: booking({ subtype: 'transport', provider: 'Fictional Ferries' }),
    });
    const train = item({
      id: 'item_train2', kind: 'booking', title: 'Train to Porto', startMin: 660, endMin: 780,
      booking: booking({ subtype: 'transport', provider: 'Fictional Rail', reference: 'FR-1' }),
    });
    const view = buildNowView({ trip, days, items: [train, alt], now: at(9, 0), checks: [] });
    expect(view.recoveryFirstAction).toContain('Instead: Ferry fallback');
    const bare = buildNowView({ trip, days, items: [train], now: at(9, 0), checks: [] });
    expect(bare.recoveryFirstAction).toContain('Nothing else is booked for this leg');
  });
});

beforeEach(() => {
  installFakeDocument();
  (globalThis as { localStorage?: Storage }).localStorage = {
    getItem: () => null, setItem: () => undefined, removeItem: () => undefined,
    clear: () => undefined, key: () => null, length: 0,
  } as Storage;
});

function buttonByText(root: FakeElement, text: string): FakeElement {
  const found = findAll(root, 'BUTTON').find((b) => b.textContent === text);
  if (!found) throw new Error('no button with text ' + text);
  return found;
}

describe('Now screen: imperative, driver purity, document', () => {
  it('renders the imperative at the top in the largest type', () => {
    const view = buildNowView({ trip, days, items: [hotel], now: at(14, 0), leaveByMin: 800 });
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view });
    const imperative = findAll(container, 'P').find((p) => p.className === 'now-screen__imperative');
    expect(imperative?.textContent).toBe('Go to Hotel Miradouro Fictional now. Show this address to the driver.');
    expect(imperative?.style.fontSize).toBe('3.25rem');
    const section = findAll(container, 'SECTION')[0];
    expect(section.children[0]).toBe(imperative);
    const reference = findAll(container, 'P').find((p) => p.className === 'now-screen__reference');
    expect(parseFloat(String(imperative?.style.fontSize ?? '0'))).toBeGreaterThan(
      parseFloat(String(reference?.style.fontSize ?? '0')),
    );
  });

  it('a gated view shows the check line and the fields, and no go instruction', () => {
    const risky = item({
      id: 'item_risky_ui', kind: 'booking', title: 'Flight to Nowhere', startMin: 800, endMin: 900,
      booking: booking({ subtype: 'flight', fromCode: 'XXX', toCode: 'OPO' }),
    });
    const view = buildNowView({ trip, days, items: [risky], now: at(12, 0), leaveByMin: 700 });
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view });
    expect(container.textContent).toContain('Check this first:');
    expect(container.textContent).toContain('Needs check:');
    expect(container.textContent).not.toContain('Go to Flight to Nowhere now');
  });

  it('the driver view contains only the card fields, asserting what is absent', () => {
    const view = buildNowView({ trip, days, items: [hotel], now: at(14, 0), leaveByMin: 800, documents: [] });
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view });
    buttonByText(container, 'Show to driver').dispatch('click', {});
    const text = container.textContent;
    // Present: local name, name, address, phone, and the way back.
    expect(text).toContain('Hotel Miradouro do Rio');
    expect(text).toContain('Hotel Miradouro Fictional');
    expect(text).toContain('Rua Ficticia 9, Lisboa');
    expect(text).toContain('+351 210 111 222');
    // Absent: reference, provider, price, balance, hint, countdown,
    // mode switcher, imperative, and every other control's label.
    expect(text).not.toContain('FH-SECRET-42');
    expect(text).not.toContain('Fictional Stays');
    expect(text).not.toContain('120');
    expect(text).not.toContain('EUR');
    expect(text).not.toContain('due at check in');
    expect(text).not.toContain('Leave in');
    expect(text).not.toContain('Prepare');
    expect(text).not.toContain('This went wrong');
    expect(text).not.toContain('Show this document');
    expect(text).not.toContain('Low power');
    const paragraphs = findAll(container, 'P').map((p) => p.className);
    expect(paragraphs).toEqual([
      'now-screen__driver-local-name', 'now-screen__driver-name',
      'now-screen__driver-address', 'now-screen__driver-phone',
    ]);
  });

  it('the driver view omits local name and phone lines when the data has none', () => {
    const plain = item({
      id: 'item_plain_ui', kind: 'booking', title: 'Quiet Stay', startMin: 900, endMin: 960,
      booking: booking({ subtype: 'hotel', reference: 'FH-P', address: 'Rua Simples 1' }),
    });
    const view = buildNowView({ trip, days, items: [plain], now: at(14, 0), leaveByMin: 800 });
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view });
    buttonByText(container, 'Show to driver').dispatch('click', {});
    const paragraphs = findAll(container, 'P').map((p) => p.className);
    expect(paragraphs).toEqual(['now-screen__driver-name', 'now-screen__driver-address']);
  });

  it('show this document hands the item and the resolved document to the host in one tap', () => {
    const docs = [{ id: 'doc_ticket_hotel', name: 'Hotel voucher ticket.pdf', linkedItemId: 'item_hotel' }];
    const view = buildNowView({ trip, days, items: [hotel], now: at(9, 0), documents: docs });
    const container = new FakeElement('div');
    const seen: Array<{ itemId: string; documentId: string }> = [];
    mountNowScreen(container as unknown as HTMLElement, {
      view,
      onShowDocument: (it, doc) => seen.push({ itemId: it.id, documentId: doc.documentId }),
    });
    buttonByText(container, 'Show this document').dispatch('click', {});
    expect(seen).toEqual([{ itemId: 'item_hotel', documentId: 'doc_ticket_hotel' }]);
    // No document in the vault, no button.
    const bare = buildNowView({ trip, days, items: [hotel], now: at(9, 0), documents: [] });
    const container2 = new FakeElement('div');
    mountNowScreen(container2 as unknown as HTMLElement, { view: bare });
    expect(findAll(container2, 'BUTTON').some((b) => b.textContent === 'Show this document')).toBe(false);
  });
});

describe('This went wrong landing (expansion, recoveryFirst)', () => {
  it('the recovery first action is the first element and the Plan B block leads the card', () => {
    const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
    g.HTMLButtonElement = FakeElement;
    g.HTMLAnchorElement = FakeElement;
    (globalThis as { document?: { activeElement?: unknown } }).document!.activeElement = null;
    const alt = item({
      id: 'item_alt_exp', kind: 'bench', title: 'Ferry fallback',
      booking: booking({ subtype: 'transport', provider: 'Fictional Ferries' }),
    });
    const train = item({
      id: 'item_train_exp', kind: 'booking', title: 'Train to Porto', startMin: 660, endMin: 780,
      notes: 'Contact: +351 210 333 444',
      booking: booking({ subtype: 'transport', provider: 'Fictional Rail', reference: 'FR-EXP-1', address: 'Station Fictional' }),
    });
    const items = [train, alt];
    const planB = buildPlanB({ booking: train, days, items, checks: [] });
    const recovery = assembleRecovery({ booking: train, day: day1, dayItems: items, checks: [], planB: planB! });
    expect(recovery?.firstAction).toContain('Instead: Ferry fallback');
    const container = new FakeElement('div');
    mountExpansion(container as unknown as HTMLElement, {
      item: train, planB, recovery, recoveryFirst: true,
    });
    const section = findAll(container, 'SECTION')[0];
    const body = section.children[0];
    expect(body.children[0].className).toBe('expansion__recovery-first-top');
    expect(body.children[0].textContent).toBe(recovery?.firstAction);
    const text = container.textContent;
    expect(text.indexOf('Plan B')).toBeLessThan(text.indexOf('Provider'));
    // Without the flag the first action banner is absent and the
    // ordinary order stands.
    const container2 = new FakeElement('div');
    mountExpansion(container2 as unknown as HTMLElement, { item: train, planB, recovery });
    expect(findAll(container2, 'P').some((p) => p.className === 'expansion__recovery-first-top')).toBe(false);
  });
});

describe('cross review fixes: findings 1, 2, 4, 5, 8', () => {
  it('finding 1: a contaminated local name falls back to no local name', () => {
    const contaminated = item({
      id: 'item_contaminated_local', kind: 'booking', title: 'Hotel A Fictional',
      notes: 'Local name: Hotel A, reference FH-SECRET-42, 120 EUR due',
      startMin: 900, endMin: 960,
      booking: booking({ subtype: 'hotel', reference: 'FH-SECRET-42', address: 'Rua Ficticia 9, Lisboa' }),
    });
    const card = buildDriverCard(contaminated);
    expect(card?.localName).toBeNull();
    expect(card?.displayName).toBe('Hotel A Fictional');
    expect(card?.displayName).not.toContain('FH-SECRET-42');
    expect(card?.displayName).not.toContain('EUR');
    // A clean local name still works.
    expect(buildDriverCard(hotel)?.localName).toBe('Hotel Miradouro do Rio');
    // Money alone also contaminates.
    const moneyOnly = item({
      id: 'item_money_local', kind: 'booking', title: 'Hotel B Fictional',
      notes: 'Local name: Hotel B, 120 EUR due',
      booking: booking({ subtype: 'hotel', address: 'Rua Ficticia 1' }),
    });
    expect(buildDriverCard(moneyOnly)?.localName).toBeNull();
    // Reference alone also contaminates.
    const refOnly = item({
      id: 'item_ref_local', kind: 'booking', title: 'Hotel C Fictional',
      notes: 'Local name: Hotel C FH-SECRET-42',
      booking: booking({ subtype: 'hotel', address: 'Rua Ficticia 2' }),
    });
    expect(buildDriverCard(refOnly)?.localName).toBeNull();
  });

  it('finding 2: red eye LAX to JFK, same UTC date, different local days, is gated', () => {
    const redEye = item({
      id: 'item_redeye', kind: 'booking', title: 'Red eye flight', startMin: 800, endMin: 900,
      booking: booking({
        subtype: 'flight', fromCode: 'LAX', fromCity: 'Los Angeles', toCode: 'JFK', toCity: 'New York City',
        departureUtc: '2027-04-11T04:00:00Z', arrivalUtc: '2027-04-11T09:30:00Z',
        cutoffs: [{ label: 'Check in closes', atISO: '2027-04-11T02:00:00Z' }],
      }),
    });
    expect(defaultBookingNeedsCheck(redEye).map((c) => c.kind)).toContain('arrival-day-derived');
  });

  it('finding 2: HND to CTS, same local day, different UTC dates, is not gated', () => {
    const sameLocal = item({
      id: 'item_hnd_cts', kind: 'booking', title: 'Domestic flight', startMin: 800, endMin: 900,
      booking: booking({
        subtype: 'flight', fromCode: 'HND', fromCity: 'Tokyo', toCode: 'CTS', toCity: 'Sapporo',
        departureUtc: '2027-04-09T23:00:00Z', arrivalUtc: '2027-04-10T00:30:00Z',
        cutoffs: [{ label: 'Check in closes', atISO: '2027-04-09T21:00:00Z' }],
      }),
    });
    expect(defaultBookingNeedsCheck(sameLocal).map((c) => c.kind)).not.toContain('arrival-day-derived');
  });

  it('finding 2: stated arrival date in ordinary format silences the flag', () => {
    const base = item({
      id: 'item_redeye_stated', kind: 'booking', title: 'Red eye flight', startMin: 800, endMin: 900,
      notes: 'Arrives April 11, 2027.',
      booking: booking({
        subtype: 'flight', fromCode: 'LAX', fromCity: 'Los Angeles', toCode: 'JFK', toCity: 'New York City',
        departureUtc: '2027-04-11T04:00:00Z', arrivalUtc: '2027-04-11T09:30:00Z',
        cutoffs: [{ label: 'Check in closes', atISO: '2027-04-11T02:00:00Z' }],
      }),
    });
    expect(defaultBookingNeedsCheck(base).map((c) => c.kind)).not.toContain('arrival-day-derived');
    const dmy = { ...base, id: 'item_redeye_stated2', notes: 'Arrives 11 April 2027.' };
    expect(defaultBookingNeedsCheck(dmy).map((c) => c.kind)).not.toContain('arrival-day-derived');
    const iso = { ...base, id: 'item_redeye_stated3', notes: 'Arrives 2027-04-11.' };
    expect(defaultBookingNeedsCheck(iso).map((c) => c.kind)).not.toContain('arrival-day-derived');
  });

  it('finding 4: a contact value named as a reference is never the phone', () => {
    const refContact = item({
      id: 'item_ref_contact', kind: 'booking', title: 'Stay Fictional',
      notes: 'Contact: reference 12345678 only',
      booking: booking({ subtype: 'hotel', address: 'Rua Ficticia 3' }),
    });
    expect(buildDriverCard(refContact)?.phone).toBeNull();
    // Genuinely phone shaped value in same labeled line after the reference segment is preferred.
    const mixed = item({
      id: 'item_mixed_contact', kind: 'booking', title: 'Stay Fictional 2',
      notes: 'Contact: reference 12345678, +351 210 111 222',
      booking: booking({ subtype: 'hotel', address: 'Rua Ficticia 4' }),
    });
    expect(buildDriverCard(mixed)?.phone).toBe('+351 210 111 222');
    // Ordinary phone still works, unlabeled still rejected.
    expect(buildDriverCard(hotel)?.phone).toBe('+351 210 111 222');
  });

  it('finding 5: interpolated title or city cannot introduce a question mark', () => {
    const qHotel = item({
      id: 'item_q_hotel', kind: 'booking', title: 'Hotel What? Fictional', startMin: 900, endMin: 960,
      booking: booking({ subtype: 'hotel', address: 'Rua Ficticia 9, Lisboa' }),
    });
    expect(buildImperative({ mode: 'go', next: qHotel, needsCheck: [] }).text).not.toContain('?');
    expect(buildImperative({ mode: 'go', next: qHotel, needsCheck: [] }).text).toBe('Go to Hotel What Fictional now. Show this address to the driver.');
    expect(buildImperative({ mode: 'prepare', next: qHotel, needsCheck: [] }).text).not.toContain('?');
    const qFlight = item({
      id: 'item_q_flight', kind: 'booking', title: 'Flight to Porto?', startMin: 800, endMin: 900,
      booking: booking({ subtype: 'flight', fromCode: 'LIS', toCode: 'OPO', toCity: 'Porto?' }),
    });
    expect(buildImperative({ mode: 'go', next: qFlight, needsCheck: [] }).text).not.toContain('?');
    expect(buildImperative({ mode: 'prepare', next: qFlight, needsCheck: [] }).text).not.toContain('?');
    const view = buildNowView({ trip, days, items: [qHotel], now: at(14, 0), leaveByMin: 800 });
    expect(view.imperative).not.toContain('?');
  });

  it('finding 8: under recoveryFirst the first action renders only once, at the top', () => {
    const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
    g.HTMLButtonElement = FakeElement;
    g.HTMLAnchorElement = FakeElement;
    (globalThis as { document?: { activeElement?: unknown } }).document!.activeElement = null;
    const alt = item({
      id: 'item_alt_exp8', kind: 'bench', title: 'Ferry fallback',
      booking: booking({ subtype: 'transport', provider: 'Fictional Ferries' }),
    });
    const train = item({
      id: 'item_train_exp8', kind: 'booking', title: 'Train to Porto', startMin: 660, endMin: 780,
      notes: 'Contact: +351 210 333 444',
      booking: booking({ subtype: 'transport', provider: 'Fictional Rail', reference: 'FR-EXP-8', address: 'Station Fictional' }),
    });
    const items = [train, alt];
    const planB = buildPlanB({ booking: train, days, items, checks: [] });
    const recovery = assembleRecovery({ booking: train, day: day1, dayItems: items, checks: [], planB: planB! });
    const firstAction = recovery?.firstAction as string;
    expect(firstAction).toContain('Instead: Ferry fallback');
    const container = new FakeElement('div');
    mountExpansion(container as unknown as HTMLElement, {
      item: train, planB, recovery, recoveryFirst: true,
    });
    const occurrences = container.textContent.split(firstAction).length - 1;
    expect(occurrences).toBe(1);
    expect(findAll(container, 'P').filter((p) => p.className === 'expansion__recovery-first')).toHaveLength(0);
    expect(findAll(container, 'P').filter((p) => p.className === 'expansion__recovery-first-top')).toHaveLength(1);
  });
});
