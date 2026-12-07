// One reader for booking cutoff strings. alerts, jit and
// behind-schedule each used to carry their own copy of these
// patterns and the copies drifted; they all read through here now.
//
// Three forms, each matched whole (nothing may trail a complete form):
//   date only      2027-03-21                  the end of that day
//   local datetime 2027-03-21T07:40[:00[.000]] wall time on its printed date
//   instant        2027-03-21T07:40:00Z, +05:30, +0530, +05
//                  a moment, converted into the reading frame (the
//                  place zone when given, the device otherwise)
// Fractional seconds are accepted. A bare two digit offset (+05) is
// normalised to +05:00 because Date cannot parse it on its own.
// Calendar dates are checked against the real month length and clock
// parts against their ranges, so Feb 31 and 25:99 read as nothing.

import { utcToLocalInZone } from './tz';

/** A date only cutoff means the end of its day: minute 1440. */
export const DATE_ONLY_CUTOFF_MINUTE = 1440;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?$/;
const INSTANT_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}(?::?\d{2})?)$/;

export function isRealDate(year: number, month: number, day: number): boolean {
  if (!(year >= 1) || month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= lengths[month - 1];
}

function validClock(hour: number, minute: number, second: number): boolean {
  return hour <= 23 && minute <= 59 && second <= 59;
}

function deviceDateKey(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + mm + '-' + dd;
}

export interface ResolvedCutoff {
  /** The calendar date the cutoff falls on, YYYY-MM-DD, in the reading frame. */
  dateKey: string;
  /** Seconds after midnight; a date only cutoff is the end of its day. */
  secondOfDay: number;
  /** Whole minutes after midnight (the display value). */
  minuteOfDay: number;
  /** False for a date only cutoff, which names no clock time. */
  hasTime: boolean;
}

function make(dateKey: string, secondOfDay: number, hasTime: boolean): ResolvedCutoff {
  return { dateKey, secondOfDay, minuteOfDay: Math.floor(secondOfDay / 60), hasTime };
}

/** Read a cutoff string into a date and a second of that day, in the
 *  frame of `zone` (the device frame when null or unresolvable). */
export function resolveCutoff(raw: string, zone?: string | null): ResolvedCutoff | null {
  const text = (raw ?? '').trim();
  const dateOnly = DATE_RE.exec(text);
  if (dateOnly) {
    if (!isRealDate(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]))) return null;
    return make(text, DATE_ONLY_CUTOFF_MINUTE * 60, false);
  }
  const instant = INSTANT_RE.exec(text);
  if (instant) {
    if (
      !isRealDate(Number(instant[1]), Number(instant[2]), Number(instant[3])) ||
      !validClock(Number(instant[4]), Number(instant[5]), Number(instant[6] ?? 0))
    ) {
      return null;
    }
    let iso = text.replace(/ /g, 'T');
    // Date cannot parse a bare two digit offset.
    iso = iso.replace(/([+-]\d{2})$/, '$1:00');
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return null;
    if (zone) {
      const local = utcToLocalInZone(zone, d);
      if (local) {
        return make(local.dateIso, local.minutes * 60 + d.getUTCSeconds(), true);
      }
    }
    return make(deviceDateKey(d), (d.getHours() * 60 + d.getMinutes()) * 60 + d.getSeconds(), true);
  }
  const local = LOCAL_RE.exec(text);
  if (local) {
    if (
      !isRealDate(Number(local[1]), Number(local[2]), Number(local[3])) ||
      !validClock(Number(local[4]), Number(local[5]), Number(local[6] ?? 0))
    ) {
      return null;
    }
    return make(
      local[1] + '-' + local[2] + '-' + local[3],
      (Number(local[4]) * 60 + Number(local[5])) * 60 + Number(local[6] ?? 0),
      true,
    );
  }
  return null;
}

/** The cutoff as a time on one specific day, or null when it is
 *  unreadable or falls on another date in the reading frame. */
export function cutoffOnDay(raw: string, dayDate: string, zone?: string | null): ResolvedCutoff | null {
  const r = resolveCutoff(raw, zone);
  return r && r.dateKey === dayDate ? r : null;
}
