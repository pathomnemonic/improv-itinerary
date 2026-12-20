// Day context: what a day carries that is not a timed stop.
//
// A day's timeline is things that happen at a time. Some of what
// matters on a day is not that: where the traveler sleeps (core/
// stay-days), and the to-dos and deadlines that fall due on it (a
// cancellation cutoff, a document to print, a form to file). Those
// ride beside the timeline as quiet context, not as rows that look
// like stops. This module owns the second kind: open checks whose
// deadline is the day's date.

import { checkIsOpen } from './checks';
import type { Check, Day } from './types';

export interface DueToday {
  check: Check;
  /** Minutes after midnight when the deadline names a time, else null. */
  timeMin: number | null;
}

/** Open checks that fall due on this day, timed ones first in clock order. */
export function checksDueOn(day: Day, checks: readonly Check[]): DueToday[] {
  return checks
    .filter((c) => c.deadline === day.date && checkIsOpen(c))
    .map((check) => ({ check, timeMin: check.deadlineTimeMin ?? null }))
    .sort((a, b) => {
      if (a.timeMin === null && b.timeMin === null) return a.check.title.localeCompare(b.check.title);
      if (a.timeMin === null) return 1;
      if (b.timeMin === null) return -1;
      return a.timeMin - b.timeMin;
    });
}

/** The band's one line: "Due today: Print visa letter, Cancel hotel by 6:00 pm". */
export function dueTodayLabel(due: readonly DueToday[]): string {
  return due.length === 1 ? '1 thing due' : due.length + ' things due';
}
