// Calendar export for Improv Itinerary. Builds an RFC 5545 iCalendar document for a
// whole trip from the types in types.ts and the helpers in derive.ts.
// It never imports the repository: exportTripCalendar takes a structural
// source instead, so this module stays usable with the local repo, a remote
// repo, or a test double.

import { checkIsOpen } from '../core/checks';
import type { Branch, Check, Day, Item, Trip } from '../core/types';
import { isTimed, leaveByMin, visibleUnderBranch } from '../core/derive';
import { cityForDay } from '../core/jit';
import { zoneFor, zoneForCity } from '../core/tz';

// A structural match for Repo. The repo's method names are kept exactly,
// so a Repo can be passed wherever a CalendarSource is expected.
export type CalendarSource = {
  getTrip(tripId: string): Promise<Trip | null>;
  listDays(tripId: string): Promise<Day[]>;
  listTripItems(tripId: string): Promise<Item[]>;
  listBranches(dayId: string): Promise<Branch[]>;
  listChecks(tripId: string): Promise<Check[]>;
};

// Everything the calendar builder needs for one trip, already loaded.
export interface CalendarInput {
  trip: Trip;
  days: Day[];
  items: Item[];
  branches: Branch[];
  checks: Check[];
}

export interface CalendarOptions {
  // Only items the viewer may see are exported. When omitted, every shared
  // item is exported and private items are not, which matches what a
  // logged-out / shared read can see.
  viewerId?: string | null;
  // DTSTAMP. Defaults to the current time.
  now?: Date;
}

export interface LocalMoment {
  date: string;
  min: number;
}

interface EventTiming {
  startLine: string;
  endLine: string | null;
  local: LocalMoment | null;
  transparent: boolean;
}

// Check deadlines carry a date only, so alarms fire at 9:00 AM local time
// on the deadline date. This is the one assumption the model forces.
const CHECK_ALARM_LOCAL_MIN = 540;
const PRODID = '-//Improv Itinerary//Calendar Export//EN';
const UID_DOMAIN = 'daybench';
const MAX_LINE_OCTETS = 75;
const MIN_PER_DAY = 1440;

// Text and line handling.
const encoder = new TextEncoder();

// RFC 5545, section 3.3.11: escape backslash first, then the characters
// that are special in a TEXT value. A real newline becomes the two
// characters \n, not a line break in the .ics file.
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

// RFC 5545, section 3.1: a content line is at most 75 octets long.
// Continuation lines start with one space, which is not part of the value.
// Folding is measured in UTF-8 octets, not characters, so a line with
// multibyte characters folds at the same byte offset as a reader expects.
export function foldLine(line: string): string[] {
  const bytes = encoder.encode(line);
  if (bytes.length <= MAX_LINE_OCTETS) return [line];
  const out: string[] = [];
  let start = 0;
  while (start < bytes.length) {
    const isContinuation = start > 0;
    const limit = MAX_LINE_OCTETS - (isContinuation ? 1 : 0);
    let end = Math.min(start + limit, bytes.length);
    // Never split a UTF-8 sequence. Back off until the cut lands on a
    // character boundary.
    while (end > start && (bytes[end] & 0xc0) === 0x80) end--;
    if (end === start) end = start + 1;
    out.push((isContinuation ? ' ' : '') + new TextDecoder().decode(bytes.slice(start, end)));
    start = end;
  }
  return out;
}

// Push a folded, escaped TEXT property, or nothing when the value is empty.
function textProp(lines: string[], name: string, value: string): void {
  if (value === '') return;
  lines.push(...foldLine(`${name}:${escapeText(value)}`));
}

function pad(n: number, digits = 2): string {
  return String(n).padStart(digits, '0');
}

// Date, time, and duration handling.
function dayNumber(date: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 86400000);
}

function compactDate(n: number): string {
  const d = new Date(n * 86400000);
  return pad(d.getUTCFullYear(), 4) + pad(d.getUTCMonth() + 1, 2) + pad(d.getUTCDate(), 2);
}

function formatDateValue(date: string, addDays = 0): string | null {
  const n = dayNumber(date);
  return n === null ? null : compactDate(n + addDays);
}

function formatFloating(moment: LocalMoment): string | null {
  const base = dayNumber(moment.date);
  if (base === null) return null;
  const total = Math.round(moment.min);
  const dayOffset = Math.floor(total / MIN_PER_DAY);
  const rest = total - dayOffset * MIN_PER_DAY;
  return (
    compactDate(base + dayOffset) +
    'T' +
    pad(Math.floor(rest / 60), 2) +
    pad(rest % 60, 2) +
    '00'
  );
}

export function formatUtc(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return (
    pad(d.getUTCFullYear(), 4) +
    pad(d.getUTCMonth() + 1, 2) +
    pad(d.getUTCDate(), 2) +
    'T' +
    pad(d.getUTCHours(), 2) +
    pad(d.getUTCMinutes(), 2) +
    pad(d.getUTCSeconds(), 2) +
    'Z'
  );
}

function minutesBetween(from: LocalMoment, to: LocalMoment): number | null {
  const a = dayNumber(from.date);
  const b = dayNumber(to.date);
  if (a === null || b === null) return null;
  return (b - a) * MIN_PER_DAY + to.min - from.min;
}

// A positive or negative offset in minutes as an RFC 5545 DURATION, for
// example PT15M, -PT1H30M, or P1DT2H. A zero offset is PT0M.
export function formatDuration(totalMin: number): string {
  const sign = totalMin < 0 ? '-' : '';
  let rest = Math.abs(Math.round(totalMin));
  if (rest === 0) return 'PT0M';
  const days = Math.floor(rest / MIN_PER_DAY);
  rest -= days * MIN_PER_DAY;
  const hours = Math.floor(rest / 60);
  const mins = rest % 60;
  let out = sign + 'P';
  if (days > 0) out += days + 'D';
  if (hours > 0 || mins > 0) {
    out += 'T';
    if (hours > 0) out += hours + 'H';
    if (mins > 0) out += mins + 'M';
  }
  return out;
}

// Event timing.
function isFlight(item: Item): boolean {
  return item.kind === 'booking' && item.booking !== null && item.booking.subtype === 'flight';
}

// The day's IANA zone, resolved the way the Today header resolves it
// (ui/journey dayZoneFor): the day's derived city first, then its
// flight endpoints, landing airport first. Null when nothing the app
// knows names a zone for the day; those events keep the historical
// floating form rather than inventing a zone.
export function zoneForDay(day: Day, items: readonly Item[]): string | null {
  const derivedCity = cityForDay(day, items)?.city;
  if (derivedCity) {
    const zone = zoneForCity(derivedCity);
    if (zone) return zone;
  }
  const flights = items
    .filter(
      (i) =>
        i.dayId === day.id &&
        i.status !== 'dropped' &&
        i.kind === 'booking' &&
        i.booking?.subtype === 'flight',
    )
    .sort((a, b) => a.sortOrder - b.sortOrder);
  if (flights.length > 0) {
    const last = flights[flights.length - 1];
    if (last.booking?.toCode) {
      const zone = zoneFor(last.booking.toCode);
      if (zone) return zone;
    }
  }
  for (const flight of flights) {
    for (const code of [flight.booking?.toCode, flight.booking?.fromCode]) {
      if (!code) continue;
      const zone = zoneFor(code);
      if (zone) return zone;
    }
  }
  return null;
}

// A DTSTART or DTEND property line for a local wall moment: with the
// day's zone named as TZID when it is known, so calendar apps anchor
// the event and its reminders in the place's timeline; floating (the
// historical form) only when no zone is known.
function localTimeLine(name: string, value: string, zone: string | null): string {
  return zone ? name + ';TZID=' + zone + ':' + value : name + ':' + value;
}

function timingFor(item: Item, day: Day, zone: string | null = null): EventTiming | null {
  const b = item.booking;
  const localStart: LocalMoment | null =
    item.startMin !== null ? { date: day.date, min: item.startMin } : null;

  // Flights span departure to arrival as UTC instants.
  if (isFlight(item) && b && b.departureUtc) {
    const start = formatUtc(b.departureUtc);
    if (start === null) return null;
    const end = b.arrivalUtc ? formatUtc(b.arrivalUtc) : null;
    // An arrival at or before departure is a data error. Keep the flight, drop the end.
    return {
      startLine: 'DTSTART:' + start,
      endLine: end !== null && end > start ? 'DTEND:' + end : null,
      local: null,
      transparent: false,
    };
  }

  // Untimed bookings are still commitments. A stay spans its nights as an
  // all day event; any other untimed booking sits on its day. Untimed
  // anchors are not scheduled and export nothing.
  if (localStart === null) {
    if (item.kind !== 'booking' || !b) return null;
    if (b.checkInDate && b.checkOutDate) {
      const start = formatDateValue(b.checkInDate);
      const end = formatDateValue(b.checkOutDate);
      if (start === null || end === null) return null;
      return {
        startLine: 'DTSTART;VALUE=DATE:' + start,
        endLine: 'DTEND;VALUE=DATE:' + end,
        local: null,
        transparent: true,
      };
    }
    const start = formatDateValue(day.date);
    const end = formatDateValue(day.date, 1);
    if (start === null || end === null) return null;
    return {
      startLine: 'DTSTART;VALUE=DATE:' + start,
      endLine: 'DTEND;VALUE=DATE:' + end,
      local: null,
      transparent: true,
    };
  }
  const start = formatFloating(localStart);
  if (start === null) return null;
  let endMin: number | null = null;
  if (item.endMin !== null && item.endMin > localStart.min) endMin = item.endMin;
  else if (item.durationMin !== null && item.durationMin > 0) endMin = localStart.min + item.durationMin;
  const end = endMin !== null ? formatFloating({ date: day.date, min: endMin }) : null;
  return {
    startLine: localTimeLine('DTSTART', start, zone),
    endLine: end !== null ? localTimeLine('DTEND', end, zone) : null,
    local: localStart,
    transparent: false,
  };

  // Untimed bookings are still commitments. Stays span their nights, others
  // sit on their day. Untimed anchors are not scheduled and export nothing.
  // (This branch is reached for untimed bookings; timed items return above.)
}

// Summaries, locations, and descriptions.
function summaryFor(item: Item): string {
  if (item.title) return item.title;
  const b = item.booking;
  if (b?.subtype === 'flight') {
    const to = b.toCity || b.toCode || '';
    return to ? 'Flight to ' + to : 'Flight';
  }
  return 'Untitled';
}

function locationFor(item: Item): string {
  const b = item.booking;
  if (!b) return '';
  if (b.subtype === 'flight') {
    const place = [b.fromCity || '', b.fromCode ? '(' + b.fromCode + ')' : ''].join(' ').trim();
    const terminal = b.terminal ? 'Terminal ' + b.terminal : '';
    return [place, terminal].filter((s) => s !== '').join(', ');
  }
  return b.address;
}

function descriptionFor(item: Item, branchNote: string | null): string {
  const lines: string[] = [];
  if (branchNote) lines.push(branchNote);
  if (item.notes) lines.push(item.notes);
  const b = item.booking;
  if (b) {
    if (b.subtype === 'flight') {
      const flight = [b.carrierName || b.carrier || '', b.flightNumber || ''].join(' ').trim();
      if (flight) lines.push('Flight: ' + flight);
      const from = b.fromCode || b.fromCity || '';
      const to = b.toCode || b.toCity || '';
      if (from || to) lines.push('Route: ' + from + ' to ' + to);
    }
    if (b.provider) lines.push('Provider: ' + b.provider);
    if (b.reference) lines.push('Reference: ' + b.reference);
    if (b.address && b.subtype === 'flight') lines.push('Address: ' + b.address);
    if (b.checkInDate && b.checkOutDate) lines.push('Stay: ' + b.checkInDate + ' to ' + b.checkOutDate);
    if (b.roomType) lines.push('Room: ' + b.roomType);
    for (const c of b.cutoffs) lines.push(c.label + ': ' + c.atISO);
  }
  return lines.join('\n');
}

// One VALARM, triggered a signed number of minutes before the event.
function alarmLines(summary: string, trigger: string): string[] {
  return [
    'BEGIN:VALARM',
    'TRIGGER:' + trigger,
    'ACTION:DISPLAY',
    ...foldLine('DESCRIPTION:' + escapeText(summary)),
    'END:VALARM',
  ];
}

function uidFor(id: string): string {
  return `${id}@${UID_DOMAIN}`;
}

// The builder.
export function buildTripCalendar(input: CalendarInput, options: CalendarOptions = {}): string {
  const { trip, days, items, branches, checks } = input;
  const viewerId = options.viewerId ?? null;
  const stamp = formatUtc((options.now ?? new Date()).toISOString()) ?? '';
  const dayById = new Map(days.map((d) => [d.id, d]));
  const branchById = new Map(branches.map((b) => [b.id, b]));
  const openChecks = checks.filter((c) => checkIsOpen(c));
  const checksByItem = new Map<string, Check[]>();
  for (const check of openChecks) {
    if (!check.itemId) continue;
    const list = checksByItem.get(check.itemId);
    if (list) list.push(check);
    else checksByItem.set(check.itemId, [check]);
  }
  const attached = new Set<string>();

  const selections = new Map<string, string | null>(
    branches.map((b) => [b.id, b.selectedOptionId]),
  );
  const visibleIds = new Set(visibleUnderBranch(items, selections).map((i) => i.id));
  const candidates = items.filter((i) => {
    if (i.status === 'dropped') return false;
    if (i.kind === 'bench') return false;
    if (i.kind !== 'anchor' && i.kind !== 'booking') return false;
    if (!visibleIds.has(i.id)) return false;
    if (i.visibility === 'shared') return true;
    return viewerId !== null && i.createdBy === viewerId;
  });

  const sorted = candidates.sort((a, b) => {
    const dayA = a.dayId ? dayById.get(a.dayId) : undefined;
    const dayB = b.dayId ? dayById.get(b.dayId) : undefined;
    const dateCmp = (dayA?.date ?? '').localeCompare(dayB?.date ?? '');
    if (dateCmp !== 0) return dateCmp;
    const minCmp = (a.startMin ?? 0) - (b.startMin ?? 0);
    if (minCmp !== 0) return minCmp;
    return a.id.localeCompare(b.id);
  });

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:' + PRODID,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  if (trip.title) textProp(lines, 'X-WR-CALNAME', trip.title);

  for (const item of sorted) {
    const branch = item.branchId ? branchById.get(item.branchId) : undefined;
    const tentative = branch !== undefined && branch.selectedOptionId === null;
    let branchNote: string | null = null;
    if (branch && branch.selectedOptionId === null) {
      const opt = item.branchOptionId ? branch.options.find((o) => o.id === item.branchOptionId) : undefined;
      branchNote = 'Undecided: ' + branch.label + (opt ? ', option ' + opt.label : '');
    }
    const day = item.dayId ? dayById.get(item.dayId) : undefined;
    if (day === undefined) continue;
    const timing = timingFor(item, day, zoneForDay(day, items));
    if (!timing) continue;

    lines.push('BEGIN:VEVENT');
    textProp(lines, 'UID', uidFor(item.id));
    lines.push('DTSTAMP:' + stamp);
    lines.push(timing.startLine);
    if (timing.endLine !== null) lines.push(timing.endLine);
    textProp(lines, 'SUMMARY', summaryFor(item));
    const location = locationFor(item);
    if (location) textProp(lines, 'LOCATION', location);
    const description = descriptionFor(item, branchNote);
    if (description) textProp(lines, 'DESCRIPTION', description);
    lines.push('STATUS:' + (tentative ? 'TENTATIVE' : 'CONFIRMED'));
    if (timing.transparent) lines.push('TRANSP:TRANSPARENT');
    // The leave-by alarm: it rings on the phone's own calendar even when this app is closed.
    if (item.startMin != null && !timing.transparent) {
      const lb = leaveByMin(item, 30);
      if (lb !== null && lb < item.startMin) lines.push(...alarmLines('Time to leave for ' + summaryFor(item), formatDuration(-(item.startMin - lb))));
    }
    if (timing.local !== null) {
      for (const check of checksByItem.get(item.id) ?? []) {
        const offset = minutesBetween(timing.local, { date: check.deadline, min: CHECK_ALARM_LOCAL_MIN });
        if (offset === null) continue;
        lines.push(...alarmLines('Check due: ' + check.title, formatDuration(offset)));
        attached.add(check.id);
      }
    }
    lines.push('END:VEVENT');
  }

  // Checks with no exported item to ride on become their own all day events.
  const exportedIds = new Set(candidates.map((i) => i.id));
  const itemById = new Map(items.map((i) => [i.id, i]));
  for (const check of openChecks) {
    if (attached.has(check.id)) continue;
    // A check on an item the export left out (private to someone else,
    // dropped, benched, or branch hidden) must not leak its title as a
    // standalone event. Only trip level checks (no item) and checks on
    // exported items reach this loop's events.
    if (check.itemId && itemById.has(check.itemId) && !exportedIds.has(check.itemId)) continue;
    const start = formatDateValue(check.deadline);
    const end = formatDateValue(check.deadline, 1);
    if (start === null || end === null) continue;
    lines.push('BEGIN:VEVENT');
    textProp(lines, 'UID', uidFor(check.id));
    lines.push('DTSTAMP:' + stamp);
    lines.push('DTSTART;VALUE=DATE:' + start);
    lines.push('DTEND;VALUE=DATE:' + end);
    textProp(lines, 'SUMMARY', 'Check: ' + check.title);
    lines.push('TRANSP:TRANSPARENT');
    lines.push(...alarmLines('Check due: ' + check.title, formatDuration(CHECK_ALARM_LOCAL_MIN)));
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

// Load a whole trip through the repository-shaped source and build its calendar.
export async function exportTripCalendar(
  source: CalendarSource,
  tripId: string,
  options: CalendarOptions = {},
): Promise<string | null> {
  const trip = await source.getTrip(tripId);
  if (!trip) return null;
  const days = await source.listDays(tripId);
  const items = await source.listTripItems(tripId);
  const branchLists = await Promise.all(days.map((d) => source.listBranches(d.id)));
  const checks = await source.listChecks(tripId);
  return buildTripCalendar(
    { trip, days, items, branches: branchLists.flat(), checks },
    options,
  );
}

export function calendarFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (slug || 'trip') + '.ics';
}

export function downloadCalendar(ics: string, title: string): void {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = calendarFileName(title);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
