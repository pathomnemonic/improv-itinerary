// Jet lag aware first days. Pure. A flight that crosses three or more time zones leaves the body
// clock behind for a few days, and going east is harder than going west. This does not change the
// plan; it says so plainly on the days it matters and suggests an easier start. Skipped flights
// (no zone known for an airport) say nothing, never a guess.
//
// The shift plan (jetLagPlanFor) adds timed suggestions for days 1 and 2:
// when to seek daylight and when to avoid it, when to aim to sleep, and
// a pacing line. East and west plans differ in the light advice per
// published guidance: east, morning light after arrival helps move the
// clock forward; west, evening light helps move it back.
// Source: Eastman CI, Burgess HJ. How To Travel the World Without Jet
// Lag. Sleep Med Clin. 2009;4(2):241-255. The light timing direction
// (morning light for eastward, evening light for westward) is the
// consensus advice from that review and from the American Academy of
// Sleep Medicine practice parameters.

import { offsetMinutesAt, utcToLocal } from './tz';
import type { Item } from './types';

export interface JetLagFinding {
  kind: 'jet-lag';
  severity: 'note';
  itemIds: string[];
  text: string;
  /** Hours the clock moved, positive is east. */
  hours: number;
  /** 1 on the landing day. */
  dayNumber: number;
}

export interface JetLagPlanEntry {
  /** A plain sentence with a time of day or clock time in the arrival zone. */
  suggestion: string;
}

export interface JetLagPlan {
  entries: JetLagPlanEntry[];
  /** The same hours and dayNumber the note carries. */
  hours: number;
  dayNumber: number;
}

/** How many days after landing the note shows. */
const SHOWN_DAYS = 3;
const MIN_HOURS = 3;

function dayDiff(a: string, b: string): number {
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

function clockLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h < 12 ? 'AM' : 'PM';
  const display = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return display + ':00 ' + suffix;
}

function arrivalHour(item: Item): number | null {
  const bk = item.booking;
  if (!bk || !bk.toCode || !bk.arrivalUtc) return null;
  const local = utcToLocal(bk.toCode, bk.arrivalUtc);
  if (!local) return null;
  return Math.floor(local.minutes / 60);
}

function buildPlanEntries(hours: number, dayNumber: number, arrHour: number): JetLagPlanEntry[] {
  const east = hours > 0;
  const abs = Math.abs(hours);
  const entries: JetLagPlanEntry[] = [];

  if (dayNumber === 1) {
    if (east) {
      // East: morning light helps move the clock forward
      const lightStart = Math.max(7, arrHour);
      const lightEnd = lightStart + 2;
      entries.push({
        suggestion: 'Get bright light in the morning, around ' + clockLabel(lightStart) + ' to ' + clockLabel(lightEnd) + ' local time. This helps your body clock move forward.',
      });
      entries.push({
        suggestion: 'Avoid bright light in the late evening. Wear sunglasses if you are outside after ' + clockLabel(20) + '.',
      });
      // Sleep aim: try to sleep at a reasonable local time
      const sleepHour = abs >= 6 ? 22 : 23;
      entries.push({
        suggestion: 'Aim to sleep by about ' + clockLabel(sleepHour) + ' local time, even if you do not feel tired yet.',
      });
    } else {
      // West: evening light helps move the clock back
      entries.push({
        suggestion: 'Get bright light in the late afternoon and evening, around ' + clockLabel(16) + ' to ' + clockLabel(18) + ' local time. This helps your body clock move back.',
      });
      entries.push({
        suggestion: 'Avoid bright morning light before ' + clockLabel(9) + ' if you can. It would push your clock the wrong way.',
      });
      // Westbound: stay up to a normal local bedtime, 23:00, for every size of
      // shift. The cited review gives light timing, not a clock hour, and
      // nothing in it supports a later stay-awake target for big westward
      // shifts; staying up past 23:00 after a long trip is not advised here.
      // (Eastbound differs on purpose: an earlier aim helps the clock advance.)
      const sleepHour = 23;
      entries.push({
        suggestion: 'Try to stay awake until at least ' + clockLabel(sleepHour) + ' local time, even if you feel tired early.',
      });
    }
    entries.push({
      suggestion: 'Go easy on the first day. No early start and no late heavy night. Keep things light.',
    });
  } else if (dayNumber === 2) {
    if (east) {
      entries.push({
        suggestion: 'Morning light again today, around ' + clockLabel(8) + ' to ' + clockLabel(10) + '. Your clock is shifting.',
      });
      entries.push({
        suggestion: 'An earlier night is fine if you feel tired. Your body is still catching up.',
      });
    } else {
      entries.push({
        suggestion: 'Evening light again today, around ' + clockLabel(16) + ' to ' + clockLabel(18) + '. Your clock is shifting.',
      });
      entries.push({
        suggestion: 'A later start is fine if you slept late. Your body is still catching up.',
      });
    }
  }

  return entries;
}

export function jetLagFor(items: readonly Item[], dateISO: string): JetLagFinding | null {
  let best: JetLagFinding | null = null;
  for (const i of items) {
    const b = i.booking;
    if (i.kind !== 'booking' || b?.subtype !== 'flight' || i.status !== 'planned') continue;
    if (!b.fromCode || !b.toCode || !b.departureUtc || !b.arrivalUtc) continue;
    const o1 = offsetMinutesAt(b.fromCode, b.departureUtc);
    const o2 = offsetMinutesAt(b.toCode, b.arrivalUtc);
    const arr = utcToLocal(b.toCode, b.arrivalUtc);
    if (o1 === null || o2 === null || !arr) continue;
    const hours = Math.round(((o2 - o1) / 60) * 2) / 2;
    if (Math.abs(hours) < MIN_HOURS) continue;
    const n = dayDiff(arr.dateIso, dateISO) + 1;
    if (n < 1 || n > SHOWN_DAYS) continue;
    const east = hours > 0;
    const abs = Math.abs(hours);
    const where = b.toCity || b.toCode;
    const text =
      'You flew ' + abs + ' hours ' + (east ? 'east' : 'west') + ' to ' + where + '. Day ' + n + ' of getting used to it' +
      (east ? ' (going east is the harder way)' : '') + '. ' +
      (n === 1 ? 'Go easy on the first day and get daylight if you can.' : 'A later start or an earlier night is fine.');
    // Several flights in a row: the biggest shift is the one the body is working through.
    if (!best || abs > Math.abs(best.hours)) best = { kind: 'jet-lag', severity: 'note', itemIds: [i.id], text, hours, dayNumber: n };
  }
  return best;
}

/**
 * A timed shift plan for the qualifying flight, on days 1 and 2 only.
 * Returns null for the same cases jetLagFor returns null, and also for
 * day 3 (the note shows on day 3 but the plan does not) and shifts
 * under 3 hours.
 */
export function jetLagPlanFor(items: readonly Item[], dateISO: string): JetLagPlan | null {
  let bestItem: Item | null = null;
  let bestHours = 0;
  let bestN = 0;

  for (const i of items) {
    const b = i.booking;
    if (i.kind !== 'booking' || b?.subtype !== 'flight' || i.status !== 'planned') continue;
    if (!b.fromCode || !b.toCode || !b.departureUtc || !b.arrivalUtc) continue;
    const o1 = offsetMinutesAt(b.fromCode, b.departureUtc);
    const o2 = offsetMinutesAt(b.toCode, b.arrivalUtc);
    const arr = utcToLocal(b.toCode, b.arrivalUtc);
    if (o1 === null || o2 === null || !arr) continue;
    const hours = Math.round(((o2 - o1) / 60) * 2) / 2;
    if (Math.abs(hours) < MIN_HOURS) continue;
    const n = dayDiff(arr.dateIso, dateISO) + 1;
    if (n < 1 || n > 2) continue; // Plan only on days 1 and 2
    const abs = Math.abs(hours);
    if (!bestItem || abs > Math.abs(bestHours)) {
      bestItem = i;
      bestHours = hours;
      bestN = n;
    }
  }

  if (!bestItem) return null;

  const arrH = arrivalHour(bestItem);
  if (arrH === null) return null;

  const entries = buildPlanEntries(bestHours, bestN, arrH);
  if (entries.length === 0) return null;

  return { entries, hours: bestHours, dayNumber: bestN };
}
