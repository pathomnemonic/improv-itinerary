import { beforeAll, describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import type { VaultDocument, VaultService } from '../src/services/vault';
import {
  bookingForDocument,
  isTicketDocument,
  nonTicketDocuments,
  walletEntries,
} from '../src/ui/wallet';
import { mount as mountVault } from '../src/ui/vault';
import { WALLET_STRINGS } from '../src/ui/wallet';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Wallet grouping: ticket type documents (boarding passes, event
// tickets, QR and barcode documents) group by their booking; every
// other document stays in the ordinary Documents list. All names and
// references here are fictional.

beforeAll(() => {
  installFakeDocument();
});

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Flight to Fictional City',
    notes: '',
    startMin: 600,
    endMin: 700,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: {
      subtype: 'flight',
      provider: 'Test Air',
      reference: 'FAKE01',
      address: '',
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

function makeDoc(overrides: Partial<VaultDocument> = {}): VaultDocument {
  return {
    id: 'doc_1',
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    linkedItemId: null,
    name: 'Boarding pass.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 1024,
    createdBy: 'user_1',
    createdAtISO: '2026-11-02T00:00:00Z',
    ...overrides,
  };
}

function makeDay(overrides: Partial<Day> = {}): Day {
  return {
    id: 'day_1',
    tripId: 'trip_1',
    date: '2027-02-01',
    title: '',
    note: '',
    ...overrides,
  };
}

const flight = makeItem({ id: 'item_flight', title: 'TA100 to Fictional City' });
const concert = makeItem({
  id: 'item_event',
  dayId: 'day_2',
  title: 'Fictional Quartet concert',
  booking: {
    subtype: 'other',
    provider: 'Fictional Hall',
    reference: 'FAKE02',
    address: '',
    cutoffs: [],
  },
});
const anchor = makeItem({ id: 'item_anchor', kind: 'anchor', booking: null, title: 'Old town walk' });
const items = [flight, concert, anchor];
const days = [makeDay(), makeDay({ id: 'day_2', date: '2027-02-02' })];

describe('wallet grouping', () => {
  it('a document linked to a booking is a ticket for that booking', () => {
    const doc = makeDoc({ linkedItemId: 'item_flight' });
    expect(isTicketDocument(doc, items)).toBe(true);
    expect(bookingForDocument(doc, items)?.id).toBe('item_flight');
  });

  it('falls back to itemId for documents stored before linkedItemId existed', () => {
    const doc = makeDoc({ linkedItemId: null, itemId: 'item_event', name: 'concert.pdf' });
    expect(isTicketDocument(doc, items)).toBe(true);
    expect(bookingForDocument(doc, items)?.id).toBe('item_event');
  });

  it('an unlinked document with a ticket name is a ticket with no booking', () => {
    const doc = makeDoc({ name: 'Train QR code.png' });
    expect(isTicketDocument(doc, items)).toBe(true);
    expect(bookingForDocument(doc, items)).toBeNull();
  });

  it('passport copies, insurance and receipts are not tickets', () => {
    for (const name of ['Passport copy.pdf', 'Travel insurance policy.pdf', 'Hotel receipt.pdf']) {
      expect(isTicketDocument(makeDoc({ name }), items), name).toBe(false);
    }
  });

  it('a receipt linked to a booking is not a ticket and stays in Documents', () => {
    const doc = makeDoc({ id: 'doc_receipt_linked', linkedItemId: 'item_flight', name: 'Flight receipt.pdf' });
    expect(bookingForDocument(doc, items)?.id).toBe('item_flight');
    expect(isTicketDocument(doc, items)).toBe(false);
    expect(walletEntries([doc], items, days)).toEqual([]);
    expect(nonTicketDocuments([doc], items).map((d) => d.id)).toEqual(['doc_receipt_linked']);
  });

  it('a passport copy linked to a booking is not a ticket and stays in Documents', () => {
    const doc = makeDoc({ id: 'doc_passport_linked', linkedItemId: 'item_flight', name: 'Passport copy.pdf' });
    expect(bookingForDocument(doc, items)?.id).toBe('item_flight');
    expect(isTicketDocument(doc, items)).toBe(false);
    expect(walletEntries([doc], items, days)).toEqual([]);
    expect(nonTicketDocuments([doc], items).map((d) => d.id)).toEqual(['doc_passport_linked']);
    // The itemId fallback path is guarded the same way.
    const legacy = makeDoc({ id: 'doc_passport_legacy', linkedItemId: null, itemId: 'item_event', name: 'Passport scan.pdf' });
    expect(isTicketDocument(legacy, items)).toBe(false);
  });

  it('a document linked to a non booking item is not a ticket, even with a ticket name', () => {
    const doc = makeDoc({ linkedItemId: 'item_anchor', name: 'Walk ticket.pdf' });
    expect(isTicketDocument(doc, items)).toBe(false);
    expect(bookingForDocument(doc, items)).toBeNull();
  });

  it('orders entries by the booking day, linked before unlinked', () => {
    const docs = [
      makeDoc({ id: 'doc_unlinked', name: 'Loose boarding pass.pdf', createdAtISO: '2026-11-02T00:00:00Z' }),
      makeDoc({ id: 'doc_event', linkedItemId: 'item_event', name: 'Concert ticket.pdf', createdAtISO: '2026-11-03T00:00:00Z' }),
      makeDoc({ id: 'doc_flight', linkedItemId: 'item_flight', name: 'Boarding pass.pdf', createdAtISO: '2026-11-04T00:00:00Z' }),
      makeDoc({ id: 'doc_passport', name: 'Passport copy.pdf', createdAtISO: '2026-11-05T00:00:00Z' }),
    ];
    const entries = walletEntries(docs, items, days);
    expect(entries.map((e) => e.doc.id)).toEqual(['doc_flight', 'doc_event', 'doc_unlinked']);
    expect(entries.map((e) => e.item?.id ?? null)).toEqual(['item_flight', 'item_event', null]);
    expect(nonTicketDocuments(docs, items).map((d) => d.id)).toEqual(['doc_passport']);
  });

  // --- dangling link tests (fix/wallet-dangling-link-ticket) ---

  it('a boarding pass whose linked booking was deleted is still a ticket by name', () => {
    // linkedItemId points to an item that no longer exists in the list.
    const doc = makeDoc({ id: 'doc_dangling_bp', linkedItemId: 'item_deleted', name: 'Boarding pass.pdf' });
    expect(isTicketDocument(doc, items)).toBe(true);
    // The dangling link resolves to no booking.
    expect(bookingForDocument(doc, items)).toBeNull();
  });

  it('a dangling-linked document with a ticket name appears in the wallet as unlinked', () => {
    const doc = makeDoc({ id: 'doc_dangling_ticket', linkedItemId: 'item_deleted', name: 'E-ticket confirmation.pdf' });
    expect(isTicketDocument(doc, items)).toBe(true);
    const entries = walletEntries([doc], items, days);
    expect(entries).toHaveLength(1);
    expect(entries[0].doc.id).toBe('doc_dangling_ticket');
    expect(entries[0].item).toBeNull();
  });

  it('a dangling-linked document without a ticket name is not a ticket', () => {
    // The link is dangling, and the name does not match a ticket pattern.
    const doc = makeDoc({ id: 'doc_dangling_generic', linkedItemId: 'item_deleted', name: 'Itinerary notes.pdf' });
    expect(isTicketDocument(doc, items)).toBe(false);
    expect(nonTicketDocuments([doc], items).map((d) => d.id)).toEqual(['doc_dangling_generic']);
  });

  it('a dangling-linked receipt is not a ticket (non ticket name guard still applies)', () => {
    const doc = makeDoc({ id: 'doc_dangling_receipt', linkedItemId: 'item_deleted', name: 'Hotel receipt.pdf' });
    expect(isTicketDocument(doc, items)).toBe(false);
  });

  it('a dangling-linked passport copy is not a ticket', () => {
    const doc = makeDoc({ id: 'doc_dangling_passport', linkedItemId: 'item_deleted', name: 'Passport copy.pdf' });
    expect(isTicketDocument(doc, items)).toBe(false);
  });

  it('a dangling itemId fallback is treated the same as a dangling linkedItemId', () => {
    // linkedItemId is null, itemId points to a deleted item.
    const doc = makeDoc({ id: 'doc_dangling_legacy', linkedItemId: null, itemId: 'item_deleted', name: 'QR code.png' });
    expect(isTicketDocument(doc, items)).toBe(true);
    expect(bookingForDocument(doc, items)).toBeNull();
  });

  it('dangling links mix correctly with linked and unlinked entries in wallet ordering', () => {
    const docs = [
      makeDoc({ id: 'doc_dangling', linkedItemId: 'item_deleted', name: 'Boarding pass.pdf', createdAtISO: '2026-11-01T00:00:00Z' }),
      makeDoc({ id: 'doc_unlinked', name: 'Loose barcode scan.png', createdAtISO: '2026-11-02T00:00:00Z' }),
      makeDoc({ id: 'doc_linked', linkedItemId: 'item_flight', name: 'Flight boarding pass.pdf', createdAtISO: '2026-11-03T00:00:00Z' }),
      makeDoc({ id: 'doc_dangling_noname', linkedItemId: 'item_deleted', name: 'Random notes.pdf', createdAtISO: '2026-11-04T00:00:00Z' }),
    ];
    const entries = walletEntries(docs, items, days);
    // doc_linked is linked to a booking → first (linked before unlinked).
    // doc_dangling and doc_unlinked are both unlinked (no booking) → sorted by createdAtISO.
    // doc_dangling_noname has no ticket name → not in the wallet at all.
    expect(entries.map((e) => e.doc.id)).toEqual(['doc_linked', 'doc_dangling', 'doc_unlinked']);
    expect(entries.map((e) => e.item?.id ?? null)).toEqual(['item_flight', null, null]);
    expect(nonTicketDocuments(docs, items).map((d) => d.id)).toEqual(['doc_dangling_noname']);
  });

  it('without days, bookings sort by item order not start time', () => {
    // concert has a later position in items than flight, but give it
    // an earlier startMin so the old (buggy) comparator would have
    // moved it ahead of flight.
    const earlyStart = makeItem({
      id: 'item_event',
      dayId: 'day_2',
      startMin: 100,
      title: 'Early start event',
      booking: {
        subtype: 'other',
        provider: 'Fictional Hall',
        reference: 'FAKE02',
        address: '',
        cutoffs: [],
      },
    });
    const localItems = [flight, earlyStart, anchor];
    const docs = [
      makeDoc({ id: 'doc_event', linkedItemId: 'item_event', name: 'Event ticket.pdf' }),
      makeDoc({ id: 'doc_flight', linkedItemId: 'item_flight', name: 'Boarding pass.pdf' }),
    ];
    // No days passed: bookings must sort by item order (flight first,
    // then earlyStart), not by startMin.
    const entries = walletEntries(docs, localItems);
    expect(entries.map((e) => e.doc.id)).toEqual(['doc_flight', 'doc_event']);
  });

  it('with days, bookings on the same day sort by start time then item order', () => {
    // Both bookings on the same day, but concert has an earlier start.
    const sameDayConcert = makeItem({
      id: 'item_event',
      dayId: 'day_1',
      startMin: 400,
      title: 'Fictional Quartet concert',
      booking: {
        subtype: 'other',
        provider: 'Fictional Hall',
        reference: 'FAKE02',
        address: '',
        cutoffs: [],
      },
    });
    const localItems = [flight, sameDayConcert, anchor];
    const docs = [
      makeDoc({ id: 'doc_flight', linkedItemId: 'item_flight', name: 'Boarding pass.pdf' }),
      makeDoc({ id: 'doc_event', linkedItemId: 'item_event', name: 'Concert ticket.pdf' }),
    ];
    const entries = walletEntries(docs, localItems, days);
    // Same day, concert startMin 400 < flight startMin 600, so concert first.
    expect(entries.map((e) => e.doc.id)).toEqual(['doc_event', 'doc_flight']);
  });

  it('unlinked tickets preserve incoming document order', () => {
    // Three unlinked tickets: the old comparator would re-sort by
    // createdAtISO then name; verify that document order wins.
    const docs = [
      makeDoc({ id: 'doc_c', name: 'C barcode.pdf', createdAtISO: '2026-11-05T00:00:00Z' }),
      makeDoc({ id: 'doc_a', name: 'A boarding pass.pdf', createdAtISO: '2026-11-01T00:00:00Z' }),
      makeDoc({ id: 'doc_b', name: 'B ticket.pdf', createdAtISO: '2026-11-03T00:00:00Z' }),
    ];
    const entries = walletEntries(docs, items, days);
    // All unlinked, so they must come out in input order: C, A, B.
    expect(entries.map((e) => e.doc.id)).toEqual(['doc_c', 'doc_a', 'doc_b']);
  });

  it('linked tickets for the same booking preserve incoming document order', () => {
    // Two documents linked to the same booking: the tiebreak must be
    // document order (the position in the input array), not
    // createdAtISO or name.
    const docs = [
      makeDoc({ id: 'doc_second', linkedItemId: 'item_flight', name: 'Z pass.pdf', createdAtISO: '2026-11-05T00:00:00Z' }),
      makeDoc({ id: 'doc_first', linkedItemId: 'item_flight', name: 'A pass.pdf', createdAtISO: '2026-11-01T00:00:00Z' }),
    ];
    const entries = walletEntries(docs, items, days);
    // Same booking, so the tiebreak is document order: doc_second
    // came first in the input array.
    expect(entries.map((e) => e.doc.id)).toEqual(['doc_second', 'doc_first']);
  });
});

describe('vault view wallet section', () => {
  function stubVault(docs: VaultDocument[]): VaultService {
    return {
      attach: async () => docs[0],
      list: async () => docs,
      open: async () => new Blob(['x'], { type: 'application/pdf' }),
      delete: async () => undefined,
      linkDocumentToItem: async () => docs[0],
      documentForItem: async () => null,
      storageStatus: async () => ({
        supported: false,
        persisted: false,
        persistRequested: false,
        usageBytes: null,
        quotaBytes: null,
      }),
    };
  }

  it('renders tickets in the wallet with the ticket view as primary action, and keeps non tickets in the list', async () => {
    const docs = [
      makeDoc({ id: 'doc_flight', linkedItemId: 'item_flight', name: 'Boarding pass.pdf' }),
      makeDoc({ id: 'doc_passport', name: 'Passport copy.pdf', createdAtISO: '2026-11-03T00:00:00Z' }),
    ];
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stubVault(docs), 'trip_1', {
      createdBy: 'user_1',
      walletItems: items,
      walletDays: days,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(container.textContent).toContain('My tickets');
    const links = findAll(container, 'a');
    const ticketLinks = links.filter((a) => a.className.split(/\s+/).includes('vault-wallet-open'));
    expect(ticketLinks).toHaveLength(1);
    expect(ticketLinks[0].getAttribute('href')).toBe('#/trip/trip_1/ticket/item_flight');
    // A flight booking's pass action names the boarding pass itself.
    expect(ticketLinks[0].textContent).toBe('View boarding pass');
    // The passport copy is not in the wallet; it stays a plain row.
    expect(container.textContent).toContain('Passport copy.pdf');
    const walletRows = findAll(container, 'li').filter((li) =>
      li.className.split(/\s+/).includes('vault-wallet-row'),
    );
    expect(walletRows).toHaveLength(1);
    expect(walletRows[0].textContent).toContain('TA100 to Fictional City');
    view.destroy();
  });

  it('labels a non flight pass View ticket, and the raw document action Open document', async () => {
    const docs = [
      makeDoc({ id: 'doc_event', linkedItemId: 'item_event', name: 'Concert ticket.pdf' }),
    ];
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stubVault(docs), 'trip_1', {
      createdBy: 'user_1',
      walletItems: items,
      walletDays: days,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const ticketLinks = findAll(container, 'a').filter((a) =>
      a.className.split(/\s+/).includes('vault-wallet-open'),
    );
    expect(ticketLinks).toHaveLength(1);
    expect(ticketLinks[0].getAttribute('href')).toBe('#/trip/trip_1/ticket/item_event');
    expect(ticketLinks[0].textContent).toBe('View ticket');
    const buttonTexts = findAll(container, 'button').map((b) => b.textContent);
    expect(buttonTexts).toContain('Open document');
    expect(buttonTexts).not.toContain('Open');
    view.destroy();
  });

  it('shows the wallet empty state when the trip has documents but no tickets yet', async () => {
    const docs = [makeDoc({ id: 'doc_passport', name: 'Passport copy.pdf' })];
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stubVault(docs), 'trip_1', {
      createdBy: 'user_1',
      walletItems: items,
      walletDays: days,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container.textContent).toContain(WALLET_STRINGS.heading);
    expect(container.textContent).toContain(WALLET_STRINGS.empty);
    const walletRows = findAll(container, 'li').filter((li) =>
      li.className.split(/\s+/).includes('vault-wallet-row'),
    );
    expect(walletRows).toHaveLength(0);
    // The stub reports storage unsupported, so the persistence line
    // shows its unavailable wording and carries its state class.
    expect(container.textContent).toContain('Offline status unavailable');
    const status = findAll(container, 'span').filter((s) =>
      s.className.split(/\s+/).includes('vault-status'),
    );
    expect(status).toHaveLength(1);
    expect(status[0].className.split(/\s+/)).toContain('is-unavailable');
    view.destroy();
  });

  it('without wallet items the view is the plain document list', async () => {
    const docs = [makeDoc({ id: 'doc_flight', linkedItemId: 'item_flight' })];
    const container = new FakeElement('div');
    const view = mountVault(container as unknown as HTMLElement, stubVault(docs), 'trip_1', {
      createdBy: 'user_1',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container.textContent).not.toContain('My tickets');
    expect(container.textContent).toContain('Boarding pass.pdf');
    view.destroy();
  });
});
