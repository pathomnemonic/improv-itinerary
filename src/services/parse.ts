// The parse capability behind one owned interface. Tier 1 is deterministic
// rules (parse/tier1.ts). Tier 2 is an on device model behind one
// interface: the traveler's own phone model (Apple Foundation Models
// on iOS, Gemini Nano on Android) behind the OnDeviceAI bridge plugin
// when the phone has one, or the bundled small model the traveler
// chose to download in Settings (services/bundled-model.ts) when it
// does not. Either way: free, offline, and private, since the text
// never leaves the device. Tier 3 is a small cloud model called through
// the deployed parse-document Supabase edge function, reached only for
// pasted text the earlier tiers could not read, only while online,
// only when a Supabase client is configured, and only for travelers
// with Pro: it is the one parse surface with a real per use cost, so
// it is the app's one Pro gate (services/pro.ts).
//
// Privacy posture: tier 3 receives only the exact text the traveler pasted
// into the import box (or shared into the same review queue). Vault
// documents and photos are never sent. Nothing any model tier returns is
// applied directly: tier 2 and tier 3 output is grounded against the
// pasted text first (parse/model-grounding.ts for tier 2, the edge
// function's own checks for tier 3), and the surviving bookings land in
// the same review queue as tier 1 results; only the traveler's confirm
// writes them to a trip.

import { isLegacyBooking, parseTier1, parseTier1Extended } from '../parse/tier1';
import type { ParsedBooking, ParsedTier1Booking } from '../parse/tier1';
import { verifyModelBookings, verifyDisruptionChange } from '../parse/model-grounding';
import type { VerifiedDisruptionChange } from '../parse/model-grounding';
import type { OnDeviceModel } from './ondevice-ai';
import { createSupabaseClient } from './supabase-client';

export interface ParseOutcome {
  bookings: ParsedBooking[];
  // Tier 1 readings that apply cannot store yet (trains, events),
  // carried separately so the review can show them with their flags
  // instead of the paste silently dropping them (ideal form round 1
  // cross review finding 3, Nov 29, 2026). Never offered to apply:
  // ParseOutcome.bookings remains the only applicable list.
  extras: ParsedTier1Booking[];
  tierUsed: 1 | 2 | 3 | 'none';
  notes: string[];
}

export interface ParseService {
  /**
   * knownCities: the destinations of the trip the text was pasted on,
   * when there is one. Parsed flight cities are validated against
   * them (plus the place catalog) so a destination the catalog does
   * not carry still corroborates its own flights' city names.
   */
  parse(text: string, knownCities?: readonly string[]): Promise<ParseOutcome>;
}

/**
 * The subset of the Supabase client's functions API tier 3 uses. The real
 * client's `functions` object satisfies this shape, and tests inject a
 * fake transport with the same shape.
 */
export interface ParseFunctionTransport {
  invoke(
    functionName: string,
    options: { body: { text: string } },
  ): Promise<{ data: unknown; error: unknown }>;
}

export interface TieredParseServiceOptions {
  /**
   * The functions transport to call. Pass null to disable tier 3 (no
   * configured client). Leave undefined to resolve the app's Supabase
   * client lazily from the build env on first use.
   */
  cloudFunctions?: ParseFunctionTransport | null;
  /** Injectable online check; defaults to navigator.onLine when present. */
  isOnline?: () => boolean;
  /**
   * The on device model for tier 2. Pass null to disable tier 2. Leave
   * undefined to use the Capacitor bridge lazily on first use; on web
   * and on devices without a supported model it reports unavailable
   * and tier 2 is skipped, exactly as the old stub behaved.
   */
  onDevice?: OnDeviceModel | null;
  /**
   * The Pro gate for tier 3, the one parse surface with a real per
   * use cost: tier 3 fires only when this resolves true (the caller
   * has Pro, read through services/pro.ts). Leave undefined to leave
   * tier 3 ungated, as it was before Pro existed. A gate that throws
   * or rejects counts as closed: a broken Pro read must never open
   * the paid tier.
   */
  cloudGate?: () => Promise<boolean>;
}

// Tier 2: the on device model. The bridge is loaded lazily so this
// module carries no static Capacitor dependency (tests and server side
// imports never touch it). Every failure mode (bridge missing, model
// unavailable or still downloadable, model error, reply that grounds
// to nothing) returns null so the caller falls through to tier 3 or
// the ordinary "could not parse this" outcome, byte identical to the
// years when tier 2 was a stub that always returned null.
export async function parseWithOnDeviceModel(
  text: string,
  model?: OnDeviceModel | null,
): Promise<ParsedBooking[] | null> {
  try {
    let resolved = model;
    if (resolved === undefined) {
      // Capability detection picks the on device source: the system
      // model when available, else the bundled downloaded model when
      // its verified file is in place (services/bundled-model.ts).
      // Any failure in that detection falls back to the system bridge
      // alone, which is exactly the pre bundled behavior.
      try {
        const { createParseOnDeviceModel } = await import('./bundled-model-native');
        resolved = await createParseOnDeviceModel();
      } catch {
        const { createOnDeviceModel } = await import('./ondevice-ai');
        resolved = createOnDeviceModel();
      }
    }
    if (!resolved) return null;
    // A downloadable model is never downloaded silently mid parse; the
    // download is the traveler's explicit choice elsewhere. Parsing
    // treats downloadable and downloading as unavailable.
    if ((await resolved.availability()) !== 'available') return null;
    const candidates = await resolved.extractCandidates(text);
    if (candidates.length === 0) return null;
    const verified = verifyModelBookings(candidates, text);
    return verified.length > 0 ? verified : null;
  } catch {
    return null;
  }
}

// The disruption sibling of tier 2: an airline delay, gate change, or
// cancellation message the traveler pasted or shared in. Same bridge,
// same availability rules, same failure posture: anything short of a
// fully grounded change returns null, which is exactly today's
// behavior (the message parses as an ordinary paste and finds no
// booking). A verified change is still only an offer: it lands in the
// change review (services/disruption-review.ts) and applies only on
// the traveler's confirmation.
export async function extractVerifiedDisruption(
  text: string,
  model?: OnDeviceModel | null,
): Promise<VerifiedDisruptionChange | null> {
  try {
    let resolved = model;
    if (resolved === undefined) {
      // Capability detection picks the on device source: the system
      // model when available, else the bundled downloaded model when
      // its verified file is in place (services/bundled-model.ts).
      // Any failure in that detection falls back to the system bridge
      // alone, which is exactly the pre bundled behavior.
      try {
        const { createParseOnDeviceModel } = await import('./bundled-model-native');
        resolved = await createParseOnDeviceModel();
      } catch {
        const { createOnDeviceModel } = await import('./ondevice-ai');
        resolved = createOnDeviceModel();
      }
    }
    if (!resolved) return null;
    if ((await resolved.availability()) !== 'available') return null;
    const candidates = await resolved.extractDisruptionCandidates(text);
    if (candidates.length === 0) return null;
    return verifyDisruptionChange(candidates, text);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringOrNull(value: unknown): value is string | null {
  return typeof value === 'string' || value === null;
}

// The edge function already validates its output against the source text,
// but the client still refuses anything that does not match the
// ParsedBooking shapes before it can reach the review queue.
function asParsedBooking(value: unknown): ParsedBooking | null {
  if (!isRecord(value)) return null;
  if (value.kind === 'flight') {
    const stringFields = [
      'carrier', 'carrierName', 'flightNumber', 'fromCode', 'toCode',
      'fromCity', 'toCity', 'dateIso', 'arriveDateIso', 'terminal', 'reference',
    ];
    if (!stringFields.every((f) => typeof value[f] === 'string')) return null;
    if (!Number.isFinite(value.departMin) || !Number.isFinite(value.arriveMin)) return null;
    if (!isStringOrNull(value.departureUtc) || !isStringOrNull(value.arrivalUtc)) return null;
    return value as unknown as ParsedBooking;
  }
  if (value.kind === 'hotel') {
    const stringFields = [
      'propertyName', 'provider', 'checkInDate', 'checkOutDate', 'reference', 'roomType',
    ];
    if (!stringFields.every((f) => typeof value[f] === 'string')) return null;
    if (!Number.isFinite(value.nights)) return null;
    return value as unknown as ParsedBooking;
  }
  return null;
}

interface CloudParseResult {
  bookings: ParsedBooking[];
  notes: string[];
}

// One call, no retries. Every failure mode (transport error, a miss body
// such as not_configured or no_bookings, malformed data) returns null so
// the caller falls back to the ordinary "could not parse this" outcome.
export async function callCloudParse(
  text: string,
  functions: ParseFunctionTransport,
): Promise<CloudParseResult | null> {
  let data: unknown;
  try {
    const response = await functions.invoke('parse-document', { body: { text } });
    if (response.error) return null;
    data = response.data;
  } catch {
    return null;
  }
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data) as unknown;
    } catch {
      return null;
    }
  }
  if (!isRecord(data) || data.ok !== true || data.tier !== 3) return null;
  if (!Array.isArray(data.bookings)) return null;
  const bookings = data.bookings
    .map(asParsedBooking)
    .filter((b): b is ParsedBooking => b !== null);
  if (bookings.length === 0) return null;
  const notes = Array.isArray(data.notes)
    ? data.notes.filter((n): n is string => typeof n === 'string')
    : [];
  return { bookings, notes };
}

// Tier 3 entry point kept from the stub era: bookings or null. The service
// below uses callCloudParse directly so it can also carry the notes.
export async function parseWithCloudModel(
  text: string,
  functions?: ParseFunctionTransport | null,
): Promise<ParsedBooking[] | null> {
  if (!functions) return null;
  const result = await callCloudParse(text, functions);
  return result ? result.bookings : null;
}

function defaultIsOnline(): boolean {
  // No navigator (tests, server rendering) counts as online; the fake or
  // real transport then decides. A browser that reports offline is
  // believed, and tier 3 is skipped entirely.
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export class TieredParseService implements ParseService {
  private readonly isOnline: () => boolean;
  private cloudFunctions: ParseFunctionTransport | null;
  private cloudResolved: boolean;
  private readonly onDevice: OnDeviceModel | null | undefined;
  private readonly cloudGate: (() => Promise<boolean>) | undefined;

  constructor(options: TieredParseServiceOptions = {}) {
    this.isOnline = options.isOnline ?? defaultIsOnline;
    this.onDevice = options.onDevice;
    this.cloudGate = options.cloudGate;
    if (options.cloudFunctions === undefined) {
      this.cloudFunctions = null;
      this.cloudResolved = false;
    } else {
      this.cloudFunctions = options.cloudFunctions;
      this.cloudResolved = true;
    }
  }

  /** No gate wired counts as open (the pre Pro behavior); a wired
   *  gate that fails counts as closed. */
  private async cloudGateOpen(): Promise<boolean> {
    if (!this.cloudGate) return true;
    try {
      return (await this.cloudGate()) === true;
    } catch {
      return false;
    }
  }

  private resolveCloudFunctions(): ParseFunctionTransport | null {
    if (!this.cloudResolved) {
      this.cloudResolved = true;
      try {
        this.cloudFunctions = createSupabaseClient()?.functions ?? null;
      } catch {
        this.cloudFunctions = null;
      }
    }
    return this.cloudFunctions;
  }

  async parse(text: string, knownCities: readonly string[] = []): Promise<ParseOutcome> {
    const tier1 = parseTier1(text, knownCities);
    // The extended tier 1 run reads the same shapes from the same
    // text. Since the simulated traveler fixes (Nov 30, 2026)
    // every tier 1 shape is an applicable booking (isLegacyBooking
    // covers all five kinds), so the extras list is always empty;
    // the seam stays for any future shape apply cannot store yet.
    const extras = parseTier1Extended(text).bookings.filter((b) => !isLegacyBooking(b));
    if (tier1.bookings.length > 0 || extras.length > 0) {
      return { bookings: tier1.bookings, extras, tierUsed: 1, notes: [] };
    }
    const tier2 = await parseWithOnDeviceModel(text, this.onDevice);
    if (tier2 && tier2.length > 0) {
      return { bookings: tier2, extras: [], tierUsed: 2, notes: [] };
    }
    // Tier 3 trigger, exactly: tier 1 found no bookings, tier 2 is
    // unavailable or found none, the pasted text is not blank, the device
    // reports online, a functions transport is configured, and the Pro
    // gate (when one is wired) is open. One call.
    if (text.trim() !== '' && this.isOnline() && (await this.cloudGateOpen())) {
      const functions = this.resolveCloudFunctions();
      if (functions) {
        const tier3 = await callCloudParse(text, functions);
        if (tier3 && tier3.bookings.length > 0) {
          return { bookings: tier3.bookings, extras: [], tierUsed: 3, notes: tier3.notes };
        }
      }
    }
    return {
      bookings: [],
      extras: [],
      tierUsed: 'none',
      notes: ['No bookings could be read from that text.'],
    };
  }
}
