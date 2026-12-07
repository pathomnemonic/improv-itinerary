// Plan linter: the problems a day can have that the traveler would rather hear
// about now than at the door. Pure: items in, plain-word findings out. It
// never moves anything (bookings are only ever flagged) and it only claims what
// the plan itself says: times, positions, the item's own wording about closed
// days, and a cancellation deadline a confirmation stated.
//
// What it does not do: guess opening hours it was never given, or decide a
// transfer is missing from a title. A day with nothing to flag returns [].

import { haversineM } from './day-map';
import { closedOnDate } from './closed-days';
import { walkMinutes } from './navigation';
import { minutesToLabel } from './time';
import type { Day, Item } from './types';

export type FindingKind = 'overlap' | 'tight-transfer' | 'closed' | 'late-start' | 'cancel-soon';

export interface PlanFinding {
  kind: FindingKind;
  /** warn: likely a real problem. note: worth a look. */
  severity: 'warn' | 'note';
  itemIds: string[];
  text: string;
}

export interface LintOptions {
  /** Today's date as YYYY-MM-DD, for deadlines. Omit to skip date relative checks. */
  todayISO?: string;
  /** The day before's items, for a late night followed by an early start. */
  previousDayItems?: readonly Item[];
}

const DETOUR = 1.3;
/** Walking at the default pace is the most a hop can reasonably ask. Over this, people take transit. */
const WALKABLE_MAX_MIN = 45;

function placed(i: Item): boolean {
  return i.status === 'planned' && i.startMin !== null && (i.kind !== 'bench' || i.startMin !== null);
}

function endOf(i: Item): number {
  return i.endMin ?? (i.startMin as number) + (i.durationMin ?? 60);
}

function isFlight(i: Item): boolean {
  return i.kind === 'booking' && i.booking?.subtype === 'flight';
}

function label(i: Item): string {
  return i.title.trim() || 'A stop';
}

function daysBetween(a: string, b: string): number | null {
  const pa = /^(\d{4})-(\d{2})-(\d{2})/.exec(a);
  const pb = /^(\d{4})-(\d{2})-(\d{2})/.exec(b);
  if (!pa || !pb) return null;
  const ta = Date.UTC(+pa[1], +pa[2] - 1, +pa[3]);
  const tb = Date.UTC(+pb[1], +pb[2] - 1, +pb[3]);
  return Math.round((tb - ta) / 86400000);
}

export function lintDay(day: Pick<Day, 'date'>, items: readonly Item[], opts: LintOptions = {}): PlanFinding[] {
  const out: PlanFinding[] = [];
  const timed = items.filter(placed).sort((a, b) => (a.startMin as number) - (b.startMin as number));

  // Overlaps, and transfers too tight to make.
  for (let k = 1; k < timed.length; k++) {
    const a = timed[k - 1];
    const b = timed[k];
    const gap = (b.startMin as number) - endOf(a);
    if (gap < 0) {
      // A hotel stay legitimately spans the day; only flag when both are real events.
      const stay = (x: Item): boolean => x.kind === 'booking' && x.booking?.subtype === 'hotel';
      if (stay(a) || stay(b)) continue;
      const bookingInvolved = a.kind === 'booking' || b.kind === 'booking';
      out.push({
        kind: 'overlap',
        severity: bookingInvolved ? 'warn' : 'note',
        itemIds: [a.id, b.id],
        text: label(a) + ' and ' + label(b) + ' overlap by ' + -gap + ' min.',
      });
      continue;
    }
    if (a.coords && b.coords && !isFlight(a) && !isFlight(b)) {
      const need = walkMinutes(haversineM(a.coords, b.coords) * DETOUR);
      if (need > gap && need <= WALKABLE_MAX_MIN) {
        out.push({
          kind: 'tight-transfer',
          severity: a.kind === 'booking' || b.kind === 'booking' ? 'warn' : 'note',
          itemIds: [a.id, b.id],
          text: 'Getting from ' + label(a) + ' to ' + label(b) + ' is about ' + need + ' min on foot and you have ' + gap + '.',
        });
      }
    }
  }

  // Shut that day, by the item's own words.
  for (const i of items) {
    if (i.status !== 'planned') continue;
    const v = closedOnDate(i, day.date);
    if (v?.closed) {
      out.push({ kind: 'closed', severity: 'warn', itemIds: [i.id], text: label(i) + ' says it is closed on ' + v.label + '.' });
    }
  }

  // A late night, then an early start.
  const prev = (opts.previousDayItems ?? []).filter(placed);
  if (prev.length && timed.length) {
    const prevEnd = Math.max(...prev.map(endOf));
    const first = timed.find((i) => !(i.kind === 'booking' && i.booking?.subtype === 'hotel'));
    if (first && prevEnd >= 1320) {
      const rest = Math.max(0, 1440 - prevEnd) + (first.startMin as number);
      if (rest < 480) {
        const hours = Math.round((rest / 60) * 10) / 10;
        out.push({
          kind: 'late-start',
          severity: 'note',
          itemIds: [first.id],
          text: 'The night before ends at ' + minutesToLabel(prevEnd % 1440) + ' and ' + label(first) + ' starts at ' + minutesToLabel(first.startMin as number) + ', about ' + hours + ' hours between.',
        });
      }
    }
  }

  // A cancellation deadline close by.
  if (opts.todayISO) {
    for (const i of items) {
      const d = i.booking?.cancellationDeadlineISO;
      if (i.status !== 'planned' || !d) continue;
      const left = daysBetween(opts.todayISO, d);
      if (left !== null && left >= 0 && left <= 3) {
        out.push({
          kind: 'cancel-soon',
          severity: 'warn',
          itemIds: [i.id],
          text: label(i) + ' can be cancelled for free ' + (left === 0 ? 'only until today' : 'for ' + left + (left === 1 ? ' more day' : ' more days')) + '.',
        });
      }
    }
  }

  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'warn' ? -1 : 1));
}
