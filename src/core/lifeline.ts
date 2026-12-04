// Lock screen lifeline: one trip day as a phone wallpaper image.
//
// Proposal 14 (ideal form round 1): a generated image per trip day
// carrying the things a traveler needs at 1 percent battery without
// unlocking: the date, the day's anchors and bookings in time order,
// the night's lodging name and stored address, and the emergency
// number for the country the day is in, named. Readable without
// unlocking because it IS the lock screen: the traveler downloads
// the SVG and sets it as wallpaper themselves; the app never claims
// to set it.
//
// Discipline, following the Line You Walked poster
// (src/core/line-poster.ts): pure and deterministic. The same input
// always produces the byte identical SVG. Everything on the image
// comes from data that exists, and a piece that does not exist is
// omitted rather than invented:
//   * no stay covering the night: no lodging block at all;
//   * no essentials entry for the day's country: no emergency block;
//   * no buddy phone line, ever: no emergency contacts store exists
//     in the app, and the image must not fabricate one. The only
//     numbers on the image are the country's published emergency
//     numbers from the essentials content.
// Text is the traveler's own data exactly as stored, including local
// script addresses: nothing is transliterated, translated, or
// reformatted. Rendered lines are fitted to the canvas (see
// LIFELINE_TEXT_BUDGETS below): titles and entry lines truncate with
// a single ellipsis character when they exceed their budget, and
// the stay address wraps at spaces onto at most 2 lines before the
// same ellipsis backstop applies. Fitting never reorders or
// normalizes characters; it only wraps or cuts.
//
// The night's stay is resolved exactly the way the day views resolve
// it: core/stay-days stayPresenceForDay over the trip's days and
// items (check in through the night before check out, night count
// fallback, home day fallback). The first presence wins, in the
// stays' own order (sortOrder, then id; see orderedPresences).
//
// The day's country is resolved from the day itself first (the city
// the day belongs to, via core/jit cityForDay, looked up in the
// essentials content), then from the night's stay, then carried
// forward from earlier days of the trip (the traveler is still
// wherever the trip last put them, the infographic's fill rule),
// then from the trip's destinations in order. A place that resolves
// to no essentials entry yields no emergency block.

import { contentForPlace, type CountryEssentials } from '../data/essentials-content';
import { cityForDay } from './jit';
import { stayPresenceForDay } from './stay-days';
import { dateLabelWithYear, minutesToLabel } from './time';
import type { Day, Item, ItemKind, Trip } from './types';

// Phone lock screen, in points: the viewBox is the wallpaper canvas.
// The serialized file is sized at 3x so it stays crisp as wallpaper.
export const LIFELINE_WIDTH = 390;
export const LIFELINE_HEIGHT = 844;

export const LIFELINE_COLORS = {
  ground: '#14101e',
  ink: '#ffffff',
  inkSoft: '#e8e2d9',
  muted: '#b8b0a4',
  accent: '#ff8a5c',
  rule: '#3d362e',
} as const;

const C = LIFELINE_COLORS;
const FONT = 'sans-serif';

/** Usable text width: the canvas minus the 24 point inset on each side. */
export const LIFELINE_USABLE_WIDTH = LIFELINE_WIDTH - 48;

/**
 * Per font size character budgets for rendered lines. Derived from
 * the usable width assuming an average glyph advance of about
 * 0.5 em for sans-serif mixed case text: budget(size) is
 * floor(342 / (size * 0.5)). That gives 52 at 13, 45 at 15, 42 at
 * 16, and 26 at 26. Every line renderSvg emits is fitted to the
 * budget for its size, so no line can spill past the right edge.
 */
export const LIFELINE_TEXT_BUDGETS: Readonly<Record<number, number>> = {
  13: 52,
  15: 45,
  16: 42,
  26: 26,
};

const ELLIPSIS = '…';

function budgetForSize(size: number): number {
  return LIFELINE_TEXT_BUDGETS[size] ?? Math.floor(LIFELINE_USABLE_WIDTH / (size * 0.5));
}

function charLength(text: string): number {
  return [...text].length;
}

/** Cut a line to its budget, marking the cut with one ellipsis. */
function truncateToBudget(text: string, budget: number): string {
  const chars = [...text];
  if (chars.length <= budget) return text;
  return chars.slice(0, budget - 1).join('') + ELLIPSIS;
}

function fitLine(text: string, size: number): string {
  return truncateToBudget(text, budgetForSize(size));
}

/**
 * Wrap an address at spaces onto at most maxLines lines of at most
 * budget characters each. Text that fits keeps every character:
 * joining the lines with a single space reproduces the stored
 * string. A single unbroken token longer than the budget, or text
 * that still remains after maxLines lines, truncates with the
 * ellipsis as the only mark.
 */
function wrapAddress(text: string, budget: number, maxLines: number): string[] {
  if (charLength(text) <= budget) return [text];
  const lines: string[] = [];
  let current = '';
  let truncated = false;
  for (const word of text.split(' ')) {
    if (charLength(word) > budget) {
      if (current) lines.push(current);
      lines.push(truncateToBudget(word, budget));
      truncated = true;
      break;
    }
    if (current === '') {
      current = word;
    } else if (charLength(current) + 1 + charLength(word) <= budget) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (!truncated && current) lines.push(current);
  if (lines.length <= maxLines && !truncated) return lines;
  const kept = lines.slice(0, maxLines);
  const last = kept[kept.length - 1];
  kept[kept.length - 1] = last.endsWith(ELLIPSIS)
    ? last
    : charLength(last) >= budget
      ? truncateToBudget(last, budget)
      : last + ELLIPSIS;
  return kept;
}

export interface LifelineEntry {
  readonly kind: ItemKind;
  readonly title: string;
  /** Clock label, or "No set time" for an untimed entry. */
  readonly startLabel: string;
  readonly endLabel: string | null;
}

export interface LifelineStay {
  readonly name: string;
  /** The stored address exactly as stored; null when none is stored. */
  readonly address: string | null;
}

export interface LifelineEmergencyNumber {
  readonly label: string;
  readonly number: string;
}

export interface LifelineEmergency {
  readonly country: string;
  readonly numbers: readonly LifelineEmergencyNumber[];
}

export interface Lifeline {
  readonly width: number;
  readonly height: number;
  readonly date: string;
  readonly dateLabel: string;
  readonly dayTitle: string;
  readonly entries: readonly LifelineEntry[];
  readonly stay: LifelineStay | null;
  readonly emergency: LifelineEmergency | null;
  /** The serialized, wallpaper ready SVG document. */
  readonly svg: string;
}

export interface LifelineInput {
  trip: Trip;
  day: Day;
  days: readonly Day[];
  items: readonly Item[];
}

function escapeXml(text: string): string {
  return text
    // XML 1.0 forbids these control characters outright: left in,
    // they make the whole document unparseable, not just ugly.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Stay presences in a canonical order: the stays' own order
 * (sortOrder, then id), never the caller's array order. Two inputs
 * holding the same items in different orders must build the byte
 * identical lifeline, and the repository's trip item list carries
 * no order of its own, so "first presence wins" is only meaningful
 * against this order.
 */
function orderedPresences(
  day: Day,
  days: readonly Day[],
  items: readonly Item[],
): ReturnType<typeof stayPresenceForDay> {
  return stayPresenceForDay(day, days, items)
    .slice()
    .sort(
      (a, b) =>
        a.item.sortOrder - b.item.sortOrder ||
        (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0),
    );
}

function compareEntries(a: Item, b: Item): number {
  if (a.startMin !== b.startMin) {
    if (a.startMin === null) return 1;
    if (b.startMin === null) return -1;
    return a.startMin - b.startMin;
  }
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * The stay chain for one day: the night's stay's cities, then its
 * address tail, may name a place the day's own city derivation did
 * not resolve. Shared by the day itself and by the carry forward
 * over earlier days, so both resolve a stay the same way.
 */
function contentFromStay(
  day: Day,
  days: readonly Day[],
  items: readonly Item[],
): CountryEssentials | null {
  for (const presence of orderedPresences(day, days, items)) {
    const b = presence.item.booking;
    if (!b) continue;
    for (const place of [b.toCity, b.fromCity]) {
      if (place) {
        const found = contentForPlace(place);
        if (found) return found;
      }
    }
    if (b.address.trim()) {
      const tail = b.address.split(',').pop()?.trim() ?? '';
      if (tail) {
        const found = contentForPlace(tail);
        if (found) return found;
      }
    }
  }
  return null;
}

/** One day's own resolution: its city first, then its stay chain. */
function contentFromDayItself(
  day: Day,
  days: readonly Day[],
  items: readonly Item[],
): CountryEssentials | null {
  const city = cityForDay(day, items)?.city ?? null;
  if (city) {
    const found = contentForPlace(city);
    if (found) return found;
  }
  return contentFromStay(day, days, items);
}

function contentForDay(
  day: Day,
  days: readonly Day[],
  items: readonly Item[],
  trip: Trip,
): CountryEssentials | null {
  // 1 and 2. The day itself: the city it belongs to, then the
  // night's stay (its address tail or its cities may name a place
  // the day's own items did not resolve).
  const own = contentFromDayItself(day, days, items);
  if (own) return own;
  // 3. Carried forward: the last earlier day that resolves, in date
  // order. The traveler is still in that country until the trip
  // puts them somewhere else. An earlier day resolves the same way
  // the day itself does: its city, then its stay chain. A stay
  // booking's cities or address may be an earlier day's only place
  // evidence, and it counts here exactly as it would on that day.
  const ordered = days
    .filter((d) => d.tripId === trip.id && d.date < day.date)
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let carried: CountryEssentials | null = null;
  for (const earlier of ordered) {
    const found = contentFromDayItself(earlier, days, items);
    if (found) carried = found;
  }
  if (carried) return carried;
  // 4. The trip's destinations, in the order the traveler wrote them.
  for (const destination of trip.destinations) {
    const found = contentForPlace(destination);
    if (found) return found;
  }
  return null;
}

function renderSvg(args: {
  dateLabel: string;
  dayTitle: string;
  entries: readonly LifelineEntry[];
  stay: LifelineStay | null;
  emergency: LifelineEmergency | null;
}): string {
  const parts: string[] = [];
  parts.push(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      LIFELINE_WIDTH * 3 +
      '" height="' +
      LIFELINE_HEIGHT * 3 +
      '" viewBox="0 0 ' +
      LIFELINE_WIDTH +
      ' ' +
      LIFELINE_HEIGHT +
      '">',
  );
  parts.push(
    '<rect x="0" y="0" width="' + LIFELINE_WIDTH + '" height="' + LIFELINE_HEIGHT + '" fill="' + C.ground + '"/>',
  );
  const text = (
    x: number,
    y: number,
    size: number,
    fill: string,
    value: string,
    weight?: string,
  ): void => {
    parts.push(
      '<text x="' + x + '" y="' + y + '" font-family="' + FONT + '" font-size="' + size + '"' +
        (weight ? ' font-weight="' + weight + '"' : '') +
        ' fill="' + fill + '">' + escapeXml(value) + '</text>',
    );
  };
  // Fit every line to its per size budget before anything is placed.
  const emergencyLines: string[] = args.emergency
    ? args.emergency.numbers.map((n) => fitLine(n.label + ': ' + n.number, 16))
    : [];
  const addressLines: string[] =
    args.stay?.address != null
      ? wrapAddress(args.stay.address, budgetForSize(13), 2)
      : [];

  // Footer blocks sit at fixed positions from the bottom, so the
  // lodging and emergency lines are where the thumb expects them
  // however long the day is: emergency last, stay above it. The
  // footer zone starts at the topmost footer element: the rule
  // above the emergency block, or the Tonight label when a stay
  // sits above that. With no footer at all the zone starts at the
  // bottom margin. Entries are capped to the rows above this zone
  // (see below), so the footer blocks never move for entries and
  // are never overwritten by them.
  let footerTop = LIFELINE_HEIGHT - 32;
  {
    let bottom = LIFELINE_HEIGHT - 32;
    if (args.emergency) {
      bottom -= emergencyLines.length * 24;
      bottom -= 16;
      footerTop = bottom;
      bottom -= 24;
    }
    if (args.stay) {
      bottom -= addressLines.length * 22;
      bottom -= 22;
      footerTop = bottom;
    }
  }

  // Header: what this image is, and the day it belongs to.
  text(24, 64, 13, C.accent, fitLine('LIFELINE', 13), '600');
  text(24, 100, 26, C.ink, fitLine(args.dateLabel, 26), '600');
  if (args.dayTitle) text(24, 126, 15, C.inkSoft, fitLine(args.dayTitle, 15));

  // The day's anchors and bookings, in time order. Rows start at
  // y=168 and advance 52 (title baseline 20 below the row top). A
  // row fits only when its title baseline stays at least 24 points
  // above the footer zone. Every entry is one row under this rule,
  // timed and untimed rows alike: untimed rows cap too, keeping the
  // rule uniform. When entries are omitted, the last fitting row
  // is an honest cap line in the entry title style carrying the
  // true omitted count.
  const ENTRY_START_Y = 168;
  const ENTRY_ROW_HEIGHT = 52;
  const ENTRY_FOOTER_GAP = 24;
  let maxRows = 0;
  while (
    ENTRY_START_Y + maxRows * ENTRY_ROW_HEIGHT + 20 <=
    footerTop - ENTRY_FOOTER_GAP
  ) {
    maxRows += 1;
  }
  const omitted =
    args.entries.length > maxRows ? args.entries.length - (maxRows - 1) : 0;
  const visibleEntries = omitted > 0 ? args.entries.slice(0, maxRows - 1) : args.entries;
  let y = ENTRY_START_Y;
  for (const entry of visibleEntries) {
    const when = entry.endLabel
      ? entry.startLabel + ' to ' + entry.endLabel
      : entry.startLabel;
    text(24, y, 13, C.accent, fitLine(when, 13));
    text(24, y + 20, 15, C.ink, fitLine(entry.title, 15));
    y += ENTRY_ROW_HEIGHT;
  }
  if (omitted > 0) {
    text(24, y + 20, 15, C.ink, fitLine('+ ' + omitted + ' more stops', 15));
  }

  let bottom = LIFELINE_HEIGHT - 32;
  if (args.emergency) {
    for (let i = emergencyLines.length - 1; i >= 0; i--) {
      text(24, bottom, 16, C.ink, emergencyLines[i], i === 0 ? '600' : undefined);
      bottom -= 24;
    }
    text(24, bottom, 13, C.accent, fitLine('Emergency in ' + args.emergency.country, 13), '600');
    bottom -= 16;
    parts.push(
      '<rect x="24" y="' + bottom + '" width="' + (LIFELINE_WIDTH - 48) + '" height="1" fill="' + C.rule + '"/>',
    );
    bottom -= 24;
  }
  if (args.stay) {
    for (let i = addressLines.length - 1; i >= 0; i--) {
      text(24, bottom, 13, C.inkSoft, addressLines[i]);
      bottom -= 22;
    }
    text(24, bottom, 16, C.ink, fitLine(args.stay.name, 16), '600');
    bottom -= 22;
    text(24, bottom, 13, C.accent, 'Tonight', '600');
  }
  parts.push('</svg>');
  return parts.join('\n');
}

export function buildLifeline(input: LifelineInput): Lifeline {
  const { trip, day, days, items } = input;
  const entries: LifelineEntry[] = items
    .filter(
      (i) =>
        i.tripId === trip.id &&
        i.dayId === day.id &&
        i.status !== 'dropped' &&
        (i.kind === 'anchor' || i.kind === 'booking'),
    )
    .slice()
    .sort(compareEntries)
    .map((i) => ({
      kind: i.kind,
      title: i.title.trim(),
      startLabel: i.startMin === null ? 'No set time' : minutesToLabel(i.startMin),
      endLabel:
        i.endMin !== null && i.startMin !== null && i.endMin !== i.startMin
          ? minutesToLabel(i.endMin)
          : null,
    }));

  const presence = orderedPresences(day, days, items)[0] ?? null;
  const stay: LifelineStay | null = presence
    ? {
        name: presence.propertyName.trim(),
        address: presence.item.booking?.address.trim()
          ? presence.item.booking.address
          : null,
      }
    : null;

  const content = contentForDay(day, days, items, trip);
  const emergency: LifelineEmergency | null =
    content && content.emergency.length > 0
      ? {
          country: content.country,
          numbers: content.emergency.map((n) => ({ label: n.label, number: n.number })),
        }
      : null;

  const dateLabel = dateLabelWithYear(day.date);
  const dayTitle = day.title.trim();
  const svg = renderSvg({ dateLabel, dayTitle, entries, stay, emergency });
  return {
    width: LIFELINE_WIDTH,
    height: LIFELINE_HEIGHT,
    date: day.date,
    dateLabel,
    dayTitle,
    entries,
    stay,
    emergency,
    svg,
  };
}

/** The download filename for one day's lifeline. */
export function lifelineFilename(day: Day): string {
  return 'lifeline-' + day.date + '.svg';
}

/** The download filename for one day's lifeline as plain text. */
export function lifelineTextFilename(day: Day): string {
  return 'lifeline-' + day.date + '.txt';
}

/**
 * The lifeline as plain text: the same facts as the image, in the
 * same order, for the paths an image cannot take (a printed slip in
 * a pocket, a text message to oneself, a notes app). Deterministic:
 * the same lifeline always renders the same text. Unlike the image
 * there is no canvas budget here, so nothing is truncated: titles
 * and the stay address carry every stored character. The discipline
 * is otherwise identical: a piece that does not exist is omitted
 * rather than invented, and there is no buddy phone line, ever.
 */
export function renderLifelineText(lifeline: Lifeline): string {
  const lines: string[] = [];
  lines.push('LIFELINE');
  lines.push(lifeline.dateLabel);
  if (lifeline.dayTitle) lines.push(lifeline.dayTitle);
  lines.push('');
  for (const entry of lifeline.entries) {
    const when = entry.endLabel
      ? entry.startLabel + ' to ' + entry.endLabel
      : entry.startLabel;
    lines.push(when + ': ' + entry.title);
  }
  if (lifeline.stay) {
    if (lifeline.entries.length > 0) lines.push('');
    lines.push('Tonight');
    lines.push(lifeline.stay.name);
    if (lifeline.stay.address !== null) lines.push(lifeline.stay.address);
  }
  if (lifeline.emergency) {
    lines.push('');
    lines.push('Emergency in ' + lifeline.emergency.country);
    for (const n of lifeline.emergency.numbers) {
      lines.push(n.label + ': ' + n.number);
    }
  }
  return lines.join('\n');
}

/**
 * Plain text lifeline for one day, generated from the same input as
 * the image (buildLifeline), so the morning's paper and text copy
 * can never disagree with the lock screen about the day's anchors,
 * tonight's stay and address, or the emergency numbers.
 */
export function buildLifelineText(input: LifelineInput): string {
  return renderLifelineText(buildLifeline(input));
}
