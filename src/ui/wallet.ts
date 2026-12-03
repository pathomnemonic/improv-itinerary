// Ticket wallet grouping: which vault documents are tickets, and which
// booking each one belongs to. Pure logic, no DOM, so the vault view
// (vault.ts) stays a thin renderer over it and the grouping is unit
// tested on its own.
//
// What counts as a ticket (UI-SPEC.md, "Tickets live inside the app"):
// boarding passes, event tickets, and any QR or barcode document. A
// document is a ticket when either:
//   - it is linked to a booking item (explicit linkedItemId, or the
//     itemId fallback for documents stored before linkedItemId
//     existed, the same resolution documentForItem uses), or
//   - its name says it is one (boarding pass, ticket, e ticket, pass,
//     QR, barcode), for documents attached with no item at all.
// A document linked to a non booking item, or whose name is a passport
// copy, an insurance policy, or a receipt, is not a ticket and stays
// in the ordinary Documents list. The non ticket name guard applies
// first, even when the document is linked to a booking.
//
// A dangling link (linkedItemId set, but the item no longer exists in
// the list) is treated as unlinked: the document's name decides
// whether it is a ticket. This covers items deleted after a document
// was attached; nothing in the app clears linkedItemId when an item
// is removed.

import type { Day, Item } from '../core/types';
import type { VaultDocument } from '../services/vault';

export const WALLET_STRINGS = {
  heading: 'My tickets',
  openTicket: 'View ticket',
  openBoardingPass: 'View boarding pass',
  noBooking: 'Not linked to a booking yet',
  empty: 'No tickets yet. Boarding passes and event tickets land here.',
} as const;

/** The item a document is attached to, explicit link first. */
export function linkedItemIdFor(doc: VaultDocument): string | null {
  return doc.linkedItemId ?? doc.itemId ?? null;
}

const TICKET_NAME_RE = /\b(boarding|ticket|e[-\s]?ticket|pass|qr|barcode)\b/i;

/** True when the document's own name calls it a ticket type document. */
export function hasTicketName(doc: VaultDocument): boolean {
  return TICKET_NAME_RE.test(doc.name);
}

const NON_TICKET_NAME_RE = /\b(passport|insurance|receipt)\b/i;

/**
 * True when the document's own name says it is not a ticket: a
 * passport copy, an insurance policy, or a receipt. This guard runs
 * before the booking link rule, so such a document linked to a
 * booking stays in Documents instead of vanishing into the wallet.
 */
export function hasNonTicketName(doc: VaultDocument): boolean {
  return NON_TICKET_NAME_RE.test(doc.name);
}

export interface WalletEntry {
  doc: VaultDocument;
  /** The booking this ticket belongs to; null when unlinked. */
  item: Item | null;
}

function itemsById(items: readonly Item[]): Map<string, Item> {
  return new Map(items.map((i) => [i.id, i]));
}

/**
 * The booking a document belongs to, or null: the linked item when it
 * is a booking on this trip. A link to a non booking item, or to an
 * item that is not in the list, resolves to no booking.
 */
export function bookingForDocument(
  doc: VaultDocument,
  items: readonly Item[],
): Item | null {
  const linkedId = linkedItemIdFor(doc);
  if (!linkedId) return null;
  const item = itemsById(items).get(linkedId) ?? null;
  return item && item.kind === 'booking' ? item : null;
}

/**
 * The resolved item for a document's link, or undefined when the link
 * id does not match any item in the list (dangling link). Returns null
 * when the document has no link id at all.
 */
function resolvedLinkedItem(
  doc: VaultDocument,
  items: readonly Item[],
): Item | null | undefined {
  const linkedId = linkedItemIdFor(doc);
  if (!linkedId) return null;
  return itemsById(items).get(linkedId) ?? undefined;
}

/** True when the document is a ticket type document for this trip. */
export function isTicketDocument(
  doc: VaultDocument,
  items: readonly Item[],
): boolean {
  // Non ticket names win over every other rule, including a booking
  // link: a receipt or passport scan attached to a booking is that
  // booking's paperwork, not its ticket.
  if (hasNonTicketName(doc)) return false;
  if (bookingForDocument(doc, items)) return true;
  // Resolve the link to distinguish three states:
  //   - null:      no link id at all → unlinked, name decides
  //   - undefined: link id present but item gone (dangling) → treat
  //                as unlinked, name decides
  //   - Item:      link resolves to a non booking item → paperwork,
  //                not a ticket
  const resolved = resolvedLinkedItem(doc, items);
  if (resolved !== null && resolved !== undefined) {
    // The link points to an existing non booking item (booking case
    // was already handled above). This is that item's paperwork.
    return false;
  }
  // Either no link or a dangling link: the document's name decides.
  return hasTicketName(doc);
}

/**
 * Every ticket in the vault, grouped for the wallet view: tickets with
 * a booking first, in trip order (the booking's day date, then its
 * start time, then document order), then unlinked tickets in document
 * order. Days are optional; without them bookings sort by their item
 * order within the items list.
 */
export function walletEntries(
  docs: readonly VaultDocument[],
  items: readonly Item[],
  days: readonly Day[] = [],
): WalletEntry[] {
  const dayDate = new Map(days.map((d) => [d.id, d.date]));
  const itemIndex = new Map(items.map((i, idx) => [i.id, idx]));
  const haveDays = days.length > 0;
  // docIndex is a sort only decoration (the document's position in
  // the incoming list); it is stripped before the entries return.
  const entries: (WalletEntry & { docIndex: number })[] = docs
    .filter((doc) => isTicketDocument(doc, items))
    .map((doc, docIndex) => ({ doc, item: bookingForDocument(doc, items), docIndex }));
  return entries.sort((a, b) => {
    if (a.item && b.item) {
      if (haveDays) {
        const dateA = dayDate.get(a.item.dayId) ?? '';
        const dateB = dayDate.get(b.item.dayId) ?? '';
        if (dateA !== dateB) return dateA < dateB ? -1 : 1;
        const startA = a.item.startMin ?? Number.MAX_SAFE_INTEGER;
        const startB = b.item.startMin ?? Number.MAX_SAFE_INTEGER;
        if (startA !== startB) return startA - startB;
      }
      const idxA = itemIndex.get(a.item.id) ?? 0;
      const idxB = itemIndex.get(b.item.id) ?? 0;
      if (idxA !== idxB) return idxA - idxB;
    } else if (a.item) {
      return -1;
    } else if (b.item) {
      return 1;
    }
    return a.docIndex - b.docIndex;
  }).map(({ doc, item }) => ({ doc, item }));
}

/** The documents that are not tickets: the ordinary Documents list. */
export function nonTicketDocuments(
  docs: readonly VaultDocument[],
  items: readonly Item[],
): VaultDocument[] {
  return docs.filter((doc) => !isTicketDocument(doc, items));
}
