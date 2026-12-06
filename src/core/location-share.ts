// Location sharing, for the traveler who wants someone to know where they are.
// Pure and offline. Nothing here sends anything: it builds the message and the
// link, the traveler sends them (share sheet, text, copy).
//
// What works with no backend (the default): a SNAPSHOT link. The whole
// snapshot rides inside the link's fragment (a server never receives it), the
// link carries its own expiry, and the page it opens says how old the fix is.
// The app improvises around that limit: it notices the moments a person
// would want to say something (leaving, running late, back at the stay) and
// offers one tap with the message already written. Truly live sharing needs a
// relay behind LocationRelay (see docs/location-sharing.md); the seam is here
// so the sheet does not change when it arrives.
//
// Privacy, in layers: opt in per share, time boxed, a precision choice
// (exact or nearby, about 1 km), no booking or contact data ever in the link,
// every label scanned by the share scanner and dropped if it looks like a
// price, reference, phone or address, and a clear stop.

import { haversineM, type LatLng } from './day-map';
import { shareTextFindings } from './share';
import { minutesToLabel } from './time';

export type SharePrecision = 'exact' | 'area';
export type ShareEnd = 'arrive' | 'hour' | 'day';

export interface Fix {
  lat: number;
  lng: number;
  accuracyM?: number;
  atISO: string;
}

export interface ShareSession {
  id: string;
  tripId: string;
  startedAtISO: string;
  /** When it stops by itself (always set: no open ended sharing). */
  endsAtISO: string;
  end: ShareEnd;
  precision: SharePrecision;
  /** For "until I arrive": where, and what it is called. */
  destination: (LatLng & { title: string }) | null;
  recipientName: string | null;
  recipientPhone: string | null;
  lastSentISO: string | null;
}

export const ARRIVE_RADIUS_M = 120;
export const AREA_DECIMALS = 2; // about 1.1 km of latitude
export const MAX_SHARE_HOURS = 24;
export const STALE_AFTER_MIN = 15;

// ---------- the fix ----------

export function isValidFix(f: unknown): f is Fix {
  const x = f as Fix | null | undefined;
  return (
    !!x &&
    typeof x.lat === 'number' &&
    typeof x.lng === 'number' &&
    Number.isFinite(x.lat) &&
    Number.isFinite(x.lng) &&
    Math.abs(x.lat) <= 90 &&
    Math.abs(x.lng) <= 180 &&
    typeof x.atISO === 'string' &&
    !Number.isNaN(Date.parse(x.atISO))
  );
}

/** The point as it will be shared: rounded to about 1 km for "nearby". */
export function pointForPrecision(fix: LatLng, precision: SharePrecision): LatLng {
  const d = precision === 'area' ? AREA_DECIMALS : 5;
  const k = 10 ** d;
  return { lat: Math.round(fix.lat * k) / k, lng: Math.round(fix.lng * k) / k };
}

export function distanceLabel(m: number): string {
  if (m < 950) return 'about ' + Math.max(50, Math.round(m / 50) * 50) + ' m';
  return 'about ' + (m / 1000).toFixed(m < 10_000 ? 1 : 0) + ' km';
}

// ---------- sessions ----------

export function endsAt(end: ShareEnd, nowMs: number, dayEndMs: number | null): number {
  const cap = nowMs + MAX_SHARE_HOURS * 3_600_000;
  if (end === 'hour') return nowMs + 3_600_000;
  if (end === 'day') return Math.min(cap, dayEndMs !== null && dayEndMs > nowMs ? dayEndMs : nowMs + 8 * 3_600_000);
  // Until arrival: a safety net of four hours when the arrival never registers.
  return nowMs + 4 * 3_600_000;
}

export function startSession(input: {
  id: string;
  tripId: string;
  nowMs: number;
  dayEndMs: number | null;
  end: ShareEnd;
  precision: SharePrecision;
  destination: ShareSession['destination'];
  recipientName?: string | null;
  recipientPhone?: string | null;
}): ShareSession {
  const end: ShareEnd = input.end === 'arrive' && !input.destination ? 'hour' : input.end;
  return {
    id: input.id,
    tripId: input.tripId,
    startedAtISO: new Date(input.nowMs).toISOString(),
    endsAtISO: new Date(endsAt(end, input.nowMs, input.dayEndMs)).toISOString(),
    end,
    precision: input.precision,
    destination: end === 'arrive' ? input.destination : null,
    recipientName: clean(input.recipientName ?? null, 60),
    recipientPhone: clean(input.recipientPhone ?? null, 30),
    lastSentISO: null,
  };
}

export type SessionStop = 'time' | 'arrived' | null;

/** Why a session should stop now, or null while it should keep going. */
export function sessionStop(s: ShareSession, nowMs: number, fix: Fix | null): SessionStop {
  if (nowMs >= Date.parse(s.endsAtISO)) return 'time';
  if (s.end === 'arrive' && s.destination && isValidFix(fix) && haversineM(fix, s.destination) <= ARRIVE_RADIUS_M) {
    return 'arrived';
  }
  return null;
}

export function sessionFromRecord(raw: unknown, nowMs: number): ShareSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const ends = typeof r.endsAtISO === 'string' ? Date.parse(r.endsAtISO) : NaN;
  if (typeof r.id !== 'string' || typeof r.tripId !== 'string' || Number.isNaN(ends) || ends <= nowMs) return null;
  const end = r.end === 'arrive' || r.end === 'hour' || r.end === 'day' ? r.end : null;
  const precision = r.precision === 'exact' || r.precision === 'area' ? r.precision : null;
  if (!end || !precision) return null;
  const d = r.destination as Record<string, unknown> | null;
  const destination =
    d && typeof d.lat === 'number' && typeof d.lng === 'number' && isValidFix({ lat: d.lat, lng: d.lng, atISO: '1970-01-01' }) && typeof d.title === 'string'
      ? { lat: d.lat, lng: d.lng, title: d.title.slice(0, 120) }
      : null;
  return {
    id: r.id,
    tripId: r.tripId,
    startedAtISO: typeof r.startedAtISO === 'string' ? r.startedAtISO : new Date(nowMs).toISOString(),
    endsAtISO: r.endsAtISO as string,
    end,
    precision,
    destination,
    recipientName: clean(r.recipientName, 60),
    recipientPhone: clean(r.recipientPhone, 30),
    lastSentISO: typeof r.lastSentISO === 'string' ? r.lastSentISO : null,
  };
}

// ---------- the snapshot (what the link and the text carry) ----------

export interface LocationPayload {
  v: 1;
  /** Who is sharing, as the traveler wants to be called. Optional. */
  from: string | null;
  atISO: string;
  expiresISO: string;
  lat: number;
  lng: number;
  /** True when the point was rounded to about 1 km. */
  area: boolean;
  /** The stop the plan has them at, or the next one. Optional. */
  place: string | null;
  next: string | null;
  /** Planned start of the next stop, minutes after local midnight. */
  nextMin: number | null;
  /** Minutes to the next stop, when the app could estimate it. */
  etaMin: number | null;
  /** Local clock offset in minutes east of UTC, so times read in their place. */
  tzOffsetMin: number | null;
  /** The share has finished (arrived, or the traveler stopped). */
  ended: boolean;
}

function clean(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u001F\u007F​-‍⁠﻿]/g, ' ').replace(/\s+/g, ' ').trim();
  return t === '' ? null : t.slice(0, max);
}

/** A label that looks like a price, reference, phone or address is dropped. */
function safeLabel(v: unknown, max = 80): string | null {
  const t = clean(v, max);
  return t && shareTextFindings(t).length === 0 ? t : null;
}

export interface SnapshotFacts {
  from?: string | null;
  fix: Fix | null;
  precision: SharePrecision;
  nowMs: number;
  expiresMs: number;
  place?: string | null;
  next?: string | null;
  nextMin?: number | null;
  etaMin?: number | null;
  tzOffsetMin?: number | null;
  ended?: boolean;
}

/** The snapshot, or null when there is no fix (never guesses a position). */
export function buildLocationPayload(f: SnapshotFacts): LocationPayload | null {
  if (!isValidFix(f.fix)) return null;
  const p = pointForPrecision(f.fix, f.precision);
  const min = (v: number | null | undefined, max: number): number | null =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : null;
  const tz = typeof f.tzOffsetMin === 'number' && Math.abs(f.tzOffsetMin) <= 840 ? Math.round(f.tzOffsetMin) : null;
  return {
    v: 1,
    from: safeLabel(f.from ?? null, 40),
    atISO: new Date(Math.min(Date.parse(f.fix.atISO), f.nowMs)).toISOString(),
    expiresISO: new Date(f.expiresMs).toISOString(),
    lat: p.lat,
    lng: p.lng,
    area: f.precision === 'area',
    place: safeLabel(f.place ?? null),
    next: safeLabel(f.next ?? null),
    nextMin: min(f.nextMin, 2880),
    etaMin: min(f.etaMin, 1440),
    tzOffsetMin: tz,
    ended: !!f.ended,
  };
}

export class LocationLinkError extends Error {}

/** Strictly rebuild a payload from decoded JSON; throws when it is not one. */
export function validateLocationPayload(raw: unknown): LocationPayload {
  if (!raw || typeof raw !== 'object') throw new LocationLinkError('not a link');
  const r = raw as Record<string, unknown>;
  if (r.v !== 1) throw new LocationLinkError('unsupported');
  const at = typeof r.atISO === 'string' ? Date.parse(r.atISO) : NaN;
  const exp = typeof r.expiresISO === 'string' ? Date.parse(r.expiresISO) : NaN;
  if (Number.isNaN(at) || Number.isNaN(exp)) throw new LocationLinkError('bad time');
  if (!isValidFix({ lat: r.lat as number, lng: r.lng as number, atISO: r.atISO as string })) throw new LocationLinkError('bad point');
  const min = (v: unknown, max: number): number | null =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null;
  return {
    v: 1,
    from: safeLabel(r.from, 40),
    atISO: new Date(at).toISOString(),
    expiresISO: new Date(exp).toISOString(),
    lat: r.lat as number,
    lng: r.lng as number,
    area: r.area === true,
    place: safeLabel(r.place),
    next: safeLabel(r.next),
    nextMin: min(r.nextMin, 2880),
    etaMin: min(r.etaMin, 1440),
    tzOffsetMin: typeof r.tzOffsetMin === 'number' && Math.abs(r.tzOffsetMin) <= 840 ? Math.round(r.tzOffsetMin) : null,
    ended: r.ended === true,
  };
}

// ---------- what the person opening the link sees ----------

export type ViewState = 'fresh' | 'stale' | 'ended' | 'expired';

export interface LocationView {
  state: ViewState;
  /** "just now", "9 min ago", "2 hours ago". */
  ageLabel: string;
  headline: string;
  detail: string | null;
  /** Always present until the link expires. */
  mapUrl: string;
  osmUrl: string;
  /** False once it has ended or expired: the pin is no longer offered. */
  showMap: boolean;
}

export function ageLabel(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 2) return 'just now';
  if (min < 90) return min + ' min ago';
  const h = Math.round(min / 60);
  return h < 36 ? h + ' hours ago' : Math.round(h / 24) + ' days ago';
}

export function mapUrl(p: { lat: number; lng: number }): string {
  return 'https://www.google.com/maps/search/?api=1&query=' + p.lat + ',' + p.lng;
}
export function osmUrl(p: { lat: number; lng: number; area?: boolean }): string {
  return 'https://www.openstreetmap.org/?mlat=' + p.lat + '&mlon=' + p.lng + '#map=' + (p.area ? 14 : 17) + '/' + p.lat + '/' + p.lng;
}

function clockAt(p: LocationPayload, min: number): string {
  return minutesToLabel(min);
}

export function describeLocation(p: LocationPayload, nowMs: number): LocationView {
  const age = nowMs - Date.parse(p.atISO);
  const who = p.from ?? 'They';
  const expired = nowMs >= Date.parse(p.expiresISO);
  const state: ViewState = expired ? 'expired' : p.ended ? 'ended' : age > STALE_AFTER_MIN * 60_000 ? 'stale' : 'fresh';
  const near = p.area ? ' (nearby, not exact)' : '';
  let headline: string;
  if (state === 'expired') headline = 'This link has expired';
  else if (state === 'ended') headline = who + ' stopped sharing';
  else if (p.place) headline = who + (p.from ? ' is ' : ' are ') + 'near ' + p.place + near;
  else headline = who + (p.from ? ' was ' : ' were ') + 'here' + near;
  const bits: string[] = [];
  if (state === 'fresh' || state === 'stale') bits.push('Updated ' + ageLabel(age));
  if (state === 'stale') bits.push('This may be out of date');
  if (p.next && state !== 'expired') {
    bits.push(
      'Next: ' + p.next + (p.nextMin !== null ? ' at ' + clockAt(p, p.nextMin) : '') + (p.etaMin !== null && state === 'fresh' ? ', about ' + p.etaMin + ' min away' : ''),
    );
  }
  return {
    state,
    ageLabel: ageLabel(age),
    headline,
    detail: bits.length ? bits.join('. ') + '.' : null,
    mapUrl: mapUrl(p),
    osmUrl: osmUrl(p),
    showMap: state === 'fresh' || state === 'stale',
  };
}

// ---------- the text the traveler sends ----------

export function buildLocationText(p: LocationPayload, link: string | null): string {
  const lines: string[] = [];
  lines.push(
    (p.place ? 'I am near ' + p.place : 'I am here') + (p.area ? ' (nearby, not exact)' : '') + '.',
  );
  if (p.next) {
    lines.push(
      'Next: ' + p.next + (p.nextMin !== null ? ' at ' + minutesToLabel(p.nextMin) : '') + (p.etaMin !== null ? ', about ' + p.etaMin + ' min away' : '') + '.',
    );
  }
  lines.push('Map: ' + mapUrl(p));
  if (link) lines.push('Live page (expires ' + new Date(Date.parse(p.expiresISO)).toISOString().slice(0, 16).replace('T', ' ') + ' UTC): ' + link);
  return lines.join('\n');
}

export function smsUrl(phone: string | null, body: string): string {
  const to = phone ? phone.replace(/[^\d+]/g, '') : '';
  return 'sms:' + to + '?&body=' + encodeURIComponent(body);
}

// ---------- the app improvises: when to offer a message ----------

export type MomentKind = 'late' | 'leaving' | 'back';

export interface Moment {
  kind: MomentKind;
  /** The button label on Today, in plain words. */
  label: string;
  /** The first line of the message. */
  text: string;
}

export interface MomentFacts {
  nowMin: number;
  /** Today's timed, not done stops in order, with whether each is a stay. */
  stops: { title: string; startMin: number; endMin: number | null; done: boolean; isStay: boolean }[];
  /** Who it would go to, when the traveler has said. */
  recipient: string | null;
}

/** The one moment worth a tap right now, or null. Plan facts only; no GPS. */
export function suggestMoment(f: MomentFacts): Moment | null {
  const who = f.recipient ? f.recipient : 'someone';
  const open = f.stops.filter((s) => !s.done);
  const late = open.find((s) => !s.isStay && f.nowMin >= s.startMin + 20 && f.nowMin < (s.endMin ?? s.startMin + 60));
  if (late) {
    return { kind: 'late', label: 'Tell ' + who + ' I am late', text: 'Running a little late for ' + late.title + '.' };
  }
  const stay = f.stops.find((s) => s.isStay && s.startMin <= f.nowMin + 30);
  if (stay && f.nowMin >= 18 * 60 && open.every((s) => s.isStay || s.startMin + 30 < f.nowMin)) {
    return { kind: 'back', label: 'Tell ' + who + ' I am back', text: 'Back at ' + stay.title + ' safe.' };
  }
  const next = open.find((s) => !s.isStay && s.startMin > f.nowMin && s.startMin - f.nowMin <= 30);
  if (next) {
    return { kind: 'leaving', label: 'Tell ' + who + ' I am heading out', text: 'Heading to ' + next.title + '.' };
  }
  return null;
}

// ---------- the relay seam (live sharing, when a backend exists) ----------

export interface RelayResult {
  ok: boolean;
  /** A link the recipient can keep open. */
  url: string | null;
  reason?: string;
}

/** Live sharing needs somewhere to put the position; the link relay below
 *  needs nothing. A hosted relay implements the same interface. */
export interface LocationRelay {
  readonly live: boolean;
  publish(session: ShareSession, payload: LocationPayload): Promise<RelayResult>;
  stop(session: ShareSession): Promise<void>;
}
