// Per edition live links: a family link and a safety buddy link for one
// trip, each its own share link record, each revocable on its own.
//
// A link does not point at the trip. It CARRIES its edition's payload:
// the exact object the edition builder produced (buildFamilyEdition /
// buildSafetyBuddyEdition in core/editions.ts), which is itself built
// field by field from that audience's allowlist and has already passed
// that builder's fail closed scans. The raw trip is never copied into a
// link, and this module adds a second, independent needle scan over the
// built payload before any link record exists (see
// assertEditionPayloadSafe), so a leak in a payload fails the creation
// closed instead of reaching a viewer.
//
// The edition kind rides inside the share link record itself (the
// `edition` field, with the payload under `payload`). Share links are
// server authoritative commands whose payload is opaque jsonb (see
// services/supabase-store.ts createShareLink / revokeShareLink), so no
// schema change and no new command are needed: creation and revocation
// go through exactly the same rpc path as the full share link, one
// record per edition, and revoking one record cannot touch another.
//
// The full share link is a different record again (no edition marker),
// so the three links live and die independently.
import {
  buildFamilyEdition,
  buildSafetyBuddyEdition,
  editionSnapshotLines,
  type BuddyEditionsInput,
  type EditionSnapshotLabel,
  type FamilyEdition,
  type SafetyBuddyEdition,
} from './editions';
import { ShareSafetyError, isRealIsoDate, shareTextFindings, type ShareFinding } from './share';
import type { ShareLink } from './types';

export type EditionKind = 'family' | 'buddy';

export const EDITION_KINDS: readonly EditionKind[] = ['family', 'buddy'];

// The payload a link carries: the built edition, tagged with its kind.
// A discriminated union, so a family payload can never be mistaken for
// a buddy payload (their field sets differ on purpose).
export type EditionSharePayload =
  | ({ readonly edition: 'family' } & FamilyEdition)
  | ({ readonly edition: 'buddy' } & SafetyBuddyEdition);

export interface EditionShareLink extends ShareLink {
  readonly edition: EditionKind;
  readonly payload: EditionSharePayload;
}

// --- The second scan -------------------------------------------------------
// The edition builders already fail closed. This scan re-checks the
// BUILT payload against the trip's own secret strings, independently of
// how the payload was produced, because the payload is what leaves the
// device. Both sides are folded the way editions.ts folds (NFKC,
// invisible characters stripped, case folded, and every non alphanumeric
// character removed, punctuation included), so an obfuscated secret
// still matches.

const INVISIBLE_CHARS =
  /[\u00AD\u034F\u180E\u200B-\u200D\u2060-\u2064\uFEFF\u{E0000}-\u{E007F}]/gu;

function fold(s: string): string {
  return s
    .normalize('NFKC')
    .replace(INVISIBLE_CHARS, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function collectStrings(v: unknown, out: string[]): void {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => collectStrings(x, out));
  else if (typeof v === 'object' && v !== null) {
    for (const k of Object.keys(v)) collectStrings((v as Record<string, unknown>)[k], out);
  }
}

function collectKeys(v: unknown, out: string[]): void {
  if (Array.isArray(v)) v.forEach((x) => collectKeys(x, out));
  else if (typeof v === 'object' && v !== null) {
    for (const k of Object.keys(v)) {
      out.push(k);
      collectKeys((v as Record<string, unknown>)[k], out);
    }
  }
}

// A booking address is a family secret only when street level (it
// carries a number, or a comma part ends in a street suffix): a place
// name address is city level information the family edition emits by
// design. Same rule as editions.ts.
const STREET_SUFFIX =
  /^(street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|place|pl|terrace|ter|highway|hwy|parkway|pkwy|way|square|sq|circle|cir)$/i;

function isStreetAddress(address: string): boolean {
  if (/\d/.test(address)) return true;
  return address.split(',').some((part) => {
    const words = part.trim().split(/\s+/).filter(Boolean);
    const last = (words[words.length - 1] ?? '').replace(/\.$/, '');
    return STREET_SUFFIX.test(last);
  });
}

interface TripNeedles {
  // References, providers, street addresses: never in the family payload.
  secrets: string[];
  // Cost and balance due values, in stored and two decimal forms, four
  // or more folded characters: never in either payload (money is not
  // part of the family or the buddy field set).
  money: string[];
}

function tripNeedles(input: BuddyEditionsInput): TripNeedles {
  const secrets = new Set<string>();
  const money = new Set<string>();
  for (const item of input.items) {
    if (item.tripId !== input.trip.id) continue;
    if (item.booking !== null) {
      for (const s of [item.booking.reference, item.booking.provider]) {
        const t = s.trim();
        if (t.length > 0) secrets.add(fold(t));
      }
      const address = item.booking.address.trim();
      if (address.length > 0 && isStreetAddress(address)) secrets.add(fold(address));
    }
    const amounts: number[] = [];
    if (item.costAmount !== null) amounts.push(item.costAmount);
    const balanceDue = item.booking?.balanceDueAmount;
    if (typeof balanceDue === 'number') amounts.push(balanceDue);
    for (const amount of amounts) {
      for (const form of [String(amount), amount.toFixed(2)]) {
        const folded = fold(form);
        if (folded.length >= 4) money.add(folded);
      }
    }
  }
  return { secrets: [...secrets].filter((n) => n.length > 0), money: [...money] };
}

// Payment data has no field in either edition (and none in the data
// model), so any payment shaped key on a payload is a defect, and any
// card shaped digit run in a payload string is one too.
const PAYMENT_KEY = /card|cvv|cvc|iban|payment|accountnumber|routing/i;
// A card shaped digit run: 13 to 19 digits in total (the separator
// after the last digit is not consumed), the full range of real card
// number lengths.
const CARD_RUN = /(?<!\d)(?:\d[\s-]?){12,18}\d(?!\d)/;

// Fail closed over a built edition payload. Throws ShareSafetyError.
//   family: no trip secret (reference, provider, street address), no
//     money value, no payment data, and no string trips the share
//     scanner's patterns (the payload is held to the full share's
//     standard, exactly as its builder holds it).
//   buddy: references, addresses, and contacts are the buddy's field
//     set and are allowed; money values, currency patterns, and
//     payment data are not.
export function assertEditionPayloadSafe(
  payload: EditionSharePayload,
  input: BuddyEditionsInput,
): void {
  const findings: ShareFinding[] = [];
  const needles = tripNeedles(input);
  const strings: string[] = [];
  collectStrings(payload, strings);
  const keys: string[] = [];
  collectKeys(payload, keys);
  for (const key of keys) {
    if (PAYMENT_KEY.test(key)) findings.push({ category: 'unexpected-field', match: key });
  }
  for (const field of strings) {
    if (field.length === 0) continue;
    const hay = fold(field);
    for (const needle of needles.money) {
      if (hay.includes(needle)) findings.push({ category: 'currency', match: needle });
    }
    if (shareTextFindings(field).some((d) => d.startsWith('currency'))) {
      findings.push({ category: 'currency', match: field });
    }
    if (CARD_RUN.test(field)) findings.push({ category: 'reference', match: field });
    if (payload.edition === 'family') {
      for (const needle of needles.secrets) {
        if (hay.includes(needle)) findings.push({ category: 'reference', match: needle });
      }
      for (const d of shareTextFindings(field)) {
        findings.push({ category: 'reference', match: d });
      }
    }
  }
  if (findings.length > 0) throw new ShareSafetyError(findings);
}

// --- Building links ----------------------------------------------------------

// Build one edition's payload from the trip, through its builder and
// the second scan. Throws (fails closed) before any link exists when
// the edition cannot be built safely.
export function buildEditionSharePayload(
  input: BuddyEditionsInput,
  kind: EditionKind,
): EditionSharePayload {
  const payload: EditionSharePayload =
    kind === 'family'
      ? { edition: 'family', ...buildFamilyEdition(input) }
      : { edition: 'buddy', ...buildSafetyBuddyEdition(input) };
  assertEditionPayloadSafe(payload, input);
  return payload;
}

export interface EditionLinkIdentity {
  id: string;
  token: string;
  createdAtISO: string;
  createdBy: string;
}

// A complete share link record for one edition, ready for the existing
// server command path (SupabaseStore.createShareLink) or the local
// store. The payload is built and scanned first; a refusal throws and
// no record is produced.
export function createEditionShareLink(
  input: BuddyEditionsInput,
  kind: EditionKind,
  identity: EditionLinkIdentity,
): EditionShareLink {
  const payload = buildEditionSharePayload(input, kind);
  return {
    id: identity.id,
    tripId: input.trip.id,
    token: identity.token,
    createdAtISO: identity.createdAtISO,
    revoked: false,
    createdBy: identity.createdBy,
    edition: kind,
    payload,
  };
}

// --- Reading links back ------------------------------------------------------

// The payload of a stored link, or null when the link is not an edition
// link or its payload does not check out. Shape is validated field by
// field: every object must carry exactly its edition's key set (no
// missing keys, no extra keys) and every field must have its builder's
// type, nested cutoffs included. Shape alone is not enough, so a
// content pass then scans every payload string (see
// payloadContentSafe): a tampered or foreign payload whose strings
// carry what the edition may never carry fails closed too. The public
// share page renders only what this returns.
//
// The snapshot label is the one optional part. Links created before
// editions carried a snapshot (the master era shape: edition, days, and
// for buddy the contacts, nothing else) stay valid and render
// unlabeled, exactly as they rendered before labels existed. A payload
// that DOES carry a snapshot is held to the full standard: its shape is
// checked exactly, and its semantics too (see snapshotSemanticsValid):
// the edition name must match the payload kind, its sections must come
// from the fixed vocabulary, its flags must agree with the payload it
// labels, and its lines must be the lines regenerated from its own
// fields. A tampered snapshot fails closed.
const PAYLOAD_KEYS: readonly string[] = ['edition', 'days', 'emergencyContacts', 'snapshot'];
const SNAPSHOT_KEYS: readonly string[] = [
  'edition', 'generatedDate', 'tripStartDate', 'tripEndDate', 'includedSections',
  'includesBookingReferences', 'includesBarcodesOrDocumentImages', 'lines',
];
const FAMILY_DAY_KEYS: readonly string[] = ['date', 'title', 'items'];
const BUDDY_DAY_KEYS: readonly string[] = ['date', 'title', 'items', 'bookings'];
const ITEM_KEYS: readonly string[] = ['kind', 'title', 'startLabel', 'endLabel', 'fromCity', 'toCity'];
const BOOKING_KEYS: readonly string[] = [
  'title', 'subtype', 'provider', 'reference', 'address', 'carrier', 'carrierName',
  'flightNumber', 'fromCode', 'toCode', 'fromCity', 'toCity', 'terminal',
  'departureUtc', 'arrivalUtc', 'checkInDate', 'checkOutDate', 'nights',
  'roomType', 'cutoffs',
];
const CUTOFF_KEYS: readonly string[] = ['label', 'atISO'];
// The fixed section vocabulary a family or buddy snapshot may name: the
// day and item sections both editions share, plus the buddy edition's
// booking and contact sections. A section outside this list was not
// named by any builder and marks the snapshot as tampered.
const SNAPSHOT_SECTION_VOCABULARY: readonly string[] = [
  'Dates and day titles',
  'Stop titles',
  'Stop times',
  'City names for stops',
  'Emergency contacts',
  'Booking providers',
  'Booking references',
  'Booking addresses',
  'Flight details',
  'Lodging details',
  'Booking cutoffs',
];


// The semantic pass over a shape valid snapshot, run after the payload
// days have been validated (the references flag is checked against the
// built booking records it labels). Every check fails closed.
function snapshotSemanticsValid(
  payload: Record<string, unknown>,
  kind: EditionKind,
): boolean {
  const snap = payload.snapshot as Record<string, unknown>;
  // The edition value must match the payload kind: a family payload
  // carrying a buddy (or any other) edition's name is tampered.
  const expectedEdition = kind === 'family' ? 'Share with family' : 'Share with a trusted contact';
  if (snap.edition !== expectedEdition) return false;
  // The three dates must be real calendar dates, not merely date
  // shaped: a shape check alone accepts 2027-02-30 and month 13.
  // isRealIsoDate (core/share.ts) round trips through Date.UTC and
  // rejects impossible dates. The trip range must not run backwards
  // either; ISO dates order correctly as strings.
  const generatedDate = snap.generatedDate;
  const tripStartDate = snap.tripStartDate;
  const tripEndDate = snap.tripEndDate;
  if (
    !isRealIsoDate(generatedDate) ||
    !isRealIsoDate(tripStartDate) ||
    !isRealIsoDate(tripEndDate) ||
    tripEndDate < tripStartDate
  ) {
    return false;
  }
  const sections = snap.includedSections as string[];
  if (sections.some((s) => !SNAPSHOT_SECTION_VOCABULARY.includes(s))) return false;
  if (new Set(sections).size !== sections.length) return false;
  // No key in a shape valid payload can name a barcode or a document
  // image (every object's key set is exact), so that flag can only
  // ever be false here; a true value is a false flag.
  if (snap.includesBarcodesOrDocumentImages !== false) return false;
  // The references flag must agree with the payload by value: true
  // exactly when a built buddy booking carries a non empty reference
  // (family payloads carry no references at all, so theirs is false).
  let hasReference = false;
  if (kind === 'buddy') {
    for (const day of payload.days as { bookings: { reference: string }[] }[]) {
      if (day.bookings.some((b) => b.reference !== '')) hasReference = true;
    }
  }
  if (snap.includesBookingReferences !== hasReference) return false;
  // The lines must be exactly the lines regenerated from the snapshot's
  // own validated fields. Stored free text is never trusted: arbitrary
  // lines, or lines that disagree with the fields they sit beside, fail.
  const expectedLines = editionSnapshotLines(snap as unknown as EditionSnapshotLabel);
  const lines = snap.lines as string[];
  if (lines.length !== expectedLines.length) return false;
  if (lines.some((l, i) => l !== expectedLines[i])) return false;
  return true;
}
const PAYLOAD_ITEM_KINDS: readonly string[] = ['anchor', 'bench', 'booking'];
const PAYLOAD_BOOKING_SUBTYPES: readonly string[] = ['flight', 'hotel', 'tour', 'transport', 'other'];
// The booking fields that are a string when present and null otherwise.
const BOOKING_NULLABLE_STRING_KEYS: readonly string[] = [
  'carrier', 'carrierName', 'flightNumber', 'fromCode', 'toCode', 'fromCity',
  'toCity', 'terminal', 'departureUtc', 'arrivalUtc', 'checkInDate',
  'checkOutDate', 'roomType',
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function hasExactKeys(obj: Record<string, unknown>, allowed: readonly string[]): boolean {
  const keys = Object.keys(obj);
  return keys.length === allowed.length && keys.every((k) => allowed.includes(k));
}

function isStringOrNull(v: unknown): boolean {
  return v === null || typeof v === 'string';
}

// The content pass over a shape valid payload's strings. It has no trip
// to compare against (a stored link is all the reader holds), so it
// runs the pattern scans the builders run:
//   family: no string may trip the share scanner at all (references,
//     street addresses, phone numbers, money, card runs), exactly the
//     standard the family builder holds its output to.
//   buddy: references, addresses, and contacts are the buddy's field
//     set, so only money (currency findings) and card runs fail it.
function payloadContentSafe(payload: Record<string, unknown>, kind: EditionKind): boolean {
  const strings: string[] = [];
  collectStrings(payload, strings);
  for (const field of strings) {
    if (CARD_RUN.test(field)) return false;
    const findings = shareTextFindings(field);
    if (kind === 'family' && findings.length > 0) return false;
    if (kind === 'buddy' && findings.some((d) => d.startsWith('currency'))) return false;
  }
  return true;
}

export function editionPayloadFromLink(link: ShareLink): EditionSharePayload | null {
  const candidate = link as Partial<EditionShareLink>;
  if (candidate.edition !== 'family' && candidate.edition !== 'buddy') return null;
  const kind = candidate.edition;
  const payload: unknown = candidate.payload;
  if (!isRecord(payload)) return null;
  if (payload.edition !== kind) return null;
  // The snapshot is optional (see the note above): a payload without
  // one is the pre existing master era shape and stays valid; a payload
  // with one must carry exactly the snapshot key set and field types.
  const hasSnapshot = 'snapshot' in payload;
  const payloadKeys = hasSnapshot
    ? kind === 'family'
      ? ['edition', 'days', 'snapshot']
      : PAYLOAD_KEYS
    : kind === 'family'
      ? ['edition', 'days']
      : ['edition', 'days', 'emergencyContacts'];
  if (!hasExactKeys(payload, payloadKeys)) return null;
  if (hasSnapshot) {
    if (!isRecord(payload.snapshot) || !hasExactKeys(payload.snapshot, SNAPSHOT_KEYS)) return null;
    if (
      typeof payload.snapshot.edition !== 'string' ||
      typeof payload.snapshot.generatedDate !== 'string' ||
      typeof payload.snapshot.tripStartDate !== 'string' ||
      typeof payload.snapshot.tripEndDate !== 'string' ||
      !Array.isArray(payload.snapshot.includedSections) ||
      !payload.snapshot.includedSections.every((s) => typeof s === 'string') ||
      typeof payload.snapshot.includesBookingReferences !== 'boolean' ||
      typeof payload.snapshot.includesBarcodesOrDocumentImages !== 'boolean' ||
      !Array.isArray(payload.snapshot.lines) ||
      !payload.snapshot.lines.every((s) => typeof s === 'string')
    ) {
      return null;
    }
  }
  if (!Array.isArray(payload.days)) return null;
  if (
    kind === 'buddy' &&
    (!Array.isArray(payload.emergencyContacts) ||
      !payload.emergencyContacts.every((c) => typeof c === 'string'))
  ) {
    return null;
  }
  for (const day of payload.days as unknown[]) {
    if (!isRecord(day)) return null;
    if (!hasExactKeys(day, kind === 'family' ? FAMILY_DAY_KEYS : BUDDY_DAY_KEYS)) return null;
    if (typeof day.date !== 'string' || typeof day.title !== 'string') return null;
    if (!Array.isArray(day.items)) return null;
    for (const item of day.items as unknown[]) {
      if (!isRecord(item) || !hasExactKeys(item, ITEM_KEYS)) return null;
      if (typeof item.kind !== 'string' || !PAYLOAD_ITEM_KINDS.includes(item.kind)) return null;
      if (typeof item.title !== 'string') return null;
      if (!isStringOrNull(item.startLabel) || !isStringOrNull(item.endLabel)) return null;
      if (!isStringOrNull(item.fromCity) || !isStringOrNull(item.toCity)) return null;
    }
    if (kind === 'buddy') {
      if (!Array.isArray(day.bookings)) return null;
      for (const booking of day.bookings as unknown[]) {
        if (!isRecord(booking) || !hasExactKeys(booking, BOOKING_KEYS)) return null;
        if (typeof booking.title !== 'string') return null;
        if (
          typeof booking.subtype !== 'string' ||
          !PAYLOAD_BOOKING_SUBTYPES.includes(booking.subtype)
        ) {
          return null;
        }
        if (typeof booking.provider !== 'string') return null;
        if (typeof booking.reference !== 'string') return null;
        if (typeof booking.address !== 'string') return null;
        for (const key of BOOKING_NULLABLE_STRING_KEYS) {
          if (!isStringOrNull(booking[key])) return null;
        }
        if (
          booking.nights !== null &&
          (typeof booking.nights !== 'number' || !Number.isFinite(booking.nights))
        ) {
          return null;
        }
        if (!Array.isArray(booking.cutoffs)) return null;
        for (const cutoff of booking.cutoffs as unknown[]) {
          if (!isRecord(cutoff) || !hasExactKeys(cutoff, CUTOFF_KEYS)) return null;
          if (typeof cutoff.label !== 'string' || typeof cutoff.atISO !== 'string') return null;
        }
      }
    }
  }
  if (hasSnapshot && !snapshotSemanticsValid(payload, kind)) return null;
  if (!payloadContentSafe(payload, kind)) return null;
  return payload as unknown as EditionSharePayload;
}

export function isEditionLink(link: ShareLink, kind?: EditionKind): link is EditionShareLink {
  if (editionPayloadFromLink(link) === null) return false;
  return kind === undefined || (link as EditionShareLink).edition === kind;
}

// --- The public page view ------------------------------------------------------
// The share page renders an edition payload through this view model:
// plain lines per day, composed only of payload strings, so the family
// and buddy pages differ exactly where their field sets differ.

export interface EditionShareDayView {
  readonly date: string;
  readonly title: string;
  readonly lines: readonly string[];
  readonly bookingLines: readonly string[];
}

export interface EditionShareView {
  readonly edition: EditionKind;
  readonly heading: string;
  readonly snapshotLines: readonly string[];
  readonly emergencyContacts: readonly string[];
  readonly days: readonly EditionShareDayView[];
}

export function editionShareView(payload: EditionSharePayload): EditionShareView {
  const days: EditionShareDayView[] = payload.days.map((day) => {
    const lines = day.items.map((i) => {
      const parts: string[] = [];
      if (i.startLabel) {
        parts.push(i.endLabel ? i.startLabel + ' to ' + i.endLabel : i.startLabel);
      }
      parts.push(i.title);
      let line = parts.join(' · ');
      if (i.fromCity && i.toCity) line += ' (' + i.fromCity + ' to ' + i.toCity + ')';
      return line;
    });
    const bookingLines: string[] =
      payload.edition === 'buddy'
        ? (day as SafetyBuddyEdition['days'][number]).bookings.map((b) => {
            const parts: string[] = [b.title];
            if (b.carrier || b.flightNumber) {
              parts.push([b.carrier, b.flightNumber].filter((p) => p).join(' '));
            }
            if (b.fromCode && b.toCode) parts.push(b.fromCode + ' to ' + b.toCode);
            if (b.departureUtc) parts.push('departs ' + b.departureUtc);
            if (b.arrivalUtc) parts.push('arrives ' + b.arrivalUtc);
            if (b.checkInDate) parts.push('check in ' + b.checkInDate);
            if (b.checkOutDate) parts.push('check out ' + b.checkOutDate);
            if (typeof b.nights === 'number') {
              parts.push(b.nights + (b.nights === 1 ? ' night' : ' nights'));
            }
            if (b.roomType) parts.push(b.roomType);
            if (b.provider) parts.push(b.provider);
            if (b.reference) parts.push('ref ' + b.reference);
            if (b.address) parts.push(b.address);
            return parts.join(' · ');
          })
        : [];
    return { date: day.date, title: day.title, lines, bookingLines };
  });
  return {
    edition: payload.edition,
    heading: payload.edition === 'family' ? 'Share with family' : 'Share with a trusted contact',
    // The snapshot lines are regenerated from the validated snapshot
    // fields, never rendered from stored free text. A pre existing
    // payload without a snapshot renders unlabeled, as it always did.
    snapshotLines: payload.snapshot ? editionSnapshotLines(payload.snapshot) : [],
    emergencyContacts: payload.edition === 'buddy' ? payload.emergencyContacts : [],
    days,
  };
}
