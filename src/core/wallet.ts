// Ticket wallet core: which bookings qualify for the wallet stack, in what
// order, and how each pass is worded. Pure logic, no DOM, no vault access.
//
// A booking qualifies when it is still ahead of the traveler (not past, not
// done or dropped) and has at least one ticket document in the vault. The
// stack lists soonest first. This module reads ticket documents only through
// the structural WalletDocument shape (a subset of the vault's metadata), so
// it never touches bytes, and it builds nothing that leaves the device: the
// share sanitizer and the export editions never import this module.
//
// Times here are the trip's own local wall clock: a day's date plus the
// item's minutes after local midnight, compared with the caller's "now" in
// that same frame. No timezone conversion happens in this module.

import type { Day, Item } from './types';
import { dateLabel, daysBetween, minutesToLabel } from './time';

/** The vault metadata fields the wallet reads. VaultDocument satisfies it. */
export interface WalletDocument {
  id: string;
  name: string;
  mimeType: string;
  itemId: string | null;
  linkedItemId?: string | null;
  createdAtISO: string;
}

/** The traveler's local "now" in the trip's frame. */
export interface WalletNow {
  date: string; // ISO date
  minutes: number; // minutes after local midnight
}

export type PassMedia = 'image' | 'pdf' | 'other';

export interface WalletPass {
  item: Item;
  day: Day;
  /** Ticket documents for this booking, oldest first; the first is shown. */
  docs: WalletDocument[];
  /** Short type word: Flight, Stay, Tour, Transport, Booking. */
  kindLabel: string;
  title: string;
  /** "Today, 10:40 AM", "Tomorrow", "Sat, May 15, 6:05 PM". */
  whenLabel: string;
  /** The booking reference, or null when the booking has none. */
  reference: string | null;
  /** Sort key: date plus zero padded start minutes. */
  sortKey: string;
}

export const WALLET_CORE_STRINGS = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  kinds: {
    flight: 'Flight',
    hotel: 'Stay',
    tour: 'Tour',
    transport: 'Transport',
    other: 'Booking',
  },
} as const;

// A document whose own name says it is paperwork, not a ticket. The same
// guard the Documents list uses, so a passport scan linked to a booking
// never lands in the wallet.
const NON_TICKET_NAME_RE = /\b(passport|insurance|receipt)\b/i;

// How long after its start a booking with no end time stays in the wallet.
// A boarding pass is still wanted at the gate, and a check in pass at the
// desk, for a while after the clock passes the printed time.
export const WALLET_GRACE_MIN = 90;

export function walletKindLabel(item: Item): string {
  const subtype = item.booking?.subtype ?? 'other';
  return WALLET_CORE_STRINGS.kinds[subtype] ?? WALLET_CORE_STRINGS.kinds.other;
}

/** True for a document that can be a ticket (not a passport, policy, receipt). */
export function isWalletDocument(doc: WalletDocument): boolean {
  return !NON_TICKET_NAME_RE.test(doc.name);
}

/** What the viewer can show of a stored file. */
export function passMedia(mimeType: string): PassMedia {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/') && mime !== 'image/svg+xml') return 'image';
  if (mime === 'application/pdf') return 'pdf';
  return 'other';
}

function pad(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

function sortKeyFor(day: Day, item: Item): string {
  // An untimed booking (a stay with no clock time) sorts to the start of its
  // day: it is "that day" rather than a moment.
  const start = item.startMin ?? 0;
  return day.date + 'T' + String(Math.max(0, start)).padStart(5, '0');
}

/** The last minute of the item on its own day's clock, for the "past" test. */
function lastMinuteOf(item: Item): number {
  if (item.endMin !== null) return item.endMin;
  if (item.startMin !== null) return item.startMin + WALLET_GRACE_MIN;
  return 24 * 60 - 1; // untimed: good until the day ends
}

/** True while the booking is still ahead of, or happening at, `now`. */
export function isUpcoming(item: Item, day: Day, now: WalletNow): boolean {
  if (item.status !== 'planned') return false;
  if (day.date > now.date) return true;
  if (day.date < now.date) return false;
  return lastMinuteOf(item) >= now.minutes;
}

/** True once a timed booking has started today and is still good: the pass is being used, its stub is torn. */
export function passUnderway(item: Item, day: Day, now: WalletNow): boolean {
  return item.status === 'planned' && day.date === now.date && item.startMin !== null && item.startMin <= now.minutes;
}

/** "Today, 10:40 AM", "Tomorrow, 6:05 PM", "Sat, May 15" when untimed. */
export function passWhenLabel(item: Item, day: Day, now: WalletNow): string {
  const gap = daysBetween(now.date, day.date);
  const dayWord =
    gap === 0
      ? WALLET_CORE_STRINGS.today
      : gap === 1
        ? WALLET_CORE_STRINGS.tomorrow
        : dateLabel(day.date);
  return item.startMin === null ? dayWord : dayWord + ', ' + minutesToLabel(item.startMin);
}

function nonEmpty(text: string | undefined | null): string | null {
  const t = (text ?? '').trim();
  return t === '' ? null : t;
}

/** The booking a document is the ticket for: explicit link first, itemId next. */
export function walletDocumentItemId(doc: WalletDocument): string | null {
  return doc.linkedItemId ?? doc.itemId ?? null;
}

/**
 * The wallet stack: upcoming bookings with ticket documents, soonest first.
 * Ties on time break by the booking's sort order, then its id, so the order
 * never shifts between renders.
 */
export function buildWallet(
  docs: readonly WalletDocument[],
  items: readonly Item[],
  days: readonly Day[],
  now: WalletNow,
): WalletPass[] {
  const dayById = new Map(days.map((d) => [d.id, d]));
  const itemById = new Map(items.map((i) => [i.id, i]));
  const byItem = new Map<string, WalletDocument[]>();
  for (const doc of docs) {
    if (!isWalletDocument(doc)) continue;
    const id = walletDocumentItemId(doc);
    if (!id) continue;
    const list = byItem.get(id);
    if (list) list.push(doc);
    else byItem.set(id, [doc]);
  }
  const passes: WalletPass[] = [];
  for (const [itemId, itemDocs] of byItem) {
    const item = itemById.get(itemId);
    if (!item || item.kind !== 'booking') continue;
    const day = dayById.get(item.dayId);
    if (!day) continue;
    if (!isUpcoming(item, day, now)) continue;
    passes.push({
      item,
      day,
      docs: [...itemDocs].sort(
        (a, b) =>
          (a.createdAtISO < b.createdAtISO ? -1 : a.createdAtISO > b.createdAtISO ? 1 : 0) ||
          (a.id < b.id ? -1 : 1),
      ),
      kindLabel: walletKindLabel(item),
      title: item.title,
      whenLabel: passWhenLabel(item, day, now),
      reference: nonEmpty(item.booking?.reference),
      sortKey: sortKeyFor(day, item),
    });
  }
  return passes.sort(
    (a, b) =>
      (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0) ||
      a.item.sortOrder - b.item.sortOrder ||
      (a.item.id < b.item.id ? -1 : 1),
  );
}

/** The item ids that have a wallet pass: used to gate "Open in wallet". */
export function walletItemIds(
  docs: readonly WalletDocument[],
  items: readonly Item[],
  days: readonly Day[],
  now: WalletNow,
): Set<string> {
  return new Set(buildWallet(docs, items, days, now).map((p) => p.item.id));
}

/** The pass for an item id, or null. */
export function passForItem(passes: readonly WalletPass[], itemId: string): WalletPass | null {
  return passes.find((p) => p.item.id === itemId) ?? null;
}

/** "Showing 1 of 2" label for a booking with several ticket documents. */
export function docPositionLabel(index: number, total: number): string {
  return 'Ticket ' + (index + 1) + ' of ' + total;
}

/** The local wall clock now, as the wallet's frame. */
export function walletNowFrom(date: Date): WalletNow {
  return {
    date: date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()),
    minutes: date.getHours() * 60 + date.getMinutes(),
  };
}
