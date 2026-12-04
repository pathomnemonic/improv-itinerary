// Arrival day statedness, shared by the two derivations that must
// never disagree about whether a text states an arrival day:
// core/needs-check.ts (over a booking's source text chunk at parse
// time) and core/now-mode.ts (over a stored item's notes). The rule
// mirrors the one src/parse/review-flags.ts applies for its arrival
// day flag: the arrival date printed in an ordinary format, a +1 or
// +2 marker, or the words "next day" / "following day". Only the
// text scanned differs between callers, so the scan and the
// predicate live here once, parameterized by that text (code pass
// 3, slice 4, finding 6: the two copies this replaces carried
// identical patterns and could drift apart).

import { parseDateText } from './time';

// Dates stated in free text, in the ordinary formats confirmations
// use: ISO dates, "April 11, 2027" and "11 April 2027" shapes,
// each read through parseDateText.
export const STATED_DATE_SCAN_RE =
  /(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}/gi;

/** The ISO dates a text states, in the order it states them. */
export function datesStatedIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(STATED_DATE_SCAN_RE)) {
    const iso = parseDateText(m[0]);
    if (iso) out.push(iso);
  }
  return out;
}

/**
 * Whether the text states the arrival day: the arrival date itself
 * printed in any ordinary format, a +1 or +2 marker, or the words
 * next day or following day.
 */
export function arrivalDayStatedIn(text: string, arriveDateIso: string): boolean {
  if (datesStatedIn(text).includes(arriveDateIso)) return true;
  if (/\+\s*[12]\b/.test(text)) return true;
  if (/\bnext day\b/i.test(text)) return true;
  if (/\bfollowing day\b/i.test(text)) return true;
  return false;
}
