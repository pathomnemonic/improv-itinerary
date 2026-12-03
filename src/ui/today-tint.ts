// Time of day tint for the Today shell (UI phase 3, pass 2).
//
// The panel's shared direction: the day reads as a story, and the
// light changes with the hour. The Today shell takes a data-tod
// band from the traveler's current minute, and the stylesheet lays
// a subtle atmospheric wash over the shell for that band: morning
// cool and fresh, afternoon clear, evening warm, night deep. The
// band is a pure function of minutes after local midnight, so it is
// unit tested and never surprises.
//
// The bands are clock atmosphere only: fixed boundaries on the
// clock, not local daylight. A 21:00 night wash can fall in full
// summer daylight and a 07:00 morning wash in winter dark. Never
// reuse a band as daylight information: not for visibility, not
// for opening hours, not for safety.

export type TimeOfDayBand = 'morning' | 'afternoon' | 'evening' | 'night';

/** Minutes after local midnight at which each band starts. */
export const MORNING_START_MIN = 300; // 05:00
export const AFTERNOON_START_MIN = 720; // 12:00
export const EVENING_START_MIN = 1020; // 17:00
export const NIGHT_START_MIN = 1260; // 21:00

/**
 * The band for a minute after local midnight.
 *
 * Finite minutes outside 0 to 1439 wrap into the day (1440 is
 * midnight again, -60 is 23:00); that wrapping is deliberate and
 * pinned by tests. Non finite input (NaN, Infinity, -Infinity)
 * is rejected with null: a broken clock is not night, and the
 * caller falls back to no data-tod attribute rather than dressing
 * an unknown time in a legitimate band.
 */
export function timeOfDayBand(nowMin: number): TimeOfDayBand | null {
  if (!Number.isFinite(nowMin)) return null;
  const m = ((Math.floor(nowMin) % 1440) + 1440) % 1440;
  if (m >= MORNING_START_MIN && m < AFTERNOON_START_MIN) return 'morning';
  if (m >= AFTERNOON_START_MIN && m < EVENING_START_MIN) return 'afternoon';
  if (m >= EVENING_START_MIN && m < NIGHT_START_MIN) return 'evening';
  return 'night';
}
