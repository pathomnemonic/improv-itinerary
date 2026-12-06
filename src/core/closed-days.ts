// Closed days: reads the traveler's own wording about when a place is shut
// ("Tue to Sun, closed Mondays", "Closed on Mon and Tue") and says whether a
// given date falls on a closed day. It only ever answers true when the text
// states a closure outright; anything vaguer is null, never a guess. Times of
// day are out of scope here (the catalog's real hours cover those, see
// place-hours.ts); this is the weekday check for imported ideas and notes.

import type { Item } from './types';

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const DAY_NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const DAY_RE = /\b(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\b/g;

function dayIndex(token: string): number {
  const t = token.slice(0, 3);
  return DAYS.indexOf(t as (typeof DAYS)[number]);
}

/** Weekday (0 is Sunday) of a YYYY-MM-DD date, with no time zone involved. */
export function weekdayOf(dateISO: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
}

/** The weekdays a piece of text says a place is closed, or null if none. */
export function closedWeekdays(text: string): Set<number> | null {
  const t = text.toLowerCase().replace(/[–—]/g, '-');
  const out = new Set<number>();
  // "closed Mondays", "closed on Mon and Tue", "closed Mon, Tue", "closed Mon-Tue".
  for (const m of t.matchAll(/\bclosed\b(?:\s+(?:on|every))?\s+([^.;\n]{0,60})/g)) {
    const seg = m[1];
    // Stop at the first word that is not part of a list of days.
    const list = /^((?:(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?(?:\s*(?:-|to|through)\s*(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?)?(?:\s*(?:,|and|&|\/)\s*)?\s*)+)/.exec(seg);
    if (!list) continue;
    const body = list[1];
    const range = /(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?\s*(?:-|to|through)\s*(sun|mon|tue|wed|thu|fri|sat)[a-z]*/.exec(body);
    if (range) {
      let a = dayIndex(range[1]);
      const b = dayIndex(range[2]);
      for (let n = 0; n < 7; n++) {
        out.add(a);
        if (a === b) break;
        a = (a + 1) % 7;
      }
    }
    for (const d of body.matchAll(DAY_RE)) out.add(dayIndex(d[1]));
  }
  return out.size > 0 ? out : null;
}

export interface ClosedVerdict {
  closed: boolean;
  /** "Mondays" style label for the date's weekday, when closed. */
  label: string;
}

/** Whether the item's own wording says it is shut on this date. Reads the
 *  structured note first, then the free text; null when it never says. */
export function closedOnDate(item: Pick<Item, 'conditions' | 'notes' | 'title'>, dateISO: string): ClosedVerdict | null {
  const wd = weekdayOf(dateISO);
  if (wd === null) return null;
  const sources = [item.conditions?.dayOfWeek ?? '', item.notes ?? ''];
  for (const s of sources) {
    if (!s) continue;
    const set = closedWeekdays(s);
    if (set) return set.has(wd) ? { closed: true, label: DAY_NAMES[wd] } : { closed: false, label: DAY_NAMES[wd] };
  }
  return null;
}
