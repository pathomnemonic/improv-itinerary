// The family link: a page anyone can open with no account, built from what
// the traveler chose to include. The whole payload rides INSIDE the link (in
// the URL fragment, which a web server never receives), so it needs no
// backend and no sign in, and it never leaves the people the link is given to.
//
// Safety, in three layers:
//   1. Every item is reduced by the share sanitizer's allowlist
//      (sanitizeTripForShare): kind, title, times, and flight cities. Notes,
//      places, costs, references and people are never read.
//   2. Every string is scanned (shareTextFindings). A plan whose title looks
//      like it holds a price, reference, phone or address is HELD BACK and
//      shown to the traveler as such; it never goes in the link.
//   3. The viewer re decodes strictly and re scans, and fails closed.
// What is shown is chosen by the traveler at three levels: the whole (days,
// kinds, detail), words to leave out, and plan by plan.
//
// "Follow along" is honest: the viewer works out where the PLAN says the
// traveler is right now. It is never a GPS position (that would need a
// backend, see docs/launch-readiness.md).
import type { Day, Item, Trip } from './types';
import {
  assertShareSafe,
  isRealIsoDate,
  sanitizeTripForShare,
  shareTextFindings,
  type ShareItem,
  type ShareTrip,
} from './share';
import { utcToLocalInZone, zoneForCity } from './tz';

export type FamilyDetail = 'full' | 'titles' | 'outline';
export type FamilyBlockMode = 'hide' | 'blur';

export interface FamilyOptions {
  title: string;
  /** Included dates, or null for every day. */
  days: string[] | null;
  kinds: { booking: boolean; anchor: boolean; bench: boolean };
  detail: FamilyDetail;
  hiddenItemIds: string[];
  blockWords: string[];
  blockMode: FamilyBlockMode;
  /** Let the link say where the plan has the traveler right now. */
  follow: boolean;
}

export const DEFAULT_FAMILY_OPTIONS: FamilyOptions = {
  title: 'Our trip',
  days: null,
  kinds: { booking: true, anchor: true, bench: false },
  detail: 'full',
  hiddenItemIds: [],
  blockWords: [],
  blockMode: 'hide',
  follow: true,
};

export const BLURRED_TITLE = 'A private plan';

export type RowStatus = 'shown' | 'hidden-by-you' | 'hidden-by-word' | 'blurred' | 'held-back' | 'kind-off';

export interface PreviewRow {
  itemId: string;
  title: string;
  startMin: number | null;
  kind: Item['kind'];
  status: RowStatus;
  /** For held-back rows: the masked reason. */
  reason: string | null;
}
export interface PreviewDay {
  date: string;
  included: boolean;
  rows: PreviewRow[];
}

export interface FamilyPayload {
  v: 1;
  title: string;
  createdAtISO: string;
  /** Zone the plan's clock times are in, when follow along is on. */
  tz: string | null;
  days: { date: string; items: ShareItem[] }[];
}

export interface FamilyPlan {
  payload: FamilyPayload;
  preview: PreviewDay[];
  heldBack: number;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Words typed by the traveler, split on commas and new lines. */
export function parseBlockWords(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2)
    .slice(0, 40);
}

function hasWord(text: string | null, words: readonly string[]): boolean {
  if (!text || words.length === 0) return false;
  const n = ' ' + norm(text) + ' ';
  return words.some((w) => {
    const nw = norm(w);
    return nw !== '' && n.includes(nw);
  });
}

function outlineTitle(i: ShareItem): string {
  if (i.kind === 'booking') {
    if (i.fromCity && i.toCity) return 'Travel from ' + i.fromCity + ' to ' + i.toCity;
    if (i.toCity) return 'Travel to ' + i.toCity;
    return 'Something booked';
  }
  return 'Something planned';
}

/** The trip's zone, from its first destination city, or null. */
export function familyZoneFor(trip: Trip): string | null {
  for (const d of trip.destinations) {
    const z = zoneForCity(d);
    if (z) return z;
  }
  return null;
}

export function planFamilyShare(
  trip: Trip,
  days: Day[],
  items: Item[],
  opts: FamilyOptions,
  nowISO: string = new Date().toISOString(),
): FamilyPlan {
  const tripDays = days
    .filter((d) => d.tripId === trip.id && isRealIsoDate(d.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const hidden = new Set(opts.hiddenItemIds);
  const preview: PreviewDay[] = [];
  const outDays: { date: string; items: ShareItem[] }[] = [];
  let heldBack = 0;

  for (const day of tripDays) {
    const included = opts.days === null || opts.days.includes(day.date);
    const dayItems = items
      .filter((i) => i.dayId === day.id && i.tripId === trip.id && i.status !== 'dropped' && i.branchId == null)
      .sort((a, b) => (a.startMin ?? 99999) - (b.startMin ?? 99999) || a.sortOrder - b.sortOrder);
    const rows: PreviewRow[] = [];
    const kept: ShareItem[] = [];
    for (const item of dayItems) {
      const row: PreviewRow = { itemId: item.id, title: item.title, startMin: item.startMin, kind: item.kind, status: 'shown', reason: null };
      rows.push(row);
      if (!opts.kinds[item.kind]) {
        row.status = 'kind-off';
        continue;
      }
      if (hidden.has(item.id)) {
        row.status = 'hidden-by-you';
        continue;
      }
      // The sanitizer's allowlist builds the item; the owner's choice stands
      // in for the visibility flag nothing in the app sets.
      const one = sanitizeTripForShare(trip, [day], [{ ...item, visibility: 'shared' }]);
      const built = one.days[0]?.items[0];
      if (!built) {
        row.status = 'held-back';
        row.reason = 'its time or kind could not be read';
        heldBack += 1;
        continue;
      }
      const findings = [
        ...shareTextFindings(built.title),
        ...shareTextFindings(built.fromCity ?? ''),
        ...shareTextFindings(built.toCity ?? ''),
      ];
      if (findings.length > 0) {
        row.status = 'held-back';
        row.reason = 'its title looks like it holds a price, reference, phone number or address';
        heldBack += 1;
        continue;
      }
      const wordHit = hasWord(built.title, opts.blockWords) || hasWord(built.fromCity, opts.blockWords) || hasWord(built.toCity, opts.blockWords);
      if (wordHit && opts.blockMode === 'hide') {
        row.status = 'hidden-by-word';
        continue;
      }
      let shown: ShareItem = built;
      if (wordHit) {
        row.status = 'blurred';
        shown = { ...built, title: BLURRED_TITLE, fromCity: null, toCity: null };
      }
      if (opts.detail === 'outline') shown = { ...shown, title: wordHit ? BLURRED_TITLE : outlineTitle(shown), startMin: null, endMin: null };
      else if (opts.detail === 'titles') shown = { ...shown, startMin: null, endMin: null };
      if (included) kept.push(shown);
    }
    preview.push({ date: day.date, included, rows });
    if (included) outDays.push({ date: day.date, items: kept });
  }

  const title = (opts.title.trim() || DEFAULT_FAMILY_OPTIONS.title).slice(0, 80);
  const safeTitle = shareTextFindings(title).length > 0 ? DEFAULT_FAMILY_OPTIONS.title : title;
  const payload: FamilyPayload = {
    v: 1,
    title: hasWord(safeTitle, opts.blockWords) ? DEFAULT_FAMILY_OPTIONS.title : safeTitle,
    createdAtISO: nowISO,
    tz: opts.follow && opts.detail === 'full' ? familyZoneFor(trip) : null,
    days: outDays,
  };
  return { payload, preview, heldBack };
}

// ---------- the link: encode and decode ----------

const MAX_LINK_CHARS = 120_000;

function toB64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64Url(s: string): Uint8Array {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const blob = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(blob).arrayBuffer());
}

/** The fragment text for a payload: "z." compressed, or "p." plain. */
export async function encodeFamilyPayload(payload: FamilyPayload): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream !== 'undefined') {
    try {
      return 'z.' + toB64Url(await pipe(bytes, new CompressionStream('deflate-raw')));
    } catch {
      // Fall through to the plain form.
    }
  }
  return 'p.' + toB64Url(bytes);
}

export class FamilyLinkError extends Error {}

function clean(v: unknown, max = 200): string | null {
  if (typeof v !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u001F\u007F​-‍⁠﻿]/g, ' ').trim();
  return t === '' ? null : t.slice(0, max);
}
function minute(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 2880 ? v : null;
}

/** Strictly rebuild a payload from decoded JSON: allowlisted keys only,
 *  capped sizes, real dates, and the share scan on every string. */
export function validateFamilyPayload(raw: unknown): FamilyPayload {
  if (!raw || typeof raw !== 'object') throw new FamilyLinkError('not a link');
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !Array.isArray(r.days) || r.days.length > 400) throw new FamilyLinkError('unsupported');
  const title = clean(r.title, 80) ?? DEFAULT_FAMILY_OPTIONS.title;
  const created = typeof r.createdAtISO === 'string' && !Number.isNaN(Date.parse(r.createdAtISO)) ? r.createdAtISO : '';
  let tz: string | null = null;
  if (typeof r.tz === 'string' && /^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+){0,2}$/.test(r.tz) && utcToLocalInZone(r.tz, 0)) tz = r.tz;
  const days: FamilyPayload['days'] = [];
  for (const d of r.days) {
    if (!d || typeof d !== 'object') throw new FamilyLinkError('bad day');
    const dd = d as Record<string, unknown>;
    if (!isRealIsoDate(dd.date) || !Array.isArray(dd.items) || dd.items.length > 300) throw new FamilyLinkError('bad day');
    const items: ShareItem[] = [];
    for (const it of dd.items) {
      const x = (it ?? {}) as Record<string, unknown>;
      const kind = x.kind === 'booking' || x.kind === 'anchor' || x.kind === 'bench' ? x.kind : null;
      const t = clean(x.title);
      if (!kind || !t) continue;
      items.push({ kind, title: t, startMin: minute(x.startMin), endMin: minute(x.endMin), fromCity: clean(x.fromCity), toCity: clean(x.toCity) });
    }
    days.push({ date: dd.date as string, items });
  }
  const payload: FamilyPayload = { v: 1, title, createdAtISO: created, tz, days };
  // Fail closed: the same scan the editions use, plus the title.
  if (shareTextFindings(title).length > 0) throw new FamilyLinkError('unsafe');
  const asTrip: ShareTrip = { days: days.map((d) => ({ date: d.date, items: d.items })) };
  try {
    assertShareSafe(asTrip);
  } catch {
    throw new FamilyLinkError('unsafe');
  }
  return payload;
}

export async function decodeFamilyPayload(fragment: string): Promise<FamilyPayload> {
  if (fragment.length > MAX_LINK_CHARS) throw new FamilyLinkError('too long');
  const kind = fragment.slice(0, 2);
  const body = fragment.slice(2);
  let text: string;
  try {
    if (kind === 'z.') {
      if (typeof DecompressionStream === 'undefined') throw new FamilyLinkError('unsupported browser');
      const out = await pipe(fromB64Url(body), new DecompressionStream('deflate-raw'));
      if (out.length > 600_000) throw new FamilyLinkError('too long');
      text = new TextDecoder().decode(out);
    } else if (kind === 'p.') {
      text = new TextDecoder().decode(fromB64Url(body));
    } else throw new FamilyLinkError('not a link');
    return validateFamilyPayload(JSON.parse(text));
  } catch (e) {
    if (e instanceof FamilyLinkError) throw e;
    throw new FamilyLinkError('unreadable');
  }
}

// ---------- follow along ----------

export interface FamilyNow {
  state: 'before' | 'during' | 'between' | 'after' | 'day-off';
  date: string;
  minutes: number;
  current: ShareItem | null;
  next: ShareItem | null;
  daysToStart: number;
}

/** Where the PLAN has the traveler at an instant. Planned, not a position. */
export function familyNow(p: FamilyPayload, nowMs: number): FamilyNow | null {
  if (!p.tz || p.days.length === 0) return null;
  const local = utcToLocalInZone(p.tz, nowMs);
  if (!local) return null;
  const first = p.days[0].date;
  const last = p.days[p.days.length - 1].date;
  const base = { date: local.dateIso, minutes: local.minutes, current: null, next: null, daysToStart: 0 };
  if (local.dateIso < first) {
    const dtn = Math.round((Date.parse(first + 'T00:00:00Z') - Date.parse(local.dateIso + 'T00:00:00Z')) / 86400000);
    return { ...base, state: 'before', daysToStart: dtn };
  }
  if (local.dateIso > last) return { ...base, state: 'after' };
  const day = p.days.find((d) => d.date === local.dateIso);
  const timed = (day?.items ?? []).filter((i) => i.startMin !== null).sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0));
  if (!day || timed.length === 0) return { ...base, state: 'day-off' };
  const m = local.minutes;
  let current: ShareItem | null = null;
  for (const i of timed) {
    const start = i.startMin as number;
    const end = i.endMin ?? start + 60;
    if (start <= m && m < end) current = i;
  }
  const next = timed.find((i) => (i.startMin as number) > m) ?? null;
  if (current) return { ...base, state: 'during', current, next };
  if (next) return { ...base, state: 'between', next };
  return { ...base, state: 'after', current: null };
}

// ---------- generic fragments (shared by other no-backend links) ----------

/** The fragment text for any JSON value: "z." compressed, or "p." plain. */
export async function encodeJsonFragment(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  if (typeof CompressionStream !== 'undefined') {
    try {
      return 'z.' + toB64Url(await pipe(bytes, new CompressionStream('deflate-raw')));
    } catch {
      // Fall through to the plain form.
    }
  }
  return 'p.' + toB64Url(bytes);
}

/** The JSON inside a fragment, or throws FamilyLinkError. Callers validate it. */
export async function decodeJsonFragment(fragment: string, maxChars = 20_000): Promise<unknown> {
  if (fragment.length > maxChars) throw new FamilyLinkError('too long');
  const kind = fragment.slice(0, 2);
  const body = fragment.slice(2);
  try {
    let text: string;
    if (kind === 'z.') {
      if (typeof DecompressionStream === 'undefined') throw new FamilyLinkError('unsupported browser');
      const out = await pipe(fromB64Url(body), new DecompressionStream('deflate-raw'));
      if (out.length > 100_000) throw new FamilyLinkError('too long');
      text = new TextDecoder().decode(out);
    } else if (kind === 'p.') {
      text = new TextDecoder().decode(fromB64Url(body));
    } else throw new FamilyLinkError('not a link');
    return JSON.parse(text);
  } catch (e) {
    if (e instanceof FamilyLinkError) throw e;
    throw new FamilyLinkError('unreadable');
  }
}
