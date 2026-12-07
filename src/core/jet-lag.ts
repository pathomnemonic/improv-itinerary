// Jet lag aware first days. Pure. A flight that crosses three or more time zones leaves the body
// clock behind for a few days, and going east is harder than going west. This does not change the
// plan; it says so plainly on the days it matters and suggests an easier start. Skipped flights
// (no zone known for an airport) say nothing, never a guess.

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

/** How many days after landing the note shows. */
const SHOWN_DAYS = 3;
const MIN_HOURS = 3;

function dayDiff(a: string, b: string): number {
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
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
