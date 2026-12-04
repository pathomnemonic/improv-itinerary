// "Download for Google Docs": the file route to a Google Doc.
//
// UI-SPEC.md offers the family edition "as a Google Doc in the
// traveler's own Drive (through their connected Google account when
// granted, otherwise as a file they can open in Docs)". No Google
// account connection exists in this app, so this module builds the
// file route, and only the file route: a clean HTML document (the
// format Google Docs opens and converts natively) whose content is
// the edition rendered as a simple document: a heading, then per day
// a heading, the times, and the stops. Nothing here connects to
// Drive, uploads anything, or claims to; the exports view labels it
// as a file to open in Docs.
//
// The content comes from the edition builders (core/editions.ts),
// never from the raw trip, so the file carries exactly the edition's
// field set and exclusions: the family file has no references, no
// money, no street addresses; the buddy file has the booking detail
// and the emergency contacts, and still no money or payment data.
import {
  buildFamilyEdition,
  buildSafetyBuddyEdition,
  type BuddyEditionsInput,
  type FamilyEdition,
  type SafetyBuddyEdition,
} from './editions';
import {
  assertShareSafe,
  ShareSafetyError,
  shareTextFindings,
  type ShareFinding,
  type ShareItem,
  type ShareTrip,
} from './share';
import type { EditionKind } from './edition-links';

export interface GoogleDocFile {
  readonly filename: string;
  readonly contentType: 'text/html';
  readonly content: string;
}

export const GOOGLE_DOC_CONTENT_TYPE = 'text/html' as const;

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function itemLine(item: FamilyEdition['days'][number]['items'][number]): string {
  const parts: string[] = [];
  if (item.startLabel) {
    parts.push(item.endLabel ? item.startLabel + ' to ' + item.endLabel : item.startLabel);
  }
  parts.push(item.title);
  let line = parts.join(' · ');
  if (item.fromCity && item.toCity) line += ' (' + item.fromCity + ' to ' + item.toCity + ')';
  return line;
}

function daySection(
  date: string,
  title: string,
  itemLines: readonly string[],
  extraLines: readonly string[],
): string {
  const head = title ? date + ' · ' + title : date;
  const items = itemLines.map((l) => '<p>' + esc(l) + '</p>').join('');
  const extra = extraLines.map((l) => '<p>' + esc(l) + '</p>').join('');
  return '<h2>' + esc(head) + '</h2>' + items + extra;
}

function documentShell(heading: string, body: string): string {
  return (
    '<!DOCTYPE html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>' +
    esc(heading) +
    '</title>\n</head>\n<body>\n<h1>' +
    esc(heading) +
    '</h1>\n' +
    body +
    '\n</body>\n</html>\n'
  );
}

// The prebuilt edition entry points assert safety themselves, exactly
// as the builders do, so a hand built or tampered edition cannot ride
// this file route past the scans: the family edition is projected into
// the share view's shape and assertShareSafe must pass (day titles ride
// as synthetic item titles, as in the family builder), and the buddy
// edition gets the buddy builder's cost free scan over every string it
// carries. A finding throws ShareSafetyError and no file is produced.
function assertFamilyEditionSafe(edition: FamilyEdition): void {
  const projection: ShareTrip = {
    days: edition.days.map((day) => {
      const items: ShareItem[] = day.items.map((i) => ({
        kind: i.kind,
        title: i.title,
        startMin: null,
        endMin: null,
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
}

function collectEmittedStrings(v: unknown, out: string[]): void {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => collectEmittedStrings(x, out));
  else if (typeof v === 'object' && v !== null) {
    for (const k of Object.keys(v)) {
      collectEmittedStrings((v as Record<string, unknown>)[k], out);
    }
  }
}

function assertBuddyEditionSafe(edition: SafetyBuddyEdition): void {
  const fields: string[] = [];
  collectEmittedStrings(edition, fields);
  const findings: ShareFinding[] = [];
  for (const field of fields) {
    if (field.length === 0) continue;
    if (shareTextFindings(field).some((d) => d.startsWith('currency'))) {
      findings.push({ category: 'currency', match: field });
    }
  }
  if (findings.length > 0) throw new ShareSafetyError(findings);
}

function snapshotBlock(lines: readonly string[]): string {
  return lines.map((l) => '<p>' + esc(l) + '</p>').join('') + '\n';
}

// The family edition as a Google Docs file.
export function familyEditionGoogleDoc(edition: FamilyEdition): GoogleDocFile {
  assertFamilyEditionSafe(edition);
  const body = snapshotBlock(edition.snapshot.lines) + edition.days
    .filter((d) => d.items.length > 0)
    .map((d) => daySection(d.date, d.title, d.items.map(itemLine), []))
    .join('\n');
  return {
    filename: 'family-edition.html',
    contentType: GOOGLE_DOC_CONTENT_TYPE,
    content: documentShell('Share with family', body),
  };
}

// The safety buddy edition as a Google Docs file: the family document
// plus the emergency contacts and, per day, the booking detail lines
// (provider, reference, address, flight and stay facts).
export function safetyBuddyEditionGoogleDoc(edition: SafetyBuddyEdition): GoogleDocFile {
  assertBuddyEditionSafe(edition);
  const contacts =
    edition.emergencyContacts.length > 0
      ? '<p>Emergency contacts: ' + esc(edition.emergencyContacts.join(' · ')) + '</p>\n'
      : '';
  const body = edition.days
    .filter((d) => d.items.length > 0 || d.bookings.length > 0)
    .map((d) =>
      daySection(
        d.date,
        d.title,
        d.items.map(itemLine),
        d.bookings.map((b) => {
          const parts: string[] = ['Booking: ' + b.title];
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
          return parts.join(' · ');
        }),
      ),
    )
    .join('\n');
  return {
    filename: 'safety-buddy-edition.html',
    contentType: GOOGLE_DOC_CONTENT_TYPE,
    content: documentShell(
      'Share with a trusted contact',
      snapshotBlock(edition.snapshot.lines) + contacts + body,
    ),
  };
}

// Build the file for one edition straight from the trip input, through
// the edition builder (so its fail closed scans run first; a refusal
// throws and no file is produced).
export function buildGoogleDocFile(
  input: BuddyEditionsInput,
  kind: EditionKind,
): GoogleDocFile {
  return kind === 'family'
    ? familyEditionGoogleDoc(buildFamilyEdition(input))
    : safetyBuddyEditionGoogleDoc(buildSafetyBuddyEdition(input));
}
