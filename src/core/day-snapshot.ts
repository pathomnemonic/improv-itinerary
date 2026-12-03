// Single day and single block snapshots for share links (push and
// share build, Dec 2, 2026; settled plan section 2.1).
//
// A snapshot is a frozen, sanitized slice of one trip day, small
// enough to ride in the payload_ref of a foundation share_links row
// (kind 'day_snapshot'), so no new app table exists for it: the
// foundation row carries the unguessable token, the expiry, and the
// revocation, and this JSON is the content the token resolves to.
//
// Sanitizing is not re invented here. sanitizeTripForShare builds the
// payload field by field from an explicit allowlist (booking
// references, costs, contact details, and private items never cross),
// and assertShareSafe re scans the result and fails closed. A
// snapshot runs both, exactly like the editions do, then keeps only
// the one day (or the one block) asked for. Vault documents live in a
// separate service and are never itinerary items, so nothing from the
// vault can appear here by construction; the allowlist is the second
// lock on that door.

import { assertShareSafe, isRealIsoDate, sanitizeTripForShare, type ShareItem } from './share';
import { minutesToLabel } from './time';
import type { Day, Item, Trip } from './types';

export interface DaySnapshotItem {
  readonly kind: ShareItem['kind'];
  readonly title: string;
  readonly startMin: number | null;
  readonly endMin: number | null;
  readonly fromCity: string | null;
  readonly toCity: string | null;
}

export interface DaySnapshot {
  readonly v: 1;
  readonly kind: 'day_snapshot';
  /** The shared day's ISO date. */
  readonly date: string;
  /** True when the snapshot is a single block, not the whole day. */
  readonly singleBlock: boolean;
  readonly items: readonly DaySnapshotItem[];
}

function snapshotFrom(
  trip: Trip,
  days: Day[],
  items: Item[],
  pick: (day: { date: string; items: readonly ShareItem[] }) => { date: string; items: readonly ShareItem[]; singleBlock: boolean } | null,
): DaySnapshot | null {
  const share = sanitizeTripForShare(trip, days, items);
  // Fail closed on the whole sanitized trip, as the editions do: a
  // leak anywhere in the allowlist blocks the snapshot too.
  assertShareSafe(share);
  for (const day of share.days) {
    const picked = pick(day);
    if (picked) {
      return Object.freeze({
        v: 1 as const,
        kind: 'day_snapshot' as const,
        date: picked.date,
        singleBlock: picked.singleBlock,
        items: Object.freeze(
          picked.items.map((item) =>
            Object.freeze({
              kind: item.kind,
              title: item.title,
              startMin: item.startMin,
              endMin: item.endMin,
              fromCity: item.fromCity,
              toCity: item.toCity,
            }),
          ),
        ),
      });
    }
  }
  return null;
}

/** The whole of one day, or null when the trip has no such day. */
export function buildDaySnapshot(trip: Trip, days: Day[], items: Item[], dateIso: string): DaySnapshot | null {
  if (!isRealIsoDate(dateIso)) return null;
  return snapshotFrom(trip, days, items, (day) =>
    day.date === dateIso ? { date: day.date, items: day.items, singleBlock: false } : null,
  );
}

/**
 * One block (one itinerary item) on its day, or null when the item is
 * not shareable (private, dropped, branched, or missing). The item is
 * matched on the source records, then located in the sanitized day by
 * position among the day's shareable items with the same title and
 * times; when the match is not unique the snapshot refuses rather
 * than guessing.
 */
export function buildBlockSnapshot(trip: Trip, days: Day[], items: Item[], itemId: string): DaySnapshot | null {
  const source = items.find((i) => i.id === itemId);
  if (!source) return null;
  const day = days.find((d) => d.id === source.dayId);
  if (!day) return null;
  return snapshotFrom(trip, days, items, (shareDay) => {
    if (shareDay.date !== day.date) return null;
    const matches = shareDay.items.filter(
      (si) => si.title === source.title.trim().slice(0, 200) && si.startMin === source.startMin && si.endMin === source.endMin,
    );
    if (matches.length !== 1) return null;
    return { date: shareDay.date, items: matches, singleBlock: true };
  });
}

export function serializeDaySnapshot(snapshot: DaySnapshot): string {
  return JSON.stringify(snapshot);
}

const ITEM_KEYS: readonly string[] = ['kind', 'title', 'startMin', 'endMin', 'fromCity', 'toCity'];
const SNAPSHOT_KEYS: readonly string[] = ['v', 'kind', 'date', 'singleBlock', 'items'];
const ITEM_KINDS: readonly string[] = ['anchor', 'bench', 'booking'];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validMinute(v: unknown): v is number | null {
  return v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 2 * 1440);
}

function validCity(v: unknown): v is string | null {
  return v === null || (typeof v === 'string' && v.length <= 200);
}

/**
 * Parse a resolved share link payload back into a snapshot. Strict:
 * any extra key, wrong type, or unreal date refuses the whole thing,
 * so a tampered or foreign payload renders nothing.
 */
export function parseDaySnapshot(payload: unknown): DaySnapshot | null {
  let wire: unknown = payload;
  if (typeof payload === 'string') {
    try {
      wire = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  if (!isRecord(wire)) return null;
  for (const k of Object.keys(wire)) if (!SNAPSHOT_KEYS.includes(k)) return null;
  if (wire.v !== 1 || wire.kind !== 'day_snapshot') return null;
  if (!isRealIsoDate(wire.date)) return null;
  if (typeof wire.singleBlock !== 'boolean') return null;
  if (!Array.isArray(wire.items)) return null;
  const items: DaySnapshotItem[] = [];
  for (const raw of wire.items) {
    if (!isRecord(raw)) return null;
    for (const k of Object.keys(raw)) if (!ITEM_KEYS.includes(k)) return null;
    if (typeof raw.kind !== 'string' || !ITEM_KINDS.includes(raw.kind)) return null;
    if (typeof raw.title !== 'string' || raw.title.length > 200) return null;
    if (!validMinute(raw.startMin) || !validMinute(raw.endMin)) return null;
    if (!validCity(raw.fromCity) || !validCity(raw.toCity)) return null;
    items.push(
      Object.freeze({
        kind: raw.kind as DaySnapshotItem['kind'],
        title: raw.title,
        startMin: raw.startMin,
        endMin: raw.endMin,
        fromCity: raw.fromCity,
        toCity: raw.toCity,
      }),
    );
  }
  return Object.freeze({
    v: 1 as const,
    kind: 'day_snapshot' as const,
    date: wire.date,
    singleBlock: wire.singleBlock,
    items: Object.freeze(items),
  });
}

/** Plain text rendering of a snapshot, for the read only link view. */
export function daySnapshotLines(snapshot: DaySnapshot): string[] {
  const lines: string[] = [];
  for (const item of snapshot.items) {
    const when =
      item.startMin !== null
        ? minutesToLabel(item.startMin) + (item.endMin !== null ? ' to ' + minutesToLabel(item.endMin) : '')
        : 'No set time';
    const route =
      item.fromCity && item.toCity ? ' (' + item.fromCity + ' to ' + item.toCity + ')' : '';
    lines.push(when + ' · ' + item.title + route);
  }
  if (lines.length === 0) lines.push('Nothing planned for this day yet.');
  return lines;
}
