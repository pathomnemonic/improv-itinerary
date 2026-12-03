// Export editions: one trip, several audiences, one field set each.
//
// Every edition is built field by field from an explicit allowlist for its
// audience. Source objects are never spread, cloned, or copied and then
// stripped, so a field added to types.ts later cannot leak into an edition
// by accident; it arrives only when someone adds it to that edition's
// builder on purpose.
//
// The three audiences, and what each may carry:
//   Family: where the traveler is and when. Titles, day titles, plain clock
//     times, and place names (cities) only. Never costs, booking references,
//     providers, street addresses, item notes, or document ids.
//   Infographic: the family field set, narrowed further. One page for the
//     family chat thread and the fridge: trip title, destinations, the
//     route through the places, and per day the place, the day's start and
//     end, and the anchors and bookings by title and time. Bench items are
//     excluded (it shows the plan, not the options) and private items too,
//     exactly as family. Same exclusions, same fail closed checks.
//   Safety buddy: the family edition plus the operational truth one
//     designated person needs to find the traveler: booking providers,
//     references, flight and stay details, booking addresses, and the
//     traveler's emergency contacts. Still never costs or document ids.
//   Print essentials: the traveler's own paper backup, complete by design.
//     It is generated only on demand and never shared by link. COSTS ARE
//     INCLUDED HERE, deliberately: this is the traveler's complete copy,
//     the dead phone fallback, and a booking line without its price is a
//     worse backup. That inclusion is the one exception to the rule above
//     and applies to this edition only.
//
// The family edition also runs the share sanitizer's safety assertion as a
// backstop: the built family content is projected into a ShareTrip shape
// and assertShareSafe must pass, so a reference or phone number typed into
// an allowlisted title fails the export closed instead of reaching family.
// On top of the pattern scan, the family builder checks every emitted
// text field (titles and city fields) against the trip's own secret
// strings (each booking's reference, address, and provider, and each
// item's cost), because a pattern cannot know that "testref777" typed
// into a title is this trip's reference. The comparison folds both sides
// the way the share scanner folds, so an obfuscated secret still matches.
//
// Eligibility follows the share sanitizer's discipline:
//   Visibility: family, safety buddy, and print are deliberate, on demand
//     exports: the traveler opens the Exports screen, builds one, and
//     sends it to the person it is for. They carry every live item on the
//     day, whatever its visibility flag says. The flag governs the
//     automatic surfaces (the public share link in share.ts, Ghost
//     Trails), not a snapshot the traveler explicitly generates; and
//     because every item is created 'private' by default and nothing in
//     the normal flow flips it, gating these editions on the flag
//     rendered every family and buddy edition empty (the launch capture
//     bug: a 24 item trip exported as "Nothing to show yet."). What
//     protects each audience here is the field allowlist and the fail
//     closed scans below, and those are unchanged. The infographic is
//     the one exception: it keeps the stricter shared only rule, as its
//     builder documents.
//   Branches: an item belonging to a branch is included only when the
//     caller supplies the branch and it has a selection matching the
//     item's option. Without the branch records the editions withhold
//     branch members rather than publishing an unresolved alternative.
//
// This module imports types and the day time derivation only. It does no
// fetching, routing, or rendering (the infographic's SVG renderer lives in
// core/infographic.ts and consumes this module's payload).
import {
  assertShareSafe,
  ShareSafetyError,
  shareTextFindings,
  type ShareFinding,
  type ShareItem,
  type ShareTrip,
} from './share';
import { deriveDayTimes } from './derive';
import { buildPlanB } from './plan-b';
import { minutesToLabel } from './time';
import type {
  BookingCutoff,
  BookingSubtype,
  Branch,
  Check,
  Day,
  Item,
  ItemKind,
  Trip,
} from './types';

export interface EditionsInput {
  trip: Trip;
  days: Day[];
  items: Item[];
  checks: Check[];
  branches?: Branch[];
  /** When this snapshot is being generated, as an ISO instant. Optional:
   * builders stamp the snapshot label with it, defaulting to now. Tests
   * and replays pass it explicitly so the label is deterministic. */
  generatedAtISO?: string;
}

export interface BuddyEditionsInput extends EditionsInput {
  emergencyContacts: string[];
  /** User controlled, per share (owner ruling, Nov 29, 2026): when true,
   * the safety buddy edition is built WITHOUT booking references: every
   * booking record's reference is emptied, the Booking references
   * section is not listed, the snapshot flag reads false, and no booking
   * reference value survives anywhere else in the edition either (see
   * redactBookingReferences). Providers, addresses, and cutoffs
   * stay: only references are stripped. Default false: with the flag
   * off, the buddy edition behaves exactly as it always has,
   * references included. The configurable share (buildShareItinerary)
   * reads this flag too: the strip wins over the share selection's
   * bookingReferences toggle for reference VALUES (the dedicated
   * reference field is emptied and no reference value survives anywhere
   * else in the share), while providers, addresses, and cutoffs in
   * that share stay exactly as the selection dictates. No other
   * edition reads this flag. */
  stripBookingReferences?: boolean;
}

// --- Shared selection helpers ----------------------------------------------
// Editions describe the trip as it currently stands: dropped items are the
// plan that was abandoned, so every edition excludes them.

function tripDays(input: EditionsInput): Day[] {
  return input.days
    .filter((d) => d.tripId === input.trip.id)
    .slice()
    .sort(
      (a, b) =>
        (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
        // Two days can share one date (a travel day split in two).
        // Day carries no sortOrder, so the id is the tiebreaker, the
        // same rule buildBudgetView sorts days by: without it the
        // order of same date days is whatever order the records were
        // handed in, which storage and sync do not canonicalize, and
        // two editions of the same trip could order them differently.
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
}

function compareItems(a: Item, b: Item): number {
  if (a.startMin !== b.startMin) {
    if (a.startMin === null) return 1;
    if (b.startMin === null) return -1;
    return a.startMin - b.startMin;
  }
  return a.sortOrder - b.sortOrder;
}

// A branch member counts as part of the plan only when the branch is
// supplied and its selection names the item's option. Anything else is an
// unresolved alternative and is withheld, the sanitizer's fail closed rule.
function branchResolved(input: EditionsInput, item: Item): boolean {
  if (item.branchId === null) return true;
  const branch = (input.branches ?? []).find(
    (b) => b.id === item.branchId && b.tripId === input.trip.id,
  );
  return (
    branch !== undefined &&
    branch.selectedOptionId !== null &&
    item.branchOptionId === branch.selectedOptionId
  );
}

function liveItemsOnDay(input: EditionsInput, day: Day, sharedOnly: boolean): Item[] {
  return input.items
    .filter(
      (i) =>
        i.tripId === input.trip.id &&
        i.dayId === day.id &&
        i.status !== 'dropped' &&
        (!sharedOnly || i.visibility === 'shared') &&
        branchResolved(input, i),
    )
    .slice()
    .sort(compareItems);
}

// Shared items only. The infographic edition uses this: it is the one
// page summary meant for broad forwarding, so it keeps the stricter rule.
function sharedItemsOnDay(input: EditionsInput, day: Day): Item[] {
  return liveItemsOnDay(input, day, true);
}

// Every live item, whatever its visibility flag: the family, safety
// buddy, and print editions are deliberate on demand exports (see the
// eligibility note at the top of this file).
function allItemsOnDay(input: EditionsInput, day: Day): Item[] {
  return liveItemsOnDay(input, day, false);
}

function bookingsOnDay(input: EditionsInput, day: Day, sharedOnly: boolean): Item[] {
  return liveItemsOnDay(input, day, sharedOnly).filter(
    (i) => i.kind === 'booking' && i.booking !== null,
  );
}

function timeLabel(min: number | null): string | null {
  return min === null ? null : minutesToLabel(min);
}

// The label an untimed item carries where its time would go. An item
// with no set time is a real part of the day ("sometime that day"), and
// printing nothing made it masquerade as a timed row's continuation and
// sort invisibly to the bottom of the list. Timed items keep their
// clock label; untimed items say so. The words are "No set time"
// (iteration 8), the app's one phrase for the fact; the constant
// keeps its name because half the editions code probes against it.
export const ANYTIME_LABEL = 'No set time';

function startLabelFor(min: number | null): string {
  return min === null ? ANYTIME_LABEL : minutesToLabel(min);
}

// --- Snapshot labels ---------------------------------------------------------
// Every generated edition is a dated snapshot, and each one says so, in a
// label block built AFTER the edition payload and FROM that payload: the
// sections named are the fields the built payload actually carries (probed
// from its values and keys, per builder below), the booking reference flag
// is read off the payload's own booking records by VALUE (a record that
// merely carries a reference key with an empty value does not set it:
// family items carry no reference field at all, buddy and print booking
// records do, and the share is probed from its built payload exactly like
// the others, never from the selection it was asked for), and the barcodes
// or document images flag is a key scan of the payload (no edition payload
// carries such a key today; if one ever does, the label flips on its own).
// The key scan matches whole key tokens, never substrings, so a key that
// merely contains a document word inside another word (profile contains
// file) cannot flip it.
// Nothing in a label is a value from the trip beyond its dates: section
// names are the builders' fixed field vocabulary, never item text, so a
// label can name a section without ever echoing a reference, an address,
// or a cost that happens to sit in that section.

export interface EditionSnapshotLabel {
  readonly edition: string;
  readonly generatedDate: string;
  readonly tripStartDate: string;
  readonly tripEndDate: string;
  readonly includedSections: readonly string[];
  readonly includesBookingReferences: boolean;
  readonly includesBarcodesOrDocumentImages: boolean;
  readonly lines: readonly string[];
}

// True only when some record in the payload carries the key with an
// actual non empty string value. Key presence alone proves nothing:
// buddy days always carry a bookings key and print booking lines always
// carry a reference key, even when every value in them is empty. This
// probes values exactly the way the section probes below decide the
// Booking references section (a non empty reference value), so the flag
// and the section list can never disagree.
function payloadHasNonEmptyValue(v: unknown, key: string): boolean {
  if (Array.isArray(v)) return v.some((x) => payloadHasNonEmptyValue(x, key));
  if (typeof v === 'object' && v !== null) {
    return Object.entries(v as Record<string, unknown>).some(
      ([k, x]) =>
        (k === key && typeof x === 'string' && x !== '') ||
        payloadHasNonEmptyValue(x, key),
    );
  }
  return false;
}

// The key tokens that name a barcode or a document image when one stands
// as a whole token of a payload key: documentImage, qrCode, vault_id,
// profileFile. Matching is by whole token (keys split on case boundaries
// and separators), never by substring: profile tokenizes to the single
// token "profile", so the file inside it cannot false positive.
const DOCUMENT_KEY_TOKENS: ReadonlySet<string> = new Set([
  'barcode',
  'barcodes',
  'document',
  'documents',
  'image',
  'images',
  'qr',
  'vault',
  'file',
  'files',
]);

function keyTokens(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .map((t) => t.toLowerCase())
    .filter((t) => t.length > 0);
}

function payloadHasDocumentKey(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(payloadHasDocumentKey);
  if (typeof v === 'object' && v !== null) {
    return Object.entries(v as Record<string, unknown>).some(
      ([k, x]) =>
        keyTokens(k).some((t) => DOCUMENT_KEY_TOKENS.has(t)) || payloadHasDocumentKey(x),
    );
  }
  return false;
}

function generatedDateFor(input: EditionsInput): string {
  const raw = input.generatedAtISO ?? new Date().toISOString();
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : new Date().toISOString().slice(0, 10);
}

export interface SnapshotFacts {
  readonly edition: string;
  readonly tripStartDate: string;
  readonly tripEndDate: string;
  readonly includedSections: readonly string[];
  readonly includesBookingReferences: boolean;
  readonly payload: unknown;
}

// The snapshot lines, composed from the label fields alone. This is the
// single place the wording lives: builders compose their lines through
// it, and readers (the edition link layer) regenerate the lines from a
// stored snapshot's validated fields through it too, so stored free text
// lines are never trusted or rendered as they arrive.
export function editionSnapshotLines(label: {
  readonly edition: string;
  readonly generatedDate: string;
  readonly tripStartDate: string;
  readonly tripEndDate: string;
  readonly includedSections: readonly string[];
  readonly includesBookingReferences: boolean;
  readonly includesBarcodesOrDocumentImages: boolean;
}): string[] {
  return [
    'Snapshot: ' + label.edition,
    'Generated on ' + label.generatedDate + '.',
    label.tripStartDate === label.tripEndDate
      ? 'Covers ' + label.tripStartDate + '.'
      : 'Covers ' + label.tripStartDate + ' to ' + label.tripEndDate + '.',
    label.includedSections.length > 0
      ? 'Includes: ' + label.includedSections.join(', ') + '.'
      : 'Includes: no sections.',
    label.includesBookingReferences
      ? 'Booking references: included in this snapshot.'
      : 'Booking references: not included in this snapshot.',
    label.includesBarcodesOrDocumentImages
      ? 'Barcodes and document images: included in this snapshot.'
      : 'Barcodes and document images: not included in this snapshot.',
    'Later changes to the trip are not included in this snapshot.',
  ];
}

// The one label builder every edition uses. The lines are composed here,
// from the facts, never written out per edition, so the wording cannot
// drift between editions or away from the facts.
export function buildEditionSnapshotLabel(
  input: EditionsInput,
  facts: SnapshotFacts,
): EditionSnapshotLabel {
  const generatedDate = generatedDateFor(input);
  const includesBarcodesOrDocumentImages = payloadHasDocumentKey(facts.payload);
  const lines = editionSnapshotLines({
    edition: facts.edition,
    generatedDate,
    tripStartDate: facts.tripStartDate,
    tripEndDate: facts.tripEndDate,
    includedSections: facts.includedSections,
    includesBookingReferences: facts.includesBookingReferences,
    includesBarcodesOrDocumentImages,
  });
  return {
    edition: facts.edition,
    generatedDate,
    tripStartDate: facts.tripStartDate,
    tripEndDate: facts.tripEndDate,
    includedSections: facts.includedSections.slice(),
    includesBookingReferences: facts.includesBookingReferences,
    includesBarcodesOrDocumentImages,
    lines,
  };
}

export function renderEditionSnapshotLabel(label: EditionSnapshotLabel): string {
  return label.lines.join('\n');
}

// The sections a day and item payload carries, probed from the built days
// the family and buddy editions share: a section is named only when some
// built item actually carries that field.
function dayItemSections(
  days: readonly { items: readonly FamilyEditionItem[] }[],
): string[] {
  const sections: string[] = [];
  const items = days.flatMap((d) => d.items);
  if (days.length > 0) sections.push('Dates and day titles');
  if (items.length > 0) sections.push('Stop titles');
  // A stop time is a real clock time. An untimed item's start label is
  // the ANYTIME_LABEL placeholder, which every item carries, so probing
  // label presence alone would claim Stop times for a day of untimed
  // items that have no times at all.
  if (
    items.some(
      (i) =>
        (i.startLabel !== null && i.startLabel !== ANYTIME_LABEL) || i.endLabel !== null,
    )
  ) {
    sections.push('Stop times');
  }
  if (items.some((i) => i.fromCity !== null || i.toCity !== null)) {
    sections.push('City names for stops');
  }
  return sections;
}

// --- Family edition ----------------------------------------------------------

export interface FamilyEditionItem {
  readonly kind: ItemKind;
  readonly title: string;
  readonly startLabel: string | null;
  readonly endLabel: string | null;
  readonly fromCity: string | null;
  readonly toCity: string | null;
}

export interface FamilyEditionDay {
  readonly date: string;
  readonly title: string;
  readonly items: readonly FamilyEditionItem[];
}

export interface FamilyEdition {
  readonly snapshot: EditionSnapshotLabel;
  readonly days: readonly FamilyEditionDay[];
}

interface FamilyItemBuild {
  kind: ItemKind;
  title: string;
  startMin: number | null;
  endMin: number | null;
  fromCity: string | null;
  toCity: string | null;
}

function familyItemBuild(item: Item): FamilyItemBuild {
  const booking = item.kind === 'booking' ? item.booking : null;
  return {
    kind: item.kind,
    title: item.title.trim(),
    startMin: item.startMin,
    endMin: item.endMin,
    // Place names only: the city fields, never the street address.
    fromCity: booking?.fromCity ?? null,
    toCity: booking?.toCity ?? null,
  };
}

function toFamilyEditionItem(build: FamilyItemBuild): FamilyEditionItem {
  return {
    kind: build.kind,
    title: build.title,
    startLabel: startLabelFor(build.startMin),
    endLabel: timeLabel(build.endMin),
    fromCity: build.fromCity,
    toCity: build.toCity,
  };
}

// The same invisible character set the share scanner strips (see share.ts):
// zero width characters, the combining grapheme joiner, the Mongolian vowel
// separator, the invisible operators, and the Unicode tag characters.
const INVISIBLE_CHARS =
  /[\u00AD\u034F\u180E\u200B-\u200D\u2060-\u2064\uFEFF\u{E0000}-\u{E007F}]/gu;

// Fold text for secret comparison the way the share scanner folds before it
// scans: NFKC (full width forms become their ASCII forms), invisible
// characters stripped, case folded, and every non alphanumeric character
// removed, so a secret split by a space, a comma, a hyphen, a dot, a slash,
// or a zero width character still compares equal to itself. Stripping
// punctuation can only ever make a match more likely (extra false positives
// are accepted): it fails closed. Both sides of every comparison below are
// folded.
function foldForCompare(s: string): string {
  return s
    .normalize('NFKC')
    .replace(INVISIBLE_CHARS, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

// A booking address counts as a secret only when it is street level: it
// carries a number, or one of its comma separated parts ends in a street
// suffix. Plenty of bookings carry only a place name as their address
// ("Alfama, Lisbon", "Vila Nova de Gaia", "London Heathrow"), and a place
// name is exactly the city level information the family edition emits by
// design; treating it as a secret made the sample trip's own flight
// ("ZZ214 London Heathrow to Lisbon") fail its own family export closed.
// Numberless foreign street addresses carry no digit and no English
// suffix ("Rua das Flores", "Calle Mayor", "Rue de Rivoli"), so a part
// also counts when its first word is a street type word from the common
// European set or its last word is a non-English street suffix. A square
// (Largo, Plaza) is a place name, not a street, and stays out on the
// same principle as the place names above.
const STREET_SUFFIX =
  /^(street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|place|pl|terrace|ter|highway|hwy|parkway|pkwy|way|square|sq|circle|cir|strasse|straße|weg|gasse|allee)$/i;

const STREET_TYPE_WORD =
  /^(rua|calle|rue|via|strasse|straße|avenida|travessa)$/i;

function isStreetAddress(address: string): boolean {
  if (/\d/.test(address)) return true;
  return address.split(',').some((part) => {
    const words = part.trim().split(/\s+/).filter(Boolean);
    const first = (words[0] ?? '').replace(/\.$/, '');
    const last = (words[words.length - 1] ?? '').replace(/\.$/, '');
    return STREET_SUFFIX.test(last) || STREET_TYPE_WORD.test(first);
  });
}

// The trip's own booking secret strings, collected from every item in the
// input, shared or not: a private booking's reference typed into a shared
// item's title is still this trip's secret. Booking secrets are checked at
// any length: a three character reference or provider name is distinctive
// in a way a bare short number is not, and the share patterns cannot catch
// it (their reference token needs six or more characters). Addresses join
// the list only when street level (see isStreetAddress above); the
// structural rule is unchanged either way, because the family builder
// never emits the address field itself.
function tripBookingSecrets(input: EditionsInput): string[] {
  const secrets = new Set<string>();
  for (const item of input.items) {
    if (item.tripId !== input.trip.id) continue;
    if (item.booking !== null) {
      for (const s of [item.booking.reference, item.booking.provider]) {
        const t = s.trim();
        if (t.length > 0) secrets.add(t);
      }
      const address = item.booking.address.trim();
      if (address.length > 0 && isStreetAddress(address)) secrets.add(address);
    }
  }
  return [...secrets];
}

// The trip's own cost values, in the string forms a traveler might type
// them: the stored form ("675.8", "1258") and the two decimal form
// ("675.80"). Only forms of four or more folded characters are returned: a
// bare one to three digit number appears in times, gates, and counts
// everywhere and cannot identify this trip's cost. A booking's balance due
// amount is money of this trip in exactly the same way, so it joins the
// needles on the same terms: the balance fields themselves are never
// emitted by any edition, but the value typed into a title must be caught
// the way a typed cost is.
function tripCostNeedles(input: EditionsInput): string[] {
  const needles = new Set<string>();
  for (const item of input.items) {
    if (item.tripId !== input.trip.id) continue;
    const amounts: number[] = [];
    if (item.costAmount !== null) amounts.push(item.costAmount);
    const balanceDue = item.booking?.balanceDueAmount;
    if (typeof balanceDue === 'number') amounts.push(balanceDue);
    for (const amount of amounts) {
      for (const form of [String(amount), amount.toFixed(2)]) {
        const folded = foldForCompare(form);
        if (folded.length >= 4) needles.add(folded);
      }
    }
  }
  return [...needles];
}

// ---------------------------------------------------------------------------
// fix/edition-cost-needle-dates: collect the folded forms of every date
// shaped string and clock label the payload itself generates. These are
// structural strings the edition emits because the trip has dates and
// times, not because the traveler typed them. A cost needle that matches
// only inside one of these exempt substrings must not fail the build: a
// cost of 20.26 (needle "2026") matching inside the date "2026-12-29"
// (folded "20261229") is the payload's own date, not a leaked cost.
//
// The exemptions apply ONLY to the cost needle substring check, never to
// the booking secret check or the currency pattern scan.
// ---------------------------------------------------------------------------

// Collect every date and clock string the payload itself generates, folded.
// These include: day dates, trip start/end dates, booking check-in/check-out
// dates, departure/arrival UTC strings, check deadlines, start and end
// labels (clock times like "4:30 PM" fold to e.g. "430pm"), and the
// generated date stamp.
function collectPayloadDateStrings(input: EditionsInput): Set<string> {
  const strings = new Set<string>();
  // Trip level dates.
  strings.add(foldForCompare(input.trip.startDate));
  strings.add(foldForCompare(input.trip.endDate));
  // Generated date.
  strings.add(foldForCompare(generatedDateFor(input)));
  // Day dates.
  for (const day of input.days) {
    if (day.tripId !== input.trip.id) continue;
    strings.add(foldForCompare(day.date));
  }
  // Item dates, times, and booking date fields.
  for (const item of input.items) {
    if (item.tripId !== input.trip.id) continue;
    // Start and end labels (clock times).
    if (item.startMin !== null) {
      strings.add(foldForCompare(minutesToLabel(item.startMin)));
      strings.add(foldForCompare(startLabelFor(item.startMin)));
    }
    if (item.endMin !== null) {
      strings.add(foldForCompare(minutesToLabel(item.endMin)));
    }
    // The ANYTIME_LABEL for untimed items.
    strings.add(foldForCompare(ANYTIME_LABEL));
    if (item.booking !== null) {
      const b = item.booking;
      for (const dateStr of [
        b.checkInDate,
        b.checkOutDate,
        b.departureUtc,
        b.arrivalUtc,
      ]) {
        if (typeof dateStr === 'string' && dateStr.length > 0) {
          strings.add(foldForCompare(dateStr));
        }
      }
      // Cutoff dates.
      for (const c of b.cutoffs) {
        if (c.atISO) strings.add(foldForCompare(c.atISO));
      }
    }
  }
  // Check deadlines.
  for (const check of input.checks) {
    if (check.tripId !== input.trip.id) continue;
    if (check.deadline) strings.add(foldForCompare(check.deadline));
  }
  // Remove empty strings.
  strings.delete('');
  return strings;
}

// Returns true when every occurrence of `needle` in `hay` is fully contained
// within some occurrence of one of the exempt date strings. This means the
// needle matched only because of a payload-generated date or clock, not
// because the traveler typed the cost value.
function needleOnlyInDateStrings(
  hay: string,
  needle: string,
  dateStrings: ReadonlySet<string>,
): boolean {
  // Find every position where the needle occurs in hay.
  let searchFrom = 0;
  while (searchFrom <= hay.length - needle.length) {
    const pos = hay.indexOf(needle, searchFrom);
    if (pos === -1) break;
    // Check whether this occurrence is covered by some date string.
    let covered = false;
    for (const ds of dateStrings) {
      // Find every occurrence of the date string in hay and see if it
      // covers [pos, pos + needle.length).
      let dsFrom = 0;
      while (dsFrom <= hay.length - ds.length) {
        const dsPos = hay.indexOf(ds, dsFrom);
        if (dsPos === -1) break;
        if (dsPos <= pos && dsPos + ds.length >= pos + needle.length) {
          covered = true;
          break;
        }
        dsFrom = dsPos + 1;
      }
      if (covered) break;
    }
    if (!covered) return false;
    searchFrom = pos + 1;
  }
  return true;
}

// Pattern scans cannot know this trip's actual reference, address, or
// provider strings. If any text the family edition emits contains one of
// them, or one of the trip's cost values, the export fails closed. Every
// emitted field is checked: day titles, item titles, and the city fields.
function assertNoEmbeddedSecrets(
  built: { title: string; items: FamilyItemBuild[] }[],
  input: EditionsInput,
): void {
  const secretNeedles = tripBookingSecrets(input).map(foldForCompare).filter((n) => n.length > 0);
  const costNeedles = tripCostNeedles(input).filter((n) => n.length > 0);
  if (secretNeedles.length === 0 && costNeedles.length === 0) return;
  // Cost needles get the same date exemption the buddy and share scans
  // use: a cost like 20.26 folds to "2026", which the payload's own
  // dates contain without any leak.
  const dateStrings = costNeedles.length > 0 ? collectPayloadDateStrings(input) : new Set<string>();
  const findings: ShareFinding[] = [];
  const check = (text: string | null): void => {
    if (text === null) return;
    const hay = foldForCompare(text);
    for (const needle of secretNeedles) {
      if (hay.includes(needle)) findings.push({ category: 'reference', match: needle });
    }
    for (const needle of costNeedles) {
      if (hay.includes(needle) && !needleOnlyInDateStrings(hay, needle, dateStrings)) {
        findings.push({ category: 'reference', match: needle });
      }
    }
  };
  for (const day of built) {
    check(day.title);
    for (const item of day.items) {
      check(item.title);
      check(item.fromCity);
      check(item.toCity);
    }
  }
  if (findings.length > 0) throw new ShareSafetyError(findings);
}

export function buildFamilyEdition(input: EditionsInput): FamilyEdition {
  const built: { date: string; title: string; items: FamilyItemBuild[] }[] = tripDays(input).map(
    (day) => ({
      date: day.date,
      title: day.title.trim(),
      items: allItemsOnDay(input, day).map(familyItemBuild),
    }),
  );

  assertNoEmbeddedSecrets(built, input);

  // Backstop: project the built content into the share view's shape and run
  // its safety assertion. Day titles ride along as synthetic item titles so
  // they are scanned too. A finding throws, and the export fails closed.
  const projection: ShareTrip = {
    days: built.map((day) => {
      const items: ShareItem[] = day.items.map((i) => ({
        kind: i.kind,
        title: i.title,
        startMin: i.startMin,
        endMin: i.endMin,
        fromCity: i.fromCity,
        toCity: i.toCity,
      }));
      if (day.title) {
        items.push({
          kind: 'anchor',
          title: day.title,
          startMin: null,
          endMin: null,
          fromCity: null,
          toCity: null,
        });
      }
      return { date: day.date, items };
    }),
  };
  assertShareSafe(projection);

  const days: FamilyEditionDay[] = built.map((day) => ({
    date: day.date,
    title: day.title,
    items: day.items.map(toFamilyEditionItem),
  }));
  return {
    days,
    snapshot: buildEditionSnapshotLabel(input, {
      edition: 'Share with family',
      tripStartDate: days[0]?.date ?? input.trip.startDate,
      tripEndDate: days[days.length - 1]?.date ?? input.trip.endDate,
      includedSections: dayItemSections(days),
      // Family items carry no reference field at all, so no non empty
      // reference value can be found in the payload: false by probe.
      includesBookingReferences: payloadHasNonEmptyValue(days, 'reference'),
      payload: days,
    }),
  };
}

// --- Safety buddy edition ----------------------------------------------------

export interface SafetyBuddyBooking {
  readonly title: string;
  readonly subtype: BookingSubtype;
  readonly provider: string;
  readonly reference: string;
  readonly address: string;
  readonly carrier: string | null;
  readonly carrierName: string | null;
  readonly flightNumber: string | null;
  readonly fromCode: string | null;
  readonly toCode: string | null;
  readonly fromCity: string | null;
  readonly toCity: string | null;
  readonly terminal: string | null;
  readonly departureUtc: string | null;
  readonly arrivalUtc: string | null;
  readonly checkInDate: string | null;
  readonly checkOutDate: string | null;
  readonly nights: number | null;
  readonly roomType: string | null;
  readonly cutoffs: readonly BookingCutoff[];
}

export interface SafetyBuddyDay {
  readonly date: string;
  readonly title: string;
  readonly items: readonly FamilyEditionItem[];
  readonly bookings: readonly SafetyBuddyBooking[];
}

export interface SafetyBuddyEdition {
  readonly snapshot: EditionSnapshotLabel;
  readonly emergencyContacts: readonly string[];
  readonly days: readonly SafetyBuddyDay[];
}

function buddyBooking(item: Item): SafetyBuddyBooking {
  const b = item.booking;
  if (b === null) throw new Error('buddyBooking called on an item without booking details');
  return {
    title: item.title.trim(),
    subtype: b.subtype,
    provider: b.provider,
    reference: b.reference,
    address: b.address,
    carrier: b.carrier ?? null,
    carrierName: b.carrierName ?? null,
    flightNumber: b.flightNumber ?? null,
    fromCode: b.fromCode ?? null,
    toCode: b.toCode ?? null,
    fromCity: b.fromCity ?? null,
    toCity: b.toCity ?? null,
    terminal: b.terminal ?? null,
    departureUtc: b.departureUtc ?? null,
    arrivalUtc: b.arrivalUtc ?? null,
    checkInDate: b.checkInDate ?? null,
    checkOutDate: b.checkOutDate ?? null,
    nights: b.nights ?? null,
    roomType: b.roomType ?? null,
    cutoffs: b.cutoffs.map((c) => ({ label: c.label, atISO: c.atISO })),
  };
}

// The buddy edition may carry references and addresses, so it must not
// inherit the family builder's fail closed scan: a title that trips the
// family patterns (a flight number, say) is content the buddy is allowed
// to see. It builds its own days from the same family projection instead.
// What it must never carry is a cost. The check runs over the built
// edition itself, every string it emits, so no field can be added to the
// edition later without being checked: each string goes through the share
// currency patterns, and each is compared against the trip's own cost
// values, because a bare amount with no currency symbol or code word
// ("Balance 1258 due at check in") matches no currency pattern.
function collectEmittedStrings(v: unknown, out: string[]): void {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => collectEmittedStrings(x, out));
  else if (typeof v === 'object' && v !== null) {
    for (const k of Object.keys(v)) {
      collectEmittedStrings((v as Record<string, unknown>)[k], out);
    }
  }
}

function assertBuddyCostFree(edition: SafetyBuddyEdition, input: EditionsInput): void {
  const fields: string[] = [];
  collectEmittedStrings(edition, fields);
  const costNeedles = tripCostNeedles(input);
  // fix/edition-cost-needle-dates: collect the payload's own date and clock
  // strings so that a cost needle matching only inside one of them does not
  // false-positive the build.
  const dateStrings = costNeedles.length > 0 ? collectPayloadDateStrings(input) : new Set<string>();
  const findings: ShareFinding[] = [];
  for (const field of fields) {
    if (field.length === 0) continue;
    const hasCurrency = shareTextFindings(field).some((d) => d.startsWith('currency'));
    if (hasCurrency) {
      findings.push({ category: 'currency', match: field });
      continue;
    }
    const hay = foldForCompare(field);
    for (const needle of costNeedles) {
      if (hay.includes(needle) && !needleOnlyInDateStrings(hay, needle, dateStrings)) {
        findings.push({ category: 'currency', match: needle });
      }
    }
  }
  if (findings.length > 0) throw new ShareSafetyError(findings);
}

// --- Stripping booking references (buddy edition and configurable share) ---
// The user controlled strip (BuddyEditionsInput.stripBookingReferences).
// Emptying each booking record's reference field is not enough on its
// own: a reference the traveler typed into an item title, a day title,
// or a cutoff label would still ride the edition in that text. So the
// built core is walked string by string and every occurrence of one of
// the trip's own booking reference values is replaced with a fixed
// placeholder. The match is case insensitive and otherwise exact (the
// literal reference string), so the edition still renders with the
// surrounding title text intact. Afterwards a folded verification scan
// (the foldForCompare discipline the family builder uses) re checks
// every emitted string: a reference that survives only in an obfuscated
// form exact redaction cannot map back (split by spaces or punctuation,
// say) fails the build closed with ShareSafetyError rather than
// leaking. Only reference values are needles here: providers,
// addresses, and cutoffs are the buddy's field set and stay.
//
// fix/edition-redaction-structured-fields: redactBookingReferences
// replaces reference values in display text only (titles, labels,
// provider, address, contacts, and other traveler facing strings);
// structured values (day dates, the subtype discriminator, airport
// codes, UTC instants, check in and check out dates) are never
// rewritten, and a reference value that appears inside a structured
// field fails the build closed instead of corrupting it. The buddy
// snapshot's dates and the returned days then describe the same payload.

const REFERENCE_REDACTED = '[reference hidden]';

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// This trip's booking reference values, from every item in the input,
// shared or not: a private booking's reference typed into another
// item's title is still this trip's reference.
function tripBookingReferences(input: EditionsInput): string[] {
  const refs = new Set<string>();
  for (const item of input.items) {
    if (item.tripId !== input.trip.id) continue;
    const ref = item.booking?.reference.trim() ?? '';
    if (ref.length > 0) refs.add(ref);
  }
  return [...refs];
}

function mapEmittedStrings(v: unknown, fn: (s: string) => string): unknown {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map((x) => mapEmittedStrings(x, fn));
  if (typeof v === 'object' && v !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      out[k] = mapEmittedStrings(x, fn);
    }
    return out;
  }
  return v;
}

// ---------------------------------------------------------------------------
// fix/edition-redaction-structured-fields: the set of object keys whose
// values are structural and must NEVER be rewritten by the reference
// redaction walk. A reference value that appears inside one of these
// fields fails the build closed (see assertNoReferenceInStructuredFields)
// instead of corrupting the payload.
//
// The keys listed here are:
//   date          – day date strings
//   subtype       – the booking subtype discriminator
//   kind          – the item kind discriminator
//   fromCode      – IATA airport code (origin)
//   toCode        – IATA airport code (destination)
//   departureUtc  – UTC instant string
//   arrivalUtc    – UTC instant string
//   checkInDate   – date string
//   checkOutDate  – date string
//   atISO         – cutoff date ISO string
//   startDate     – trip or share start date
//   endDate       – trip or share end date
// ---------------------------------------------------------------------------
const STRUCTURED_KEYS: ReadonlySet<string> = new Set([
  'date',
  'subtype',
  'kind',
  'fromCode',
  'toCode',
  'departureUtc',
  'arrivalUtc',
  'checkInDate',
  'checkOutDate',
  'atISO',
  'startDate',
  'endDate',
]);

// Like mapEmittedStrings, but skips keys in STRUCTURED_KEYS: values under
// those keys are returned unchanged. Only traveler-facing display text
// (titles, labels, provider, address, contacts, cutoff labels, room type,
// carrier name, etc.) is rewritten.
function mapDisplayStrings(v: unknown, fn: (s: string) => string): unknown {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map((x) => mapDisplayStrings(x, fn));
  if (typeof v === 'object' && v !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (STRUCTURED_KEYS.has(k)) {
        // Structured value: pass through unchanged.
        out[k] = x;
      } else {
        out[k] = mapDisplayStrings(x, fn);
      }
    }
    return out;
  }
  return v;
}

// Collect every string value sitting under a STRUCTURED_KEYS key anywhere
// in the payload. Used by the fail-closed check below.
function collectStructuredStrings(v: unknown, out: string[]): void {
  if (Array.isArray(v)) {
    v.forEach((x) => collectStructuredStrings(x, out));
  } else if (typeof v === 'object' && v !== null) {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (STRUCTURED_KEYS.has(k)) {
        // Collect every string under this key.
        collectStringsDeep(x, out);
      } else {
        collectStructuredStrings(x, out);
      }
    }
  }
}

function collectStringsDeep(v: unknown, out: string[]): void {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => collectStringsDeep(x, out));
  else if (typeof v === 'object' && v !== null) {
    for (const k of Object.keys(v)) {
      collectStringsDeep((v as Record<string, unknown>)[k], out);
    }
  }
}

// Fail closed: if any structured field contains a booking reference value,
// the build must throw rather than silently corrupting the value. The
// comparison is case-insensitive (the same discipline the redaction
// patterns use).
function assertNoReferenceInStructuredFields(
  payload: unknown,
  refs: string[],
): void {
  if (refs.length === 0) return;
  const structured: string[] = [];
  collectStructuredStrings(payload, structured);
  const patterns = refs.map((r) => new RegExp(escapeRegExp(r), 'i'));
  const findings: ShareFinding[] = [];
  for (const field of structured) {
    if (field.length === 0) continue;
    for (const pattern of patterns) {
      if (pattern.test(field)) {
        findings.push({ category: 'reference', match: field });
      }
    }
  }
  if (findings.length > 0) throw new ShareSafetyError(findings);
}

// The redaction walk itself, shared by every payload the strip
// covers (the buddy core below and the configurable share): replace
// every exact occurrence of a trip booking reference value in every
// emitted DISPLAY string (structured values are never rewritten), then
// fail closed on a folded survival and on any reference inside a
// structured field.
function redactBookingReferences<T>(payload: T, input: EditionsInput): T {
  const refs = tripBookingReferences(input);
  if (refs.length === 0) return payload;

  // fix/edition-redaction-structured-fields: fail closed if any reference
  // value sits inside a structured field. The build must not corrupt the
  // value (the old bug) and must not silently pass it through either.
  assertNoReferenceInStructuredFields(payload, refs);

  const patterns = refs.map((r) => new RegExp(escapeRegExp(r), 'gi'));
  const redacted = mapDisplayStrings(payload, (text) => {
    let out = text;
    for (const pattern of patterns) out = out.replace(pattern, REFERENCE_REDACTED);
    return out;
  }) as T;
  // Fail closed on an obfuscated survival: folded, a reference split by
  // punctuation or spacing still contains its folded needle. Needles
  // under four folded characters are skipped here (a bare short token
  // appears in times and counts everywhere and cannot identify this
  // trip's reference); exact redaction above already removed their
  // literal occurrences.
  const needles = refs.map(foldForCompare).filter((n) => n.length >= 4);
  if (needles.length > 0) {
    const fields: string[] = [];
    collectEmittedStrings(redacted, fields);
    const findings: ShareFinding[] = [];
    for (const field of fields) {
      if (field.length === 0) continue;
      const hay = foldForCompare(field);
      for (const needle of needles) {
        if (hay.includes(needle)) findings.push({ category: 'reference', match: needle });
      }
    }
    if (findings.length > 0) throw new ShareSafetyError(findings);
  }
  return redacted;
}

export function buildSafetyBuddyEdition(input: BuddyEditionsInput): SafetyBuddyEdition {
  const stripReferences = input.stripBookingReferences === true;
  // Days are built one by one from the day records themselves, never keyed
  // by date: two days can share a date and must keep their own items.
  const days: SafetyBuddyDay[] = tripDays(input).map((day) => ({
    date: day.date,
    title: day.title.trim(),
    items: allItemsOnDay(input, day).map((item) => toFamilyEditionItem(familyItemBuild(item))),
    // Stripping starts at the booking record itself, so the record, the
    // section probe, the snapshot probe, and every rendering of the
    // edition (card, Google Doc, live link payload) agree by construction.
    bookings: bookingsOnDay(input, day, false).map((item) => {
      const booking = buddyBooking(item);
      return stripReferences ? { ...booking, reference: '' } : booking;
    }),
  }));
  const builtCore: Omit<SafetyBuddyEdition, 'snapshot'> = {
    emergencyContacts: input.emergencyContacts.slice(),
    days,
  };
  const core = stripReferences
    ? redactBookingReferences(builtCore, input)
    : builtCore;
  assertBuddyCostFree(core as SafetyBuddyEdition, input);
  // The buddy sections beyond the day plan, probed from the built booking
  // records and contacts: a field is named only when a built record
  // actually carries it.
  const bookings = days.flatMap((d) => d.bookings);
  const sections = dayItemSections(days);
  if (core.emergencyContacts.length > 0) sections.push('Emergency contacts');
  if (bookings.some((b) => b.provider !== '')) sections.push('Booking providers');
  if (bookings.some((b) => b.reference !== '')) sections.push('Booking references');
  if (bookings.some((b) => b.address !== '')) sections.push('Booking addresses');
  // The flight and lodging probes cover the booking record's full field
  // set as built, so any present booking data names its section: a
  // booking carrying only arrivalUtc, nights, and roomType is named by
  // both sections, and carrierName, the airport codes, and the terminal
  // name Flight details just as carrier and flightNumber do.
  if (
    bookings.some(
      (b) =>
        b.carrier !== null ||
        b.carrierName !== null ||
        b.flightNumber !== null ||
        b.fromCode !== null ||
        b.toCode !== null ||
        b.terminal !== null ||
        b.departureUtc !== null ||
        b.arrivalUtc !== null,
    )
  ) {
    sections.push('Flight details');
  }
  if (
    bookings.some(
      (b) =>
        b.checkInDate !== null ||
        b.checkOutDate !== null ||
        b.nights !== null ||
        b.roomType !== null,
    )
  ) {
    sections.push('Lodging details');
  }
  if (bookings.some((b) => b.cutoffs.length > 0)) sections.push('Booking cutoffs');
  return {
    ...core,
    snapshot: buildEditionSnapshotLabel(input, {
      edition: 'Share with a trusted contact',
      tripStartDate: days[0]?.date ?? input.trip.startDate,
      tripEndDate: days[days.length - 1]?.date ?? input.trip.endDate,
      includedSections: sections,
      // Probed by value, not by key presence: the days always carry a
      // bookings key, so presence would claim references for a payload
      // whose every reference value is empty. True only when a built
      // booking actually carries a non empty reference, exactly the
      // test the Booking references section above uses.
      includesBookingReferences: payloadHasNonEmptyValue(core, 'reference'),
      payload: core,
    }),
  };
}

// --- Print essentials ----------------------------------------------------------
// Costs ARE included in this edition (see the header comment): it is the
// traveler's own complete paper backup, generated on demand, never linked.

export type PrintLine =
  | {
      readonly type: 'booking';
      readonly title: string;
      readonly subtype: BookingSubtype;
      readonly provider: string;
      readonly reference: string;
      readonly startLabel: string | null;
      readonly endLabel: string | null;
      readonly address: string;
      readonly cost: string | null;
      /**
       * This booking's Plan B lines (core/plan-b buildPlanB, the same
       * lines the booking's expansion shows), in order, minus the
       * money line: it quotes the cancellation policy snippet, which
       * no payload carries, print included (see buildPrintEssentials).
       * Empty when the booking carries no Plan B data at all; never
       * invented lines.
       * Ranking: a booking's Plan B lines are part of that booking's
       * own line, not a separate optional section. They rank WITH the
       * booking they belong to, at the booking's own essential rank:
       * the print edition is the dead phone fallback, and the fallback
       * for a fallen booking is exactly what it exists for. Anything
       * that trims this edition trims whole bookings (with their Plan
       * B lines) or whole checks before it ever separates a booking
       * from its Plan B lines; the lines are never the first thing
       * dropped, and no builder or renderer may drop them on their
       * own while keeping the booking.
       */
      readonly planB: readonly string[];
    }
  | {
      readonly type: 'check';
      readonly title: string;
      readonly deadline: string;
    };

export interface PrintSection {
  readonly date: string;
  readonly title: string;
  readonly lines: readonly PrintLine[];
}

export interface PrintEssentials {
  readonly snapshot: EditionSnapshotLabel;
  readonly header: {
    readonly title: string;
    readonly startDate: string;
    readonly endDate: string;
    readonly destinations: readonly string[];
    readonly emergencyContacts: readonly string[];
    readonly includesCosts: true;
  };
  readonly sections: readonly PrintSection[];
}

function costLabel(item: Item): string | null {
  // The shared money label rule (ui/expansion.ts costLabel): a non
  // finite cost is data damage and does not render, rather than
  // printing "NaN" beside a currency in a share or print payload.
  if (typeof item.costAmount !== 'number' || !Number.isFinite(item.costAmount)) return null;
  return (String(item.costAmount) + ' ' + (item.costCurrency ?? '')).trim();
}

// fix/print-check-shared-date-dupe: a null-dayId check whose deadline
// matches a date shared by two or more days must print once, in the first
// such day's section in trip order, not once per same-date day. The
// ordered trip days are passed in so the function can tell whether the
// current day is the first with its date.
function openChecksOnDay(input: EditionsInput, day: Day, orderedDays: readonly Day[]): Check[] {
  // For null-dayId checks claimed by deadline === day.date, only the
  // first day in trip order with that date may claim them. Find whether
  // this day is that first day.
  const isFirstDayWithDate = orderedDays.find((d) => d.date === day.date)?.id === day.id;
  return input.checks
    .filter(
      (c) =>
        !c.done &&
        c.tripId === input.trip.id &&
        (c.dayId === day.id || (c.dayId === null && c.deadline === day.date && isFirstDayWithDate)),
    )
    .slice()
    .sort((a, b) => (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : a.title.localeCompare(b.title)));
}

// Open checks that no trip day's section claims: a null dayId whose
// deadline falls outside the trip dates (the classic pre trip deadline),
// or a dayId pointing at a day that is not part of this trip. The print
// edition is the complete backup, so they are collected, not dropped.
function orphanOpenChecks(input: EditionsInput): Check[] {
  const days = tripDays(input);
  const dayIds = new Set(days.map((d) => d.id));
  const dates = new Set(days.map((d) => d.date));
  return input.checks
    .filter(
      (c) =>
        !c.done &&
        c.tripId === input.trip.id &&
        !((c.dayId !== null && dayIds.has(c.dayId)) || (c.dayId === null && dates.has(c.deadline))),
    )
    .slice()
    .sort((a, b) => (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : a.title.localeCompare(b.title)));
}

export function buildPrintEssentials(input: BuddyEditionsInput): PrintEssentials {
  const sections: PrintSection[] = [];

  // fix/print-orphan-checks-heading: orphan checks are split into two
  // groups. Checks whose deadline falls strictly before the trip start
  // date are genuinely pre-trip and keep the "Before the trip" heading.
  // All other orphans (deadline during or after the trip, or a dayId
  // pointing outside the trip) are headed "Other open tasks" so the
  // heading no longer misstates what the section holds.
  const orphans = orphanOpenChecks(input);
  const tripStart = input.trip.startDate;
  const preTrip = orphans.filter((c) => c.deadline < tripStart);
  const otherOrphans = orphans.filter((c) => c.deadline >= tripStart);

  if (preTrip.length > 0) {
    sections.push({
      date: preTrip[0].deadline,
      title: 'Before the trip',
      lines: preTrip.map((check) => ({
        type: 'check' as const,
        title: check.title.trim(),
        deadline: check.deadline,
      })),
    });
  }
  if (otherOrphans.length > 0) {
    sections.push({
      date: otherOrphans[0].deadline,
      title: 'Other open tasks',
      lines: otherOrphans.map((check) => ({
        type: 'check' as const,
        title: check.title.trim(),
        deadline: check.deadline,
      })),
    });
  }

  const orderedDays = tripDays(input);
  for (const day of orderedDays) {
    const bookings = bookingsOnDay(input, day, false);
    const checks = openChecksOnDay(input, day, orderedDays);
    if (bookings.length === 0 && checks.length === 0) continue;
    const lines: PrintLine[] = [];
    for (const item of bookings) {
      const b = item.booking;
      if (b === null) continue;
      // The booking's Plan B, built the way the expansion builds it:
      // the whole trip's days, items, and checks go in, because a
      // stay's bench pool spans the nights it covers and a transport
      // booking's pool reaches the following day. No Plan B (a
      // non booking cannot reach here, but buildPlanB fails safe to
      // null) means no lines, never an invented fallback.
      const planB = buildPlanB({
        booking: item,
        days: input.days,
        items: input.items,
        checks: input.checks,
      });
      // One line is withheld, deliberately: the money line quotes the
      // booking's cancellation policy snippet, and that snippet (and
      // the deadline field behind it) appears in NO payload, print
      // included (see the BookingDetails cancellation fields in
      // types.ts). The deadline itself still reaches print the way it
      // always has, as its generated check. Every other line is the
      // expansion's line verbatim.
      const planBLines = planB
        ? planB.lines.filter((line) => line !== planB.moneyLine)
        : [];
      lines.push({
        type: 'booking',
        title: item.title.trim(),
        subtype: b.subtype,
        provider: b.provider,
        reference: b.reference,
        startLabel: startLabelFor(item.startMin),
        endLabel: timeLabel(item.endMin),
        address: b.address,
        cost: costLabel(item),
        planB: planBLines,
      });
    }
    for (const check of checks) {
      lines.push({ type: 'check', title: check.title.trim(), deadline: check.deadline });
    }
    sections.push({ date: day.date, title: day.title.trim(), lines });
  }
  const core: Omit<PrintEssentials, 'snapshot'> = {
    header: {
      title: input.trip.title,
      startDate: input.trip.startDate,
      endDate: input.trip.endDate,
      destinations: input.trip.destinations.slice(),
      emergencyContacts: input.emergencyContacts.slice(),
      includesCosts: true,
    },
    sections,
  };
  // Print is the traveler's complete copy: its sections are probed from
  // the built lines and header, so the label names exactly what this
  // copy carries (booking records with their references, costs, Plan B
  // lines, open checks, contacts).
  const bookingLines = sections.flatMap((s) => s.lines).filter((l) => l.type === 'booking');
  const printSections: string[] = [];
  if (core.header.destinations.length > 0) printSections.push('Destinations');
  if (core.header.emergencyContacts.length > 0) printSections.push('Emergency contacts');
  if (bookingLines.length > 0) printSections.push('Bookings');
  if (bookingLines.some((l) => l.type === 'booking' && l.provider !== '')) {
    printSections.push('Booking providers');
  }
  if (bookingLines.some((l) => l.type === 'booking' && l.reference !== '')) {
    printSections.push('Booking references');
  }
  if (bookingLines.some((l) => l.type === 'booking' && l.address !== '')) {
    printSections.push('Booking addresses');
  }
  if (bookingLines.some((l) => l.type === 'booking' && l.cost !== null)) {
    printSections.push('Costs');
  }
  if (bookingLines.some((l) => l.type === 'booking' && l.planB.length > 0)) {
    printSections.push('Plan B lines');
  }
  if (sections.some((s) => s.lines.some((l) => l.type === 'check'))) {
    printSections.push('Open tasks');
  }
  return {
    ...core,
    snapshot: buildEditionSnapshotLabel(input, {
      edition: 'Print essentials',
      tripStartDate: core.header.startDate,
      tripEndDate: core.header.endDate,
      includedSections: printSections,
      // Probed by value: every print booking line carries a reference
      // key, so presence would always claim references. True only when
      // a built line's reference value is non empty, as the Booking
      // references section above decides.
      includesBookingReferences: payloadHasNonEmptyValue(core, 'reference'),
      payload: core,
    }),
  };
}

// --- Share my itinerary: the configurable share ------------------------------
// The family and safety buddy editions above are fixed audiences. This
// builder generalizes them: the traveler picks exactly which sections of
// information the share carries, from a preset or toggle by toggle. The
// family and buddy editions are presets of this builder (their outputs
// match, field for field), and "everything" turns every section on.
//
// The hard rules no selection can override:
//   Payment data: none exists in the data model, and the payload below is
//     built field by field from allowlists exactly like the editions, so
//     there is no field a payment value could ride on. Structural.
//   Document images and vault references: no field here names a document,
//     a vault id, or a file. Structural.
//   The needle check still runs over the final share: every free text
//     string the share emits (titles, day titles, notes, cities,
//     destinations) is compared, folded, against the trip's own secret
//     strings (booking references, providers, street addresses) and its
//     cost and balance values. A dedicated field may carry its own value
//     when its section is selected (the reference field carries the
//     reference), but a secret typed into any other text fails the share
//     closed: selecting day notes never smuggles a booking reference that
//     was typed into a note. The rendered text is composed only of the
//     checked payload strings, so checking the payload checks the text.

export type ShareSectionId =
  | 'placesAndDates'
  | 'stopTimes'
  | 'flightDetails'
  | 'lodgingNames'
  | 'lodgingAddresses'
  | 'bookingReferences'
  | 'costs'
  | 'balancesDue'
  | 'emergencyContacts'
  | 'dayNotes';

export interface ShareSectionInfo {
  readonly id: ShareSectionId;
  readonly label: string;
  readonly hint: string;
}

// The sections in display order, with the plain labels the UI shows.
export const SHARE_SECTIONS: readonly ShareSectionInfo[] = [
  { id: 'placesAndDates', label: 'Places and dates', hint: 'Where you are going and the shape of each day.' },
  { id: 'stopTimes', label: 'Stop times', hint: 'The clock times of each stop.' },
  { id: 'flightDetails', label: 'Flight details', hint: 'Carrier, flight number, airports and flight times.' },
  { id: 'lodgingNames', label: 'Lodging names', hint: 'Where you are staying, with check in and check out.' },
  { id: 'lodgingAddresses', label: 'Lodging addresses', hint: 'The street addresses on your bookings.' },
  { id: 'bookingReferences', label: 'Booking references', hint: 'Providers, confirmation references and cutoffs.' },
  { id: 'costs', label: 'Costs and money', hint: 'What each stop and booking costs.' },
  { id: 'balancesDue', label: 'Balances due', hint: 'What is still to pay at each property.' },
  { id: 'emergencyContacts', label: 'Emergency contacts', hint: 'The contacts from your safety setup.' },
  { id: 'dayNotes', label: 'Day notes', hint: 'Your notes on the days and the stops.' },
];

export type ShareSelection = Readonly<Record<ShareSectionId, boolean>>;

export function shareSelection(sections: Iterable<ShareSectionId>): ShareSelection {
  const on = new Set(sections);
  const out = {} as Record<ShareSectionId, boolean>;
  for (const s of SHARE_SECTIONS) out[s.id] = on.has(s.id);
  return out;
}

export type SharePresetId = 'family' | 'buddy' | 'everything' | 'custom';

// The presets. Family is the simple set the old family edition carried
// (where and when: places, dates, stop times; no money, no references, no
// street addresses, no contacts). Safety buddy is the old buddy edition's
// set: family plus the operational booking detail and the contacts, still
// no money and no notes. Everything is every section on.
export function sharePresetSelection(preset: Exclude<SharePresetId, 'custom'>): ShareSelection {
  switch (preset) {
    case 'family':
      return shareSelection(['placesAndDates', 'stopTimes']);
    case 'buddy':
      return shareSelection([
        'placesAndDates',
        'stopTimes',
        'flightDetails',
        'lodgingNames',
        'lodgingAddresses',
        'bookingReferences',
        'emergencyContacts',
      ]);
    case 'everything':
      return shareSelection(SHARE_SECTIONS.map((s) => s.id));
  }
}

// Which preset a selection matches exactly, or 'custom' when the traveler
// has changed any toggle away from every preset.
export function matchingSharePreset(selection: ShareSelection): SharePresetId {
  const presets: Exclude<SharePresetId, 'custom'>[] = ['family', 'buddy', 'everything'];
  for (const preset of presets) {
    const candidate = sharePresetSelection(preset);
    if (SHARE_SECTIONS.every((s) => candidate[s.id] === selection[s.id])) return preset;
  }
  return 'custom';
}

export interface ShareItineraryItem {
  readonly kind: ItemKind;
  readonly title: string;
  readonly startLabel: string | null;
  readonly endLabel: string | null;
  readonly fromCity: string | null;
  readonly toCity: string | null;
  readonly note: string | null;
  readonly cost: string | null;
}

export interface ShareItineraryBooking {
  readonly title: string;
  readonly subtype: BookingSubtype;
  readonly provider: string;
  readonly reference: string;
  readonly address: string;
  readonly carrier: string | null;
  readonly carrierName: string | null;
  readonly flightNumber: string | null;
  readonly fromCode: string | null;
  readonly toCode: string | null;
  readonly fromCity: string | null;
  readonly toCity: string | null;
  readonly terminal: string | null;
  readonly departureUtc: string | null;
  readonly arrivalUtc: string | null;
  readonly checkInDate: string | null;
  readonly checkOutDate: string | null;
  readonly nights: number | null;
  readonly roomType: string | null;
  readonly cutoffs: readonly BookingCutoff[];
  readonly cost: string | null;
  readonly balanceDue: string | null;
}

export interface ShareItineraryDay {
  readonly date: string;
  readonly title: string;
  readonly note: string | null;
  readonly items: readonly ShareItineraryItem[];
  readonly bookings: readonly ShareItineraryBooking[];
}

export interface ShareItinerary {
  readonly snapshot: EditionSnapshotLabel;
  readonly title: string;
  readonly destinations: readonly string[];
  readonly startDate: string;
  readonly endDate: string;
  readonly emergencyContacts: readonly string[];
  readonly days: readonly ShareItineraryDay[];
}

function balanceLabel(item: Item): string | null {
  const b = item.booking;
  // The same shared rule as costLabel above: a non finite balance is
  // data damage and does not render.
  if (b === null || typeof b.balanceDueAmount !== 'number' || !Number.isFinite(b.balanceDueAmount)) {
    return null;
  }
  return (String(b.balanceDueAmount) + ' ' + (b.balanceDueCurrency ?? '')).trim();
}

// A detailed booking record is emitted only when at least one booking
// detail section is on; the day plan items always carry the trip's shape.
function anyBookingSection(selection: ShareSelection): boolean {
  return (
    selection.flightDetails ||
    selection.lodgingNames ||
    selection.lodgingAddresses ||
    selection.bookingReferences ||
    selection.balancesDue
  );
}

function shareBooking(
  item: Item,
  selection: ShareSelection,
  stripReferences = false,
): ShareItineraryBooking {
  const b = item.booking;
  if (b === null) throw new Error('shareBooking called on an item without booking details');
  const flight = selection.flightDetails;
  const lodging = selection.lodgingNames;
  return {
    title: item.title.trim(),
    subtype: b.subtype,
    // The provider names who a booking is with: it rides the references
    // section for every booking, and the lodging section for a stay (the
    // stay's identity is its property and who it was booked through).
    provider:
      selection.bookingReferences || (b.subtype === 'hotel' && lodging) ? b.provider : '',
    // The user controlled strip wins over the selection for the
    // reference value itself, exactly as on the buddy edition: the
    // traveler's explicit hide is never overridden by a section
    // toggle. Providers and cutoffs below stay selection driven, as
    // they do on the stripped buddy edition.
    reference: selection.bookingReferences && !stripReferences ? b.reference : '',
    address: selection.lodgingAddresses ? b.address : '',
    carrier: flight ? (b.carrier ?? null) : null,
    carrierName: flight ? (b.carrierName ?? null) : null,
    flightNumber: flight ? (b.flightNumber ?? null) : null,
    fromCode: flight ? (b.fromCode ?? null) : null,
    toCode: flight ? (b.toCode ?? null) : null,
    fromCity: selection.placesAndDates ? (b.fromCity ?? null) : null,
    toCity: selection.placesAndDates ? (b.toCity ?? null) : null,
    terminal: flight ? (b.terminal ?? null) : null,
    departureUtc: flight ? (b.departureUtc ?? null) : null,
    arrivalUtc: flight ? (b.arrivalUtc ?? null) : null,
    checkInDate: lodging ? (b.checkInDate ?? null) : null,
    checkOutDate: lodging ? (b.checkOutDate ?? null) : null,
    nights: lodging ? (b.nights ?? null) : null,
    roomType: lodging ? (b.roomType ?? null) : null,
    cutoffs: selection.bookingReferences ? b.cutoffs.map((c) => ({ label: c.label, atISO: c.atISO })) : [],
    cost: selection.costs ? costLabel(item) : null,
    balanceDue: selection.balancesDue ? balanceLabel(item) : null,
  };
}

// The fail closed checks for the configurable share, as documented at the
// top of this section. freeText is every emitted string that no section
// "carries" (dedicated fields like the reference field are its carriers
// and are exempt from the secret comparison for their own values only).
function assertShareSelectionSafe(
  share: ShareItinerary,
  freeText: readonly string[],
  input: EditionsInput,
  selection: ShareSelection,
): void {
  const findings: ShareFinding[] = [];

  // The trip's own secrets and money values in traveler typed text: always
  // checked, whatever is selected. This is the smuggling rule.
  const secretNeedles = tripBookingSecrets(input).map(foldForCompare).filter((n) => n.length > 0);
  const costNeedles = tripCostNeedles(input);
  // fix/edition-cost-needle-dates: collect the payload's own date and clock
  // strings so that a cost needle matching only inside one of them does not
  // false-positive the build.
  const dateStrings = costNeedles.length > 0 ? collectPayloadDateStrings(input) : new Set<string>();
  for (const text of freeText) {
    const hay = foldForCompare(text);
    for (const needle of secretNeedles) {
      if (hay.includes(needle)) findings.push({ category: 'reference', match: needle });
    }
    for (const needle of costNeedles) {
      if (hay.includes(needle) && !needleOnlyInDateStrings(hay, needle, dateStrings)) {
        findings.push({ category: 'currency', match: needle });
      }
    }
  }

  // Money the traveler did not select must not appear anywhere, in any
  // form: the buddy edition's discipline. Runs over every emitted string
  // except the balance carrier fields when balances were selected (those
  // values are money the traveler chose to share, in their own field).
  if (!selection.costs) {
    const scrubbed: unknown = {
      ...share,
      days: share.days.map((d) => ({
        ...d,
        bookings: d.bookings.map((b) => ({ ...b, balanceDue: null })),
      })),
    };
    const fields: string[] = [];
    collectEmittedStrings(scrubbed, fields);
    for (const field of fields) {
      if (field.length === 0) continue;
      if (shareTextFindings(field).some((d) => d.startsWith('currency'))) {
        findings.push({ category: 'currency', match: field });
        continue;
      }
      const hay = foldForCompare(field);
      for (const needle of costNeedles) {
        if (hay.includes(needle) && !needleOnlyInDateStrings(hay, needle, dateStrings)) {
          findings.push({ category: 'currency', match: needle });
        }
      }
    }
  }

  // When the share carries no deliberately secret sections (no references,
  // no contacts), the free text also gets the share scanner's pattern
  // scan, the family edition's backstop: a reference shaped or phone
  // shaped string in a title or a note fails the share closed.
  if (!selection.bookingReferences && !selection.emergencyContacts) {
    for (const text of freeText) {
      for (const d of shareTextFindings(text)) {
        findings.push({ category: 'reference', match: d });
      }
    }
  }

  if (findings.length > 0) throw new ShareSafetyError(findings);
}

export function buildShareItinerary(
  input: BuddyEditionsInput,
  selection: ShareSelection,
): ShareItinerary {
  // The user controlled reference strip (see BuddyEditionsInput):
  // when it is on, this share carries no booking reference value,
  // whatever the selection's bookingReferences toggle says.
  const stripReferences = input.stripBookingReferences === true;
  const freeText: string[] = [input.trip.title];
  const destinations = selection.placesAndDates
    ? input.trip.destinations.map((d) => d.trim()).filter((d) => d.length > 0)
    : [];
  freeText.push(...destinations);

  const days: ShareItineraryDay[] = tripDays(input).map((day) => {
    const title = selection.placesAndDates ? day.title.trim() : '';
    const note = selection.dayNotes ? day.note.trim() || null : null;
    if (title) freeText.push(title);
    if (note) freeText.push(note);
    const items: ShareItineraryItem[] = allItemsOnDay(input, day).map((item) => {
      const build = familyItemBuild(item);
      const itemNote = selection.dayNotes ? item.notes.trim() || null : null;
      freeText.push(build.title);
      if (selection.placesAndDates) {
        if (build.fromCity) freeText.push(build.fromCity);
        if (build.toCity) freeText.push(build.toCity);
      }
      if (itemNote) freeText.push(itemNote);
      return {
        kind: build.kind,
        title: build.title,
        // With stop times on, an untimed item says "No set time" rather
        // than wearing no label; with stop times off there is no time
        // column at all, so the label stays null.
        startLabel: selection.stopTimes ? startLabelFor(build.startMin) : null,
        endLabel: selection.stopTimes ? timeLabel(build.endMin) : null,
        fromCity: selection.placesAndDates ? build.fromCity : null,
        toCity: selection.placesAndDates ? build.toCity : null,
        note: itemNote,
        cost: selection.costs ? costLabel(item) : null,
      };
    });
    const bookings = anyBookingSection(selection)
      ? bookingsOnDay(input, day, false).map((item) =>
          shareBooking(item, selection, stripReferences),
        )
      : [];
    return { date: day.date, title, note, items, bookings };
  });

  const builtCore: Omit<ShareItinerary, 'snapshot'> = {
    title: input.trip.title,
    destinations,
    startDate: input.trip.startDate,
    endDate: input.trip.endDate,
    emergencyContacts: selection.emergencyContacts ? input.emergencyContacts.slice() : [],
    days,
  };
  // Stripping runs over the built share itself, before the safety
  // check and the snapshot, so every string the share emits is walked:
  // a reference value riding a field the freeText scan does not cover
  // (a cutoff label, say) is redacted, and an obfuscated survival
  // fails the build closed, the buddy edition's discipline. (Free
  // text the scan does cover keeps the share's stricter rule: a
  // reference typed into a title or a note fails closed below, strip
  // or no strip.)
  const core: Omit<ShareItinerary, 'snapshot'> = stripReferences
    ? redactBookingReferences(builtCore, input)
    : builtCore;
  assertShareSelectionSafe(core as ShareItinerary, freeText, input, selection);
  return {
    ...core,
    snapshot: buildEditionSnapshotLabel(input, {
      edition: 'Share itinerary',
      tripStartDate: core.startDate,
      tripEndDate: core.endDate,
      // The sections are probed from the BUILT share payload, exactly
      // as the other editions probe theirs, never read off the
      // selection: a selected section whose fields the payload does not
      // actually carry (no bookings on the trip, every reference empty)
      // is not claimed, and the parts the payload carries whatever the
      // selection says (the trip title and dates, the day dates, the
      // stop titles) are named truthfully, so an empty selection still
      // does not claim "no sections" over a payload full of titles and
      // dates.
      includedSections: sharePayloadSections(core),
      includesBookingReferences: core.days.some((d) =>
        d.bookings.some((b) => b.reference !== ''),
      ),
      payload: core,
    }),
  };
}

// The sections a built share payload carries, probed from its values.
// The unconditional parts come first (the payload always carries the
// trip title and its dates, and the stop titles of whatever items it
// lists), then each SHARE_SECTIONS section in display order, named only
// when a built record actually carries that section's data.
function sharePayloadSections(core: Omit<ShareItinerary, 'snapshot'>): string[] {
  const sections: string[] = [];
  const items = core.days.flatMap((d) => d.items);
  const bookings = core.days.flatMap((d) => d.bookings);
  if (core.title !== '' || core.startDate !== '' || core.endDate !== '') {
    sections.push('Trip title and dates');
  }
  if (items.length > 0) sections.push('Stop titles');
  const probed: Record<ShareSectionId, boolean> = {
    placesAndDates:
      core.destinations.length > 0 ||
      core.days.some((d) => d.title !== '') ||
      items.some((i) => i.fromCity !== null || i.toCity !== null) ||
      bookings.some((b) => b.fromCity !== null || b.toCity !== null),
    stopTimes: items.some(
      (i) =>
        (i.startLabel !== null && i.startLabel !== ANYTIME_LABEL) || i.endLabel !== null,
    ),
    flightDetails: bookings.some(
      (b) =>
        b.carrier !== null ||
        b.carrierName !== null ||
        b.flightNumber !== null ||
        b.fromCode !== null ||
        b.toCode !== null ||
        b.terminal !== null ||
        b.departureUtc !== null ||
        b.arrivalUtc !== null,
    ),
    lodgingNames: bookings.some(
      (b) =>
        b.checkInDate !== null ||
        b.checkOutDate !== null ||
        b.nights !== null ||
        b.roomType !== null,
    ),
    lodgingAddresses: bookings.some((b) => b.address !== ''),
    bookingReferences: bookings.some(
      (b) => b.reference !== '' || b.provider !== '' || b.cutoffs.length > 0,
    ),
    costs:
      items.some((i) => i.cost !== null) || bookings.some((b) => b.cost !== null),
    balancesDue: bookings.some((b) => b.balanceDue !== null && b.balanceDue !== ''),
    emergencyContacts: core.emergencyContacts.length > 0,
    dayNotes:
      core.days.some((d) => d.note !== null) || items.some((i) => i.note !== null),
  };
  for (const s of SHARE_SECTIONS) {
    if (probed[s.id]) sections.push(s.label);
  }
  return sections;
}

// The share as plain text: the preview the traveler reads, the download,
// and the clipboard copy are all this rendering, composed only of the
// checked payload's strings.
export function renderShareItineraryText(share: ShareItinerary): string {
  const lines: string[] = [...share.snapshot.lines, '', share.title];
  if (share.destinations.length > 0) lines.push(share.destinations.join(' · '));
  lines.push(share.startDate + ' to ' + share.endDate);
  if (share.emergencyContacts.length > 0) {
    lines.push('Emergency contacts: ' + share.emergencyContacts.join(' · '));
  }
  for (const day of share.days) {
    if (day.items.length === 0 && day.bookings.length === 0 && !day.note) continue;
    lines.push('');
    lines.push(day.title ? day.date + ' · ' + day.title : day.date);
    if (day.note) lines.push(day.note);
    for (const item of day.items) {
      const parts: string[] = [];
      if (item.startLabel) {
        parts.push(item.endLabel ? item.startLabel + ' to ' + item.endLabel : item.startLabel);
      }
      parts.push(item.title);
      let line = '- ' + parts.join(' · ');
      if (item.fromCity && item.toCity) line += ' (' + item.fromCity + ' to ' + item.toCity + ')';
      if (item.cost) line += ' · ' + item.cost;
      lines.push(line);
      if (item.note) lines.push('  ' + item.note);
    }
    for (const b of day.bookings) {
      const parts: string[] = [b.title];
      if (b.carrier || b.flightNumber) {
        parts.push([b.carrier, b.flightNumber].filter((p) => p).join(' '));
      }
      if (b.fromCode && b.toCode) parts.push(b.fromCode + ' to ' + b.toCode);
      if (b.departureUtc) parts.push('departs ' + b.departureUtc);
      if (b.arrivalUtc) parts.push('arrives ' + b.arrivalUtc);
      if (b.checkInDate) parts.push('check in ' + b.checkInDate);
      if (b.checkOutDate) parts.push('check out ' + b.checkOutDate);
      if (b.nights !== null) parts.push(b.nights + (b.nights === 1 ? ' night' : ' nights'));
      if (b.roomType) parts.push(b.roomType);
      if (b.provider) parts.push(b.provider);
      if (b.reference) parts.push('ref ' + b.reference);
      if (b.address) parts.push(b.address);
      if (b.cost) parts.push(b.cost);
      if (b.balanceDue) parts.push('balance due ' + b.balanceDue);
      lines.push('- Booking: ' + parts.join(' · '));
      for (const c of b.cutoffs) lines.push('  Cutoff: ' + c.label + ' ' + c.atISO);
    }
  }
  return lines.join('\n');
}

// --- Infographic edition -----------------------------------------------------
// The whole trip on one page (rendered by core/infographic.ts). It carries
// the family edition's exclusions and runs the same two fail closed layers:
// the trip's own secret strings (references, addresses, providers, costs)
// are compared, folded, against every emitted text field, and the built
// content is projected into the share view's shape for assertShareSafe.
// Its one narrowing beyond family: bench items are excluded. The family
// edition lists the day as planned including its bench; the infographic
// shows the plan only, not the options that did not make it.

export interface InfographicEditionItem {
  readonly kind: ItemKind;
  readonly title: string;
  readonly startLabel: string | null;
  readonly endLabel: string | null;
}

export interface InfographicEditionDay {
  readonly date: string;
  readonly title: string;
  /** The place the day ends in, city level only; null when no day of the
   * trip names a place at all. */
  readonly place: string | null;
  readonly startLabel: string | null;
  readonly endLabel: string | null;
  readonly items: readonly InfographicEditionItem[];
}

export interface InfographicEdition {
  readonly title: string;
  readonly destinations: readonly string[];
  readonly startDate: string;
  readonly endDate: string;
  readonly dayCount: number;
  /** The places in first visit order: the route the page draws. */
  readonly route: readonly string[];
  readonly days: readonly InfographicEditionDay[];
}

// The place a day ends in: the last city its plan items name, in plan
// order, a booking's fromCity before its toCity. Days whose items name no
// city are filled by their neighbours (see buildInfographicEdition): the
// traveler is still wherever the trip last put them.
function dayEndPlace(builds: FamilyItemBuild[]): string | null {
  let place: string | null = null;
  for (const b of builds) {
    for (const city of [b.fromCity, b.toCity]) {
      const t = city?.trim();
      if (t) place = t;
    }
  }
  return place;
}

// The family edition's known secret comparison, over a flat list of
// emitted texts: the infographic emits trip level strings (title,
// destinations, route places) that have no day or item to ride on.
function assertNoEmbeddedSecretsInTexts(texts: readonly string[], input: EditionsInput): void {
  const secretNeedles = tripBookingSecrets(input).map(foldForCompare).filter((n) => n.length > 0);
  const costNeedles = tripCostNeedles(input).filter((n) => n.length > 0);
  if (secretNeedles.length === 0 && costNeedles.length === 0) return;
  // Same date exemption for cost needles as assertNoEmbeddedSecrets.
  const dateStrings = costNeedles.length > 0 ? collectPayloadDateStrings(input) : new Set<string>();
  const findings: ShareFinding[] = [];
  for (const text of texts) {
    const hay = foldForCompare(text);
    for (const needle of secretNeedles) {
      if (hay.includes(needle)) findings.push({ category: 'reference', match: needle });
    }
    for (const needle of costNeedles) {
      if (hay.includes(needle) && !needleOnlyInDateStrings(hay, needle, dateStrings)) {
        findings.push({ category: 'reference', match: needle });
      }
    }
  }
  if (findings.length > 0) throw new ShareSafetyError(findings);
}

// fix/infographic-branch-input: buildInfographicEdition now accepts the
// trip's branch records as an optional fourth parameter. When branches
// are supplied, branchResolved includes a resolved branch's selected
// members on the infographic exactly as in the family edition;
// unresolved members stay withheld under the fail closed rule.
export function buildInfographicEdition(
  trip: Trip,
  days: Day[],
  items: Item[],
  branches?: Branch[],
): InfographicEdition {
  const input: EditionsInput = { trip, days, items, checks: [], branches };

  const built = tripDays(input).map((day) => {
    // Shared items only (private items never leave the device), branch
    // members only when resolved, and no bench items: the plan, not the
    // options. Without branch records every branch member is withheld,
    // the sanitizer's fail closed rule.
    const plan = sharedItemsOnDay(input, day).filter((i) => i.kind !== 'bench');
    const builds = plan.map(familyItemBuild);
    const times = deriveDayTimes(plan);
    return {
      date: day.date,
      title: day.title.trim(),
      rawPlace: dayEndPlace(builds),
      startMin: times.startMin,
      endMin: times.endMin,
      builds,
    };
  });

  // Fill each day's place: carry the last named place forward, then fill
  // any leading unnamed days from the first named place ahead of them.
  const places: (string | null)[] = built.map((d) => d.rawPlace);
  let last: string | null = null;
  for (let i = 0; i < places.length; i++) {
    if (places[i] !== null) last = places[i];
    else places[i] = last;
  }
  let next: string | null = null;
  for (let i = places.length - 1; i >= 0; i--) {
    if (places[i] !== null) next = places[i];
    else places[i] = next;
  }

  // The route: each place once, in first visit order.
  const route: string[] = [];
  const seen = new Set<string>();
  for (const place of places) {
    if (place === null) continue;
    const key = place.trim().toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) continue;
    seen.add(key);
    route.push(place);
  }

  const destinations = trip.destinations.map((d) => d.trim()).filter((d) => d.length > 0);

  // Fail closed, layer one: the trip's own secrets against every emitted
  // text field, trip level strings included.
  const emittedTexts: string[] = [trip.title, ...destinations, ...route];
  for (const day of built) {
    emittedTexts.push(day.title);
    for (const b of day.builds) {
      emittedTexts.push(b.title);
      if (b.fromCity !== null) emittedTexts.push(b.fromCity);
      if (b.toCity !== null) emittedTexts.push(b.toCity);
    }
  }
  assertNoEmbeddedSecretsInTexts(emittedTexts, input);

  // Fail closed, layer two: project everything emitted into the share
  // view's shape and run its safety assertion, exactly as the family
  // edition does. Trip level strings ride as synthetic items on a
  // synthetic first day so they are scanned too.
  const projection: ShareTrip = {
    days: [
      {
        date: trip.startDate,
        items: [
          { kind: 'anchor', title: trip.title, startMin: null, endMin: null, fromCity: null, toCity: null },
          ...destinations.map(
            (d): ShareItem => ({
              kind: 'anchor',
              title: d,
              startMin: null,
              endMin: null,
              fromCity: null,
              toCity: null,
            }),
          ),
          ...route.map(
            (p): ShareItem => ({
              kind: 'anchor',
              title: p,
              startMin: null,
              endMin: null,
              fromCity: null,
              toCity: null,
            }),
          ),
        ],
      },
      ...built.map((day) => {
        const shareItems: ShareItem[] = day.builds.map((b) => ({
          kind: b.kind,
          title: b.title,
          startMin: b.startMin,
          endMin: b.endMin,
          fromCity: b.fromCity,
          toCity: b.toCity,
        }));
        if (day.title) {
          shareItems.push({
            kind: 'anchor',
            title: day.title,
            startMin: null,
            endMin: null,
            fromCity: null,
            toCity: null,
          });
        }
        return { date: day.date, items: shareItems };
      }),
    ],
  };
  assertShareSafe(projection);

  return {
    title: trip.title,
    destinations,
    startDate: trip.startDate,
    endDate: trip.endDate,
    dayCount: built.length,
    route,
    days: built.map((day, i) => ({
      date: day.date,
      title: day.title,
      place: places[i],
      startLabel: timeLabel(day.startMin),
      endLabel: timeLabel(day.endMin),
      items: day.builds.map((b) => ({
        kind: b.kind,
        title: b.title,
        startLabel: timeLabel(b.startMin),
        endLabel: timeLabel(b.endMin),
      })),
    })),
  };
}

// --- Exports summary card ----------------------------------------------------
// The Exports view is a long document of editions. These lines are its
// summary card: what editions exist and the state of each, read off the
// built editions themselves. A null edition was withheld or could not
// be built, and the line says so plainly rather than omitting it.

export interface ExportsSummaryInput {
  readonly family: FamilyEdition | null;
  readonly buddy: SafetyBuddyEdition | null;
  readonly print: PrintEssentials | null;
  /** Whether the infographic edition built. Omitted: no line for it. */
  readonly infographicReady?: boolean;
}

function countWord(n: number, one: string, many: string): string {
  return n + ' ' + (n === 1 ? one : many);
}

export function exportsSummaryLines(input: ExportsSummaryInput): string[] {
  const lines: string[] = [];
  if (input.family) {
    const stops = input.family.days.reduce((n, d) => n + d.items.length, 0);
    lines.push(
      'Share with family: ready. ' +
        countWord(input.family.days.length, 'day', 'days') +
        ', ' +
        countWord(stops, 'stop', 'stops') +
        '. No money, no references, no street addresses.',
    );
  } else {
    lines.push('Share with family: not available.');
  }
  if (input.buddy) {
    const bookings = input.buddy.days.reduce((n, d) => n + d.bookings.length, 0);
    lines.push(
      'Share with a trusted contact: ready. ' +
        countWord(bookings, 'booking', 'bookings') +
        ', ' +
        countWord(input.buddy.emergencyContacts.length, 'emergency contact', 'emergency contacts') +
        '.',
    );
  } else {
    lines.push('Share with a trusted contact: not available.');
  }
  if (input.infographicReady !== undefined) {
    lines.push(
      input.infographicReady
        ? 'Infographic edition: ready. The whole trip on one page.'
        : 'Infographic edition: not available.',
    );
  }
  if (input.print) {
    lines.push(
      'Print essentials: ready. ' +
        countWord(input.print.sections.length, 'section', 'sections') +
        ', costs included.',
    );
  } else {
    lines.push('Print essentials: not available.');
  }
  return lines;
}
