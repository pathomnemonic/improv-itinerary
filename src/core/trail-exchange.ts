// Ghost Trails exchange: a route is published as a small text payload and a friend loads it as a
// ghost path over their own trip. There is no server in the loop: the text travels in a message,
// a file, or a paste. Two rules shape everything here.
//
//   * Publishing follows core/trails.ts: city level stops, relative day numbers, never a live
//     position. The one addition is a short note per stop, in the sharer's own words ("eat at the
//     night market"). Every note is cleaned, capped, and scanned with the share scanner, and any
//     finding blocks the whole payload (fail closed, like the sanitizer).
//   * Receiving is strict and untrusted. The text is parsed field by field into a fresh object;
//     unknown keys are dropped, numbers are range checked, strings are cleaned and scanned, and a
//     payload that claims to be live, or fails any check, is refused with a plain reason. A
//     received trail is only ever displayed. It never writes into the traveler's own trip.

import { ShareSafetyError, shareTextFindings } from './share';
import { cityKey, type GhostTrail } from './trails';

export const TRAIL_FORMAT = 'improv-itinerary-trail';
export const TRAIL_VERSION = 1;
export const MAX_NOTE = 140;
export const MAX_STOPS = 60;
export const MAX_DAYS = 366;
const MAX_CITY = 80;
const MAX_NAME = 60;
const MAX_PAYLOAD_CHARS = 40_000;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;
// eslint-disable-next-line no-control-regex
const INVISIBLE_CHARS = /[­͏᠎​-‍⁠-⁤﻿\u{E0000}-\u{E007F}]/gu;

export function cleanLine(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(INVISIBLE_CHARS, '').replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  return t.length > 0 ? t.slice(0, max) : null;
}

export interface ReceivedTrailStop {
  readonly city: string;
  readonly firstDay: number;
  readonly lastDay: number;
  readonly note: string | null;
}

export interface ReceivedTrail {
  /** The sharer's own label for the route, or null. Never a traveler name by design: scanned like every field. */
  readonly name: string | null;
  readonly dayCount: number;
  readonly stops: readonly ReceivedTrailStop[];
  readonly live: false;
}

/** Notes keyed by cityKey(city). */
export type TrailNotes = Readonly<Record<string, string>>;

export function serializeTrail(trail: GhostTrail, notes: TrailNotes = {}, name: string | null = null): string {
  const findings: string[] = [];
  const label = name === null ? null : cleanLine(name, MAX_NAME);
  if (label) findings.push(...shareTextFindings(label));
  const stops = trail.stops.map((s) => {
    const note = cleanLine(notes[cityKey(s.city)], MAX_NOTE);
    if (note) findings.push(...shareTextFindings(note));
    return { city: s.city, firstDay: s.firstDay, lastDay: s.lastDay, ...(note ? { note } : {}) };
  });
  if (findings.length > 0) {
    throw new ShareSafetyError(findings.map((f) => ({ category: 'phone' as never, match: f })));
  }
  return JSON.stringify({
    format: TRAIL_FORMAT,
    version: TRAIL_VERSION,
    ...(label ? { name: label } : {}),
    dayCount: trail.dayCount,
    stops,
    live: false,
  });
}

export type ParseTrailResult = { ok: true; trail: ReceivedTrail } | { ok: false; reason: string };

const fail = (reason: string): ParseTrailResult => ({ ok: false, reason });

function dayNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_DAYS ? v : null;
}

export function parseTrail(text: string): ParseTrailResult {
  const raw = text.trim();
  if (raw === '') return fail('Paste a route first.');
  if (raw.length > MAX_PAYLOAD_CHARS) return fail('That is too large to be a route.');
  // A route often arrives inside a message; read from the first brace to the last.
  const open = raw.indexOf('{');
  const close = raw.lastIndexOf('}');
  if (open < 0 || close <= open) return fail('That does not look like a shared route.');
  let data: unknown;
  try {
    data = JSON.parse(raw.slice(open, close + 1));
  } catch {
    return fail('That does not look like a shared route.');
  }
  if (typeof data !== 'object' || data === null) return fail('That does not look like a shared route.');
  const d = data as Record<string, unknown>;
  if (d.format !== TRAIL_FORMAT) return fail('That is not a route from this app.');
  if (d.version !== TRAIL_VERSION) return fail('That route was made by a newer version of the app.');
  if (d.live !== false) return fail('Routes are never live. This one claims to be, so it was refused.');
  const dayCount = dayNumber(d.dayCount);
  if (dayCount === null) return fail('The route has no valid length.');
  if (!Array.isArray(d.stops) || d.stops.length === 0) return fail('The route has no places.');
  if (d.stops.length > MAX_STOPS) return fail('The route has too many places.');
  const findings: string[] = [];
  let name: string | null = null;
  if (d.name !== undefined) {
    name = cleanLine(d.name, MAX_NAME);
    if (name) findings.push(...shareTextFindings(name));
  }
  const stops: ReceivedTrailStop[] = [];
  for (const entry of d.stops) {
    if (typeof entry !== 'object' || entry === null) return fail('A place in the route is not readable.');
    const e = entry as Record<string, unknown>;
    const city = cleanLine(e.city, MAX_CITY);
    const firstDay = dayNumber(e.firstDay);
    const lastDay = dayNumber(e.lastDay);
    if (city === null || firstDay === null || lastDay === null || lastDay < firstDay || lastDay > dayCount) {
      return fail('A place in the route is not readable.');
    }
    const note = e.note === undefined ? null : cleanLine(e.note, MAX_NOTE);
    findings.push(...shareTextFindings(city));
    if (note) findings.push(...shareTextFindings(note));
    stops.push({ city, firstDay, lastDay, note });
  }
  if (findings.length > 0) {
    return fail('The route carries something that looks like personal details, so it was not loaded.');
  }
  return { ok: true, trail: Object.freeze({ name, dayCount, stops: Object.freeze(stops), live: false as const }) };
}

export interface OverlayRow {
  stop: ReceivedTrailStop;
  /** The traveler's own stop in the same city, or null. */
  mine: { firstDay: number; lastDay: number } | null;
}

/** Lay a friend's route over the traveler's own: which of their places the traveler also visits. */
export function ghostOverlay(mine: GhostTrail, ghost: ReceivedTrail): OverlayRow[] {
  const byCity = new Map(mine.stops.map((s) => [cityKey(s.city), s]));
  return ghost.stops.map((stop) => {
    const own = byCity.get(cityKey(stop.city));
    return { stop, mine: own ? { firstDay: own.firstDay, lastDay: own.lastDay } : null };
  });
}

export function overlapSummary(rows: readonly OverlayRow[]): string {
  const shared = rows.filter((r) => r.mine !== null).length;
  if (rows.length === 0) return '';
  if (shared === 0) return 'None of these places are on your route yet.';
  return shared === 1 ? '1 of these places is on your route.' : shared + ' of these places are on your route.';
}
