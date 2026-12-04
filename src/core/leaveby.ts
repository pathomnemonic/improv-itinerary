// Leave by and buffer calculator. Pure functions, no I/O.
// This module does not read item.leaveByBufferMin. That field is the existing
// all in lead time used by the basic today view (derive.leaveByMin); adding it
// on top of travel minutes would double count. Per leg overrides go in LegInput.

import type { Item } from './types';
import { timedItems } from './derive';
import { durationWords } from './time';
import { countryForCode, countryForPlace } from './readiness-gen';
import { utcToLocalInZone, zoneFor, zoneForCity } from './tz';

export type BufferKind = 'default' | 'airportDomestic' | 'airportInternational' | 'station';

export type BufferProfile = Record<BufferKind, number>;

export const BUFFER_KINDS: readonly BufferKind[] = [
  'default',
  'airportDomestic',
  'airportInternational',
  'station',
];

export const DEFAULT_BUFFER_PROFILE: Readonly<BufferProfile> = Object.freeze({
  default: 10,
  airportDomestic: 120,
  airportInternational: 180,
  station: 20,
});

/** Plain words for each buffer profile, used in the leave by breakdown. */
export const BUFFER_PROFILE_NAMES: Readonly<Record<BufferKind, string>> = Object.freeze({
  default: 'standard buffer',
  airportDomestic: 'domestic airport buffer',
  airportInternational: 'international airport buffer',
  station: 'station buffer',
});

export function profileNameForBufferKind(kind: BufferKind): string {
  return BUFFER_PROFILE_NAMES[kind] ?? BUFFER_PROFILE_NAMES.default;
}

// Traveler pacing preference (device local setting; the storage lives in
// ui/pacing-settings.ts, this core only receives the value as an input).
// It scales the buffer component of a leave by computation and nothing
// else: travel minutes are never scaled, and bookings never move.
export type Pacing = 'plenty' | 'balanced' | 'tight';

export const PACINGS: readonly Pacing[] = ['plenty', 'balanced', 'tight'];

export const PACING_LABELS: Readonly<Record<Pacing, string>> = Object.freeze({
  plenty: 'Plenty of breathing room',
  balanced: 'Balanced',
  tight: 'Tightly scheduled',
});

export const PACING_MULTIPLIERS: Readonly<Record<Pacing, number>> = Object.freeze({
  plenty: 1.5,
  balanced: 1,
  tight: 0.5,
});

export function isPacing(value: unknown): value is Pacing {
  return typeof value === 'string' && (PACINGS as readonly string[]).includes(value);
}

/**
 * Scale a buffer by the pacing multiplier, rounded to whole minutes.
 * Rounding rule: Math.round, so a half minute rounds up (buffers are
 * never negative, so this is plain half up). Balanced multiplies by 1
 * and reproduces the unscaled buffer exactly.
 */
export function scaleBufferMinutes(bufferMin: number, pacing: Pacing = 'balanced'): number {
  if (!isValidMinutes(bufferMin)) return bufferMin;
  return Math.round(bufferMin * (PACING_MULTIPLIERS[pacing] ?? 1));
}

export type LeaveByFrame = 'local' | 'utc';
// 'item-lead' is the all in lead an item carries itself
// (item.leaveByBufferMin, read by leaveByForItem): the lead is the
// item's own number, not minutes a leg supplied, so it never calls
// itself 'leg-minutes' (code pass round 2, slice 2, Claude 27).
export type BufferSource =
  | 'default'
  | 'inferred'
  | 'leg-kind'
  | 'leg-minutes'
  | 'item-lead'
  | 'profile';
export type UnknownReason = 'travel-time-unknown' | 'departure-unparseable' | 'no-start-time';

// Source labelling (ideal form round 2, item 10d). Labels only: nothing
// here changes a computed minute. The breakdown in this module has
// exactly two components, travel and buffer. There is no separate
// walking or waiting component in the code: the travel figure is the
// whole routed leg (the OSRM provider routes a driving profile, see
// services/travel-time-osrm.ts), and the buffer is the waiting and
// contingency allowance. Labels therefore name the travel provider and
// the buffer basis, and never invent walking or waiting figures.
//
// Freshness: the travel time seam (services/travel-time.ts) returns
// minutes only. No provider exposes a fetch time: the OSRM provider
// caches a routed pair for the life of its instance with no timestamp,
// and the manual provider stores traveler entered minutes with no
// timestamp. A caller may supply a fetch time in TravelTimeSource when
// it genuinely has one; otherwise the label states that the fetch time
// is not recorded and never calls an estimate live or fresh.
export interface TravelTimeSource {
  providerId?: string | null;
  /** Human provider name; overrides the id mapping when supplied. */
  providerLabel?: string | null;
  fetchedAtMs?: number | null;
  fetchedAtISO?: string | null;
}

export const TRAVEL_PROVIDER_LABELS: Readonly<Record<string, string>> = Object.freeze({
  osrm: 'OSRM routing, OpenStreetMap data, driving route',
  manual: 'traveler entered travel time',
  unavailable: 'no travel time provider',
});

export function travelProviderLabel(providerId: string | null | undefined): string | null {
  if (!providerId || providerId.trim() === '') return null;
  return TRAVEL_PROVIDER_LABELS[providerId] ?? providerId;
}

/** "2025-06-01 09:00 UTC" for an epoch millisecond fetch time. */
export function formatTravelFetchedAt(fetchedAtMs: number): string {
  const d = new Date(fetchedAtMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    d.getUTCFullYear() +
    '-' +
    pad(d.getUTCMonth() + 1) +
    '-' +
    pad(d.getUTCDate()) +
    ' ' +
    pad(d.getUTCHours()) +
    ':' +
    pad(d.getUTCMinutes()) +
    ' UTC'
  );
}

function fetchedAtMsOf(source: TravelTimeSource | undefined): number | null {
  if (!source) return null;
  if (typeof source.fetchedAtMs === 'number' && Number.isFinite(source.fetchedAtMs)) {
    return source.fetchedAtMs;
  }
  if (source.fetchedAtISO) {
    const ms = Date.parse(source.fetchedAtISO);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

export function travelFetchedAtISOOf(source: TravelTimeSource | undefined): string | null {
  const ms = fetchedAtMsOf(source);
  return ms === null ? null : new Date(ms).toISOString();
}

/**
 * The travel component's source label. Unknown travel is stated as
 * unknown. A known figure with no recorded fetch time is never
 * described as live or fresh.
 */
export function travelSourceLabelFor(
  travelMin: number | null,
  source?: TravelTimeSource,
): string {
  if (travelMin === null) return 'travel time unknown';
  const provider =
    (source?.providerLabel && source.providerLabel.trim() !== '' ? source.providerLabel : null) ??
    travelProviderLabel(source?.providerId);
  const fetchedAtMs = fetchedAtMsOf(source);
  if (fetchedAtMs !== null) {
    return (provider ?? 'travel time source not recorded') + '; fetched ' + formatTravelFetchedAt(fetchedAtMs);
  }
  if (provider === TRAVEL_PROVIDER_LABELS.manual) return provider;
  if (provider) return provider + '; fetch time not recorded, so not shown as live';
  return 'travel time source not recorded; fetch time not recorded, so not shown as live';
}

/** The buffer component's basis, before the pacing that scaled it. */
export function bufferBasisLabelFor(
  source: BufferSource,
  profileOverridden = false,
): string {
  if (source === 'leg-minutes') return 'buffer set for this leg';
  if (source === 'item-lead') return 'buffer set for this stop';
  if (profileOverridden) return 'traveler profile';
  switch (source) {
    case 'inferred':
      return 'profile default for this booking type';
    case 'leg-kind':
      return 'profile default for this leg type';
    case 'profile':
      return 'traveler profile';
    case 'default':
    default:
      return 'profile default';
  }
}

/**
 * The buffer component's source label: its basis (profile default
 * versus a buffer set for the leg) plus the pacing profile that
 * scaled it. A per leg buffer's mere presence never proves the
 * traveler set it, so its basis wording stays neutral.
 * `basis` overrides the derived basis for surfaces whose buffer does
 * not come through computeLeaveBy (the Next card's all in lead).
 */
export function bufferSourceLabelFor(args: {
  source?: BufferSource;
  profileName: string;
  pacing: Pacing;
  profileOverridden?: boolean;
  basis?: string;
}): string {
  const basis = args.basis ?? bufferBasisLabelFor(args.source ?? 'default', args.profileOverridden ?? false);
  return basis + ', scaled by ' + PACING_LABELS[args.pacing] + ' pacing';
}

export interface LegInput {
  travelMin: number | null;
  bufferMin?: number;
  bufferKind?: BufferKind;
  /** Where the travel figure came from; labels only, never minutes. */
  travelSource?: TravelTimeSource;
}

export interface LeaveByContext {
  nowMin: number;
  nowUtcMs: number;
  profile?: Partial<BufferProfile>;
  /** Traveler pacing; scales the buffer component. Default balanced. */
  pacing?: Pacing;
}

/**
 * Build a context from ONE instant, so the two clocks always
 * describe the same moment (code pass round 2, slice 2, GPT 22).
 * The interface above takes nowMin and nowUtcMs as independent
 * fields and computeLeaveBy reads one or the other by anchor
 * frame; nothing checked that the two agreed, or that either was
 * finite (a NaN nowUtcMs made every UTC comparison false and the
 * result read on time). Callers holding a single instant and the
 * zone its local minutes belong to build the context here
 * instead: both clocks derive from that instant, and a non finite
 * or unparseable instant, or a named zone that does not resolve,
 * yields null rather than a context whose clocks silently
 * disagree or degrade into another frame. A caller with no zone
 * gets the instant's device local minutes, the same reading the
 * literal builders have always used. Callers whose local minute
 * is deliberately NOT the instant's (a plan frame minute, or a
 * per frame optional now) keep building the context literally;
 * this constructor is for the one instant case.
 */
export function leaveByContextAt(
  instant: Date | number | string,
  zone?: string | null,
  extras?: { profile?: Partial<BufferProfile>; pacing?: Pacing },
): LeaveByContext | null {
  let ms: number;
  if (instant instanceof Date) {
    ms = instant.getTime();
  } else if (typeof instant === 'number') {
    ms = instant;
  } else {
    const parsed = parseUtcInstant(instant);
    if (parsed === null) return null;
    ms = parsed;
  }
  if (!Number.isFinite(ms)) return null;
  let nowMin: number;
  if (zone) {
    const local = utcToLocalInZone(zone, ms);
    if (local === null) return null;
    nowMin = local.minutes;
  } else {
    const d = new Date(ms);
    nowMin = d.getHours() * 60 + d.getMinutes();
  }
  return {
    nowMin,
    nowUtcMs: ms,
    ...(extras?.profile ? { profile: extras.profile } : {}),
    ...(extras?.pacing ? { pacing: extras.pacing } : {}),
  };
}

/**
 * The inspectable components of a leave by result: the travel minutes
 * actually used (null when travel time is unknown, never fabricated),
 * the buffer minutes after pacing scaling, and the buffer profile's
 * plain name. Present on every result, known and unknown alike. On an
 * unknown result the breakdown's travelMin is always null, whatever
 * travel figure was supplied: the breakdown exists to be printed, and
 * an unknown leave by must never print a travel figure.
 */
export interface LeaveByBreakdown {
  travelMin: number | null;
  bufferMin: number;
  bufferKind: BufferKind;
  profileName: string;
  pacing: Pacing;
  /**
   * Source labels for each component (round 2, item 10d). Optional so
   * hand built breakdowns (the Next card's buffer only derivation)
   * stay valid; computeLeaveBy always sets them, and leaveByWhyLine
   * derives the same labels from the fields above when they are
   * absent. travelProviderId and travelFetchedAtISO carry the
   * structured facts behind travelSourceLabel: the fetch time is null
   * whenever the provider layer recorded none.
   */
  travelSourceLabel?: string;
  bufferSourceLabel?: string;
  travelProviderId?: string | null;
  travelFetchedAtISO?: string | null;
}

interface LeaveByCommon {
  itemId: string;
  frame: LeaveByFrame;
  bufferKind: BufferKind;
  bufferMin: number;
  bufferSource: BufferSource;
  /**
   * How the buffer kind was known when inference chose it (see
   * BufferInference): a flight whose endpoints both resolved earns
   * 'known-domestic' or 'known-international'; a flight kept on the
   * international buffer because an endpoint would not resolve is
   * 'unknown-route', so a surface never presents the conservative
   * fallback as an identified route. Null when no route inference
   * ran: a non flight inference, an explicit leg kind, or the all
   * in lead path.
   */
  bufferProvenance: BufferProvenance | null;
  breakdown: LeaveByBreakdown;
}

export interface LeaveByKnown extends LeaveByCommon {
  /**
   * The judgment on the leave by minute. 'leave-now' is its own
   * state, distinct from 'on-time': it covers the exact leave by
   * minute and the final minute before it, where the remaining
   * whole minutes floor to zero. Zero minutes left is the one
   * minute that matters most, so no surface may render a
   * 'leave-now' result with the ordinary reassurance an 'on-time'
   * result gets; it reads as leave now (the Next card's own
   * 'leave-now' kind is the model wording).
   */
  status: 'on-time' | 'leave-now' | 'late';
  travelMin: number;
  leadMin: number;
  leaveByMin: number | null;
  leaveByUtc: string | null;
  minutesUntilLeave: number;
  overrunMin: number;
}

export interface LeaveByUnknown extends LeaveByCommon {
  status: 'unknown';
  reason: UnknownReason;
  travelMin: number | null;
  leaveByMin: null;
  leaveByUtc: null;
  lateOnBufferAlone: boolean;
}

export type LeaveByResult = LeaveByKnown | LeaveByUnknown;

export function isValidMinutes(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function resolveBufferProfile(...layers: (Partial<BufferProfile> | undefined)[]): BufferProfile {
  const merged: BufferProfile = { ...DEFAULT_BUFFER_PROFILE };
  for (const layer of layers) {
    if (!layer) continue;
    for (const kind of BUFFER_KINDS) {
      if (isValidMinutes(layer[kind])) merged[kind] = layer[kind] as number;
    }
  }
  return merged;
}

// Country by IANA zone, for the zones AIRPORT_ZONES and CITY_ZONES
// name. Zone alone cannot prove a country in general, but every zone
// in those two tables sits in exactly one country, so for the places
// this app knows it is exact. Names match readiness-gen's country
// names wherever the two tables overlap, so an endpoint resolved by
// code and one resolved by zone compare equal.
const ZONE_COUNTRY: Readonly<Record<string, string>> = {
  'America/Phoenix': 'United States',
  'America/Denver': 'United States',
  'America/New_York': 'United States',
  'America/Chicago': 'United States',
  'America/Los_Angeles': 'United States',
  'Pacific/Honolulu': 'United States',
  'Pacific/Guam': 'United States',
  'Europe/London': 'United Kingdom',
  'Europe/Paris': 'France',
  'Europe/Lisbon': 'Portugal',
  'Europe/Madrid': 'Spain',
  'Europe/Rome': 'Italy',
  'Europe/Athens': 'Greece',
  'Europe/Amsterdam': 'Netherlands',
  'Europe/Brussels': 'Belgium',
  'Europe/Zurich': 'Switzerland',
  'Europe/Vienna': 'Austria',
  'Europe/Prague': 'Czechia',
  'Europe/Warsaw': 'Poland',
  'Europe/Budapest': 'Hungary',
  'Europe/Copenhagen': 'Denmark',
  'Europe/Stockholm': 'Sweden',
  'Europe/Oslo': 'Norway',
  'Europe/Helsinki': 'Finland',
  'Atlantic/Reykjavik': 'Iceland',
  'Europe/Dublin': 'Ireland',
  'Europe/Berlin': 'Germany',
  'Europe/Istanbul': 'Turkey',
  'Asia/Istanbul': 'Turkey',
  'Asia/Kolkata': 'India',
  'Asia/Bangkok': 'Thailand',
  'Asia/Phnom_Penh': 'Cambodia',
  'Asia/Ho_Chi_Minh': 'Vietnam',
  'Asia/Taipei': 'Taiwan',
  'Asia/Singapore': 'Singapore',
  'Asia/Hong_Kong': 'Hong Kong',
  'Asia/Kuala_Lumpur': 'Malaysia',
  'Asia/Makassar': 'Indonesia',
  'Asia/Tokyo': 'Japan',
  'Asia/Seoul': 'South Korea',
  'Australia/Sydney': 'Australia',
  'Australia/Brisbane': 'Australia',
  'Australia/Perth': 'Australia',
  'Australia/Adelaide': 'Australia',
  'Pacific/Auckland': 'New Zealand',
  'Pacific/Chatham': 'New Zealand',
  'Pacific/Fiji': 'Fiji',
  'Pacific/Tahiti': 'French Polynesia',
  'Pacific/Apia': 'Samoa',
  'Pacific/Noumea': 'New Caledonia',
  'America/Argentina/Buenos_Aires': 'Argentina',
  'Africa/Cairo': 'Egypt',
  'Africa/Johannesburg': 'South Africa',
  'Africa/Casablanca': 'Morocco',
  'America/Mexico_City': 'Mexico',
  'America/Sao_Paulo': 'Brazil',
  // The lesser traveled zones AIRPORT_ZONES and CITY_ZONES gained in
  // the simulated traveler rounds (Nov 30, 2026) were missing here,
  // so an endpoint resolved only by its zone (Accra, Nuuk, Almaty)
  // read as an unknown route and kept the international buffer even
  // on a same country hop (code pass round 2, slice 2, Claude 29).
  // With these, the table covers every zone the two tz tables name.
  'Atlantic/Faroe': 'Faroe Islands',
  'America/Nuuk': 'Greenland',
  'America/Scoresbysund': 'Greenland',
  'Asia/Almaty': 'Kazakhstan',
  'Asia/Aqtau': 'Kazakhstan',
  'Asia/Tashkent': 'Uzbekistan',
  'Asia/Samarkand': 'Uzbekistan',
  'Africa/Accra': 'Ghana',
  'Africa/Sao_Tome': 'Sao Tome and Principe',
};

// The country one flight endpoint sits in, from the first source that
// knows it: the readiness country tables (airport code, then city
// name), then the endpoint's IANA zone. Null when nothing knows it.
function flightEndpointCountry(
  code: string | undefined,
  city: string | undefined,
): string | null {
  const byCode = countryForCode(code);
  if (byCode) return byCode;
  const byCity = countryForPlace(city);
  if (byCity) return byCity;
  const codeZone = code ? zoneFor(code) : null;
  if (codeZone && ZONE_COUNTRY[codeZone]) return ZONE_COUNTRY[codeZone];
  const cityZone = city ? zoneForCity(city) : null;
  if (cityZone && ZONE_COUNTRY[cityZone]) return ZONE_COUNTRY[cityZone];
  return null;
}

/**
 * How an inferred flight buffer kind is known (code pass round 2,
 * slice 2, Claude 28 with GPT 20). 'known-domestic' and
 * 'known-international': both endpoints resolved to a country, so
 * the route itself decided. 'unknown-route': at least one endpoint
 * would not resolve, and the international buffer is the
 * conservative default, not an identified route. The distinction
 * rides on the result so a surface can present a fallback as a
 * fallback.
 */
export type BufferProvenance = 'known-domestic' | 'known-international' | 'unknown-route';

export interface BufferInference {
  kind: BufferKind;
  /** Null for non flight kinds: no route was inferred. */
  provenance: BufferProvenance | null;
}

export function inferBuffer(item: Item): BufferInference {
  const subtype = item.booking?.subtype;
  if (subtype === 'flight') {
    // Domestic when both endpoints resolve to the same country; a
    // Phoenix to Denver hop earns the domestic buffer and its honest
    // why line. Anything unresolved keeps the international buffer:
    // the longer lead is the safe error, and an unknown endpoint
    // proves nothing about the route. The provenance records which
    // of those two roads produced the kind.
    const b = item.booking;
    const from = b ? flightEndpointCountry(b.fromCode, b.fromCity) : null;
    const to = b ? flightEndpointCountry(b.toCode, b.toCity) : null;
    if (from !== null && to !== null) {
      return from === to
        ? { kind: 'airportDomestic', provenance: 'known-domestic' }
        : { kind: 'airportInternational', provenance: 'known-international' };
    }
    return { kind: 'airportInternational', provenance: 'unknown-route' };
  }
  if (subtype === 'transport') return { kind: 'station', provenance: null };
  return { kind: 'default', provenance: null };
}

export function inferBufferKind(item: Item): BufferKind {
  return inferBuffer(item).kind;
}

export function firstNonEmpty(...values: (string | null | undefined)[]): string | null {
  for (const value of values) {
    if (value && value.trim() !== '') return value;
  }
  return null;
}

export function placeQueryFor(item: Item): string | null {
  const b = item.booking;
  if (b) {
    if (b.subtype === 'flight') return firstNonEmpty(b.fromCode, b.address, b.fromCity, item.title);
    return firstNonEmpty(b.address, item.title);
  }
  return firstNonEmpty(item.title);
}

const ISO_DATETIME_PARTS =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Parse a stored UTC instant under one strict contract (code pass
 * round 2, slice 2, Claude 30 / GPT 19), matching the strictness
 * checks.ts applies to instants and dates:
 *
 * - An explicit offset is required. The old silent repair, reading
 *   an offsetless string as UTC, is gone: a departureUtc stored in
 *   local time by mistake became a confident UTC anchor, and no
 *   caller could tell the repair had happened. An offsetless
 *   string now reads as unparseable, and the flight's leave by
 *   answers unknown with reason 'departure-unparseable' instead.
 * - The calendar fields round trip. Date.parse and Date.UTC
 *   normalize impossible values (Feb 30 rolls into March, hour 25
 *   into the next day) instead of rejecting them, so the instant
 *   is accepted only when every printed field survives the trip
 *   through the epoch and back in the string's own offset frame
 *   (the checks.ts utcMidnightMs discipline).
 */
export function parseUtcInstant(iso: string): number | null {
  const s = iso.trim();
  const m = ISO_DATETIME_PARTS.exec(s);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6] ?? 0);
  const fractionMs = Number((m[7] ?? '0').padEnd(3, '0'));
  const offset = m[8];
  let offsetMin = 0;
  if (offset !== 'Z') {
    const oh = Number(offset.slice(1, 3));
    const om = Number(offset.slice(4, 6));
    if (oh > 23 || om > 59) return null;
    offsetMin = (offset.startsWith('-') ? -1 : 1) * (oh * 60 + om);
  }
  const ms =
    Date.UTC(year, month - 1, day, hour, minute, second, fractionMs) - offsetMin * 60_000;
  const back = new Date(ms + offsetMin * 60_000);
  if (
    back.getUTCFullYear() !== year ||
    back.getUTCMonth() !== month - 1 ||
    back.getUTCDate() !== day ||
    back.getUTCHours() !== hour ||
    back.getUTCMinutes() !== minute ||
    back.getUTCSeconds() !== second
  ) {
    return null;
  }
  return ms;
}

type Anchor =
  | { type: 'local'; startMin: number }
  | { type: 'utc'; startMs: number }
  | { type: 'missing'; frame: LeaveByFrame; reason: UnknownReason };

function anchorOf(item: Item): Anchor {
  const b = item.booking;
  if (b && b.subtype === 'flight' && typeof b.departureUtc === 'string' && b.departureUtc.trim() !== '') {
    const ms = parseUtcInstant(b.departureUtc);
    if (ms === null) return { type: 'missing', frame: 'utc', reason: 'departure-unparseable' };
    return { type: 'utc', startMs: ms };
  }
  if (item.startMin === null || !Number.isFinite(item.startMin)) {
    return { type: 'missing', frame: 'local', reason: 'no-start-time' };
  }
  return { type: 'local', startMin: item.startMin };
}

function resolveBuffer(item: Item, leg: LegInput, profile: BufferProfile): BufferProfile & { kind: BufferKind; minutes: number; source: BufferSource; provenance: BufferProvenance | null } {
  // A buffer kind outside the known set (legacy or hand edited data)
  // would read undefined minutes out of the profile. Treat it as absent
  // and fall back to the inferred kind instead.
  const legKind =
    leg.bufferKind && (BUFFER_KINDS as readonly string[]).includes(leg.bufferKind)
      ? leg.bufferKind
      : undefined;
  if (isValidMinutes(leg.bufferMin)) {
    // The minutes are the leg's own; the kind, when the leg names
    // none, is still inferred, and its provenance rides along.
    if (legKind) {
      return { ...profile, kind: legKind, minutes: leg.bufferMin, source: 'leg-minutes', provenance: null };
    }
    const inferred = inferBuffer(item);
    return {
      ...profile,
      kind: inferred.kind,
      minutes: leg.bufferMin,
      source: 'leg-minutes',
      provenance: inferred.provenance,
    };
  }
  if (legKind) {
    return { ...profile, kind: legKind, minutes: profile[legKind], source: 'leg-kind', provenance: null };
  }
  const inferred = inferBuffer(item);
  return {
    ...profile,
    kind: inferred.kind,
    minutes: profile[inferred.kind],
    source: inferred.kind === 'default' ? 'default' : 'inferred',
    provenance: inferred.provenance,
  };
}

/**
 * The known status from lateness and the whole minutes remaining.
 * Late wins outright; short of late, zero whole minutes remaining
 * (the exact leave by minute, or inside the final minute where the
 * fractional remainder floors to zero) is 'leave-now', never
 * 'on-time'. Every construction site goes through this one rule so
 * the frames and the all in path cannot drift apart on it.
 */
function knownStatus(late: boolean, minutesUntilLeave: number): LeaveByKnown['status'] {
  if (late) return 'late';
  return minutesUntilLeave === 0 ? 'leave-now' : 'on-time';
}

export function computeLeaveBy(item: Item, leg: LegInput, ctx: LeaveByContext): LeaveByResult {
  const profile = resolveBufferProfile(ctx.profile);
  const resolved = resolveBuffer(item, leg, profile);
  const pacing: Pacing = ctx.pacing && isPacing(ctx.pacing) ? ctx.pacing : 'balanced';
  // Pacing scales the resolved buffer minutes (whatever their source)
  // and nothing else. Balanced reproduces the unscaled minutes exactly.
  const buffer = { ...resolved, minutes: scaleBufferMinutes(resolved.minutes, pacing) };
  const profileOverridden = isValidMinutes(ctx.profile?.[buffer.kind]);
  const breakdownFor = (travelMin: number | null): LeaveByBreakdown => ({
    travelMin,
    bufferMin: buffer.minutes,
    bufferKind: buffer.kind,
    profileName: profileNameForBufferKind(buffer.kind),
    pacing,
    // On an unknown result travelMin here is null, so the travel label
    // honestly reads "travel time unknown" even when a figure was
    // supplied for an anchor that could not be used.
    travelSourceLabel: travelSourceLabelFor(travelMin, leg.travelSource),
    bufferSourceLabel: bufferSourceLabelFor({
      source: buffer.source,
      profileName: profileNameForBufferKind(buffer.kind),
      pacing,
      profileOverridden,
    }),
    travelProviderId:
      travelMin === null ? (leg.travelSource?.providerId ?? null) : (leg.travelSource?.providerId ?? null),
    travelFetchedAtISO: travelFetchedAtISOOf(leg.travelSource),
  });
  // The frame follows the anchor actually used, not the item subtype:
  // a flight with no departureUtc falls back to a local startMin anchor,
  // and its leave by is a local minute, not a UTC instant.
  const anchor = anchorOf(item);
  const frame: LeaveByFrame = anchor.type === 'missing' ? anchor.frame : anchor.type;
  const common: LeaveByCommon = {
    itemId: item.id,
    frame,
    bufferKind: buffer.kind,
    bufferMin: buffer.minutes,
    bufferSource: buffer.source,
    bufferProvenance: buffer.provenance,
    breakdown: breakdownFor(isValidMinutes(leg.travelMin) ? leg.travelMin : null),
  };
  if (anchor.type === 'missing') {
    return {
      ...common,
      // Unknown result: the breakdown carries no travel figure, even
      // though the result's own travelMin keeps the supplied input.
      breakdown: breakdownFor(null),
      status: 'unknown',
      reason: anchor.reason,
      travelMin: isValidMinutes(leg.travelMin) ? leg.travelMin : null,
      leaveByMin: null,
      leaveByUtc: null,
      lateOnBufferAlone: false,
    };
  }
  if (!isValidMinutes(leg.travelMin)) {
    const leaveByWithoutTravel =
      anchor.type === 'local' ? anchor.startMin - buffer.minutes : anchor.startMs / 60_000 - buffer.minutes;
    const nowInMinutes = anchor.type === 'local' ? ctx.nowMin : ctx.nowUtcMs / 60_000;
    return {
      ...common,
      breakdown: breakdownFor(null),
      status: 'unknown',
      reason: 'travel-time-unknown',
      travelMin: null,
      leaveByMin: null,
      leaveByUtc: null,
      lateOnBufferAlone: nowInMinutes > leaveByWithoutTravel,
    };
  }
  const travel = leg.travelMin;
  const leadMin = Math.ceil(travel + buffer.minutes);
  if (anchor.type === 'local') {
    const leaveByMin = anchor.startMin - leadMin;
    const diff = ctx.nowMin - leaveByMin;
    const late = diff > 0;
    const minutesUntilLeave = late ? 0 : Math.max(0, Math.floor(-diff));
    return {
      ...common,
      status: knownStatus(late, minutesUntilLeave),
      travelMin: travel,
      leadMin,
      leaveByMin,
      leaveByUtc: null,
      minutesUntilLeave,
      overrunMin: late ? Math.ceil(diff) : 0,
    };
  }
  const leaveByMs = anchor.startMs - leadMin * 60_000;
  const diffMs = ctx.nowUtcMs - leaveByMs;
  const late = diffMs > 0;
  const minutesUntilLeave = late ? 0 : Math.max(0, Math.floor(-diffMs / 60_000));
  return {
    ...common,
    status: knownStatus(late, minutesUntilLeave),
    travelMin: travel,
    leadMin,
    leaveByMin: null,
    leaveByUtc: new Date(leaveByMs).toISOString(),
    minutesUntilLeave,
    overrunMin: late ? Math.ceil(diffMs / 60_000) : 0,
  };
}

// ---------------------------------------------------------------------------
// The all in lead: the ONE leave by derivation every surface shares.
//
// An item can carry its own all in lead (item.leaveByBufferMin): the
// parser auto assigns 120 to parsed flights, startup assigns 120 to
// startup created flights, and the sample flight carries 150. That
// number is the whole lead, travel and buffer together, exactly as
// this module's header states: it must never be added on top of a
// travel figure. The Next card, the day list, and the leg card all
// read the leave by through the functions below, so they can never
// disagree: when an item carries an all in lead, its leave by is
// startMin minus that lead, scaled by pacing, and the breakdown is
// the buffer only form the Next card has always printed (the lead is
// one number; no separate travel figure exists to state).
//
// The leg card once bypassed this derivation and ran computeLeaveBy
// with whatever travel minutes the seam returned: for the sample
// flight the seam had none, so the leg card read "unknown" while the
// Next card, using the lead, read a real time for the same flight
// (phase 1 capture). leaveByForItem is the single entry point: the
// all in lead wins when the item carries one, and computeLeaveBy is
// only for items that carry none.
// ---------------------------------------------------------------------------

/** The all in lead leave by minute for an item, or null when the
 *  item has no start time. defaultBufferMin applies only when the
 *  item carries no lead of its own. */
export function allInLeaveByMin(
  item: Item,
  defaultBufferMin: number,
  pacing: Pacing = 'balanced',
): number | null {
  if (item.startMin === null || !Number.isFinite(item.startMin)) return null;
  return item.startMin - scaleBufferMinutes(item.leaveByBufferMin ?? defaultBufferMin, pacing);
}

/** The breakdown for an all in lead leave by: buffer only, travel
 *  stated as unknown, because the lead is a single number and no
 *  travel component was ever computed separately. The basis wording
 *  is neutral: a lead's mere presence never proves the traveler set
 *  it (the parser and startup assign leads automatically). */
export function allInLeaveByBreakdown(
  item: Item,
  defaultBufferMin: number,
  pacing: Pacing = 'balanced',
): LeaveByBreakdown {
  return {
    travelMin: null,
    bufferMin: scaleBufferMinutes(item.leaveByBufferMin ?? defaultBufferMin, pacing),
    bufferKind: 'default',
    profileName: profileNameForBufferKind('default'),
    pacing,
    travelSourceLabel: travelSourceLabelFor(null),
    bufferSourceLabel: bufferSourceLabelFor({
      profileName: profileNameForBufferKind('default'),
      pacing,
      basis:
        item.leaveByBufferMin !== null && item.leaveByBufferMin !== undefined
          ? 'buffer set for this stop'
          : 'profile default',
    }),
    travelProviderId: null,
    travelFetchedAtISO: null,
  };
}

/**
 * The shared leave by for one item, for every surface. When the item
 * carries its own all in lead and a start time, the result is the
 * all in derivation above (frame 'local', read off startMin, exactly
 * the minute derive.leaveByMin reports to the Next card). The
 * result's travelMin is 0 on that path: the lead has no separate
 * travel component, leadMin is the whole lead, and the breakdown's
 * travelMin (null) is the printed truth. Items with no lead of their
 * own go through computeLeaveBy unchanged.
 */
export function leaveByForItem(item: Item, leg: LegInput, ctx: LeaveByContext): LeaveByResult {
  const pacing: Pacing = ctx.pacing && isPacing(ctx.pacing) ? ctx.pacing : 'balanced';
  if (
    isValidMinutes(item.leaveByBufferMin) &&
    item.startMin !== null &&
    Number.isFinite(item.startMin)
  ) {
    const leadMin = scaleBufferMinutes(item.leaveByBufferMin, pacing);
    const leaveByMin = item.startMin - leadMin;
    const diff = ctx.nowMin - leaveByMin;
    const late = diff > 0;
    const minutesUntilLeave = late ? 0 : Math.max(0, Math.floor(-diff));
    return {
      itemId: item.id,
      frame: 'local',
      bufferKind: 'default',
      bufferMin: leadMin,
      // The lead is the item's own all in number, not minutes a leg
      // supplied: 'item-lead', never 'leg-minutes' (Claude 27). No
      // route inference ran on this path, so no provenance either.
      bufferSource: 'item-lead',
      bufferProvenance: null,
      breakdown: allInLeaveByBreakdown(item, item.leaveByBufferMin, pacing),
      status: knownStatus(late, minutesUntilLeave),
      travelMin: 0,
      leadMin,
      leaveByMin,
      leaveByUtc: null,
      minutesUntilLeave,
      overrunMin: late ? Math.ceil(diff) : 0,
    };
  }
  return computeLeaveBy(item, leg, ctx);
}

/**
 * The why line for a leave by, in plain words, with each component's
 * source label (round 2, item 10d), e.g. "Leave by 7:40 AM: 25 min
 * travel (OSRM routing, OpenStreetMap data, driving route; fetch time
 * not recorded, so not shown as live) + 20 min international airport
 * buffer (profile default for this booking type, scaled by Balanced
 * pacing)". leaveByLabel is the surface's own leave by wording (with
 * its time and any UTC marker). When the travel component is unknown
 * the line states that ("travel time unknown") and gives only the
 * buffer figure it does know; callers whose leave by itself is unknown
 * omit the line instead of calling this.
 *
 * Contract: this line prints exactly what the breakdown carries, no
 * more and no less. computeLeaveBy guarantees that an unknown result's
 * breakdown carries no travel figure (its breakdown.travelMin is null),
 * so a why line built from an unknown result's breakdown can only ever
 * be the buffer only form. Hand built breakdowns without source labels
 * get the same labels derived from their own fields: a travel figure
 * with no recorded source is labelled source not recorded, never live.
 */
export function leaveByWhyLine(breakdown: LeaveByBreakdown, leaveByLabel: string): string {
  const travelLabel =
    breakdown.travelMin === null
      ? 'travel time unknown'
      : (breakdown.travelSourceLabel ??
        travelSourceLabelFor(breakdown.travelMin, {
          providerId: breakdown.travelProviderId ?? null,
          fetchedAtISO: breakdown.travelFetchedAtISO ?? null,
        }));
  const bufferLabel =
    breakdown.bufferSourceLabel ??
    bufferSourceLabelFor({ profileName: breakdown.profileName, pacing: breakdown.pacing });
  if (breakdown.travelMin !== null) {
    return (
      leaveByLabel +
      ': ' +
      durationWords(breakdown.travelMin) +
      ' travel (' +
      travelLabel +
      ') + ' +
      durationWords(breakdown.bufferMin) +
      ' ' +
      breakdown.profileName +
      ' (' +
      bufferLabel +
      ')'
    );
  }
  return (
    leaveByLabel +
    ': ' +
    travelLabel +
    ' + ' +
    durationWords(breakdown.bufferMin) +
    ' ' +
    breakdown.profileName +
    ' (' +
    bufferLabel +
    ')'
  );
}

// Next planned timed anchor or booking that has not started yet, at or after
// atMin. Uses timedItems from derive.ts, so bench and dropped items are skipped.
// Pass branch filtered items (visibleUnderBranch) when a selection applies.

export function nextDeparture(items: Item[], atMin: number): Item | null {
  for (const item of timedItems(items)) {
    if (item.status !== 'planned') continue;
    if ((item.startMin ?? 0) >= atMin) return item;
  }
  return null;
}

// Convenience for the today view. legFor supplies already resolved travel
// minutes (see resolveTravelMin in services/travel-time.ts). The result
// goes through leaveByForItem, the single entry point above: calling
// computeLeaveBy directly here bypassed the all in lead, so an item
// carrying one read a real leave by on the Next card (derive.leaveByMin)
// and unknown, or a different minute, on this path for the same item.

export function leaveByForNext(
  items: Item[],
  legFor: (item: Item) => LegInput,
  ctx: LeaveByContext,
): LeaveByResult | null {
  const next = nextDeparture(items, ctx.nowMin);
  if (!next) return null;
  return leaveByForItem(next, legFor(next), ctx);
}
