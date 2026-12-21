// The journey path as a living thing (launch list B4). Pure rules for
// two motions on the day's rail: it draws itself the first time a day
// is shown, and when a stop overruns its planned end the stretch after
// it visibly lengthens. Both are decoration over words: the overrun is
// also stated as plain text, and nothing here stores anything.

export interface OverrunInput {
  nowMin: number;
  /** The stop the plan says is under way, if any. */
  stop: { startMin: number | null; durationMin: number | null } | null;
}

/** Minutes the current stop has run past its planned end; 0 when it has not. */
export function overrunMinutes(input: OverrunInput): number {
  const s = input.stop;
  if (!s || s.startMin === null || s.durationMin === null || s.durationMin <= 0) return 0;
  const over = input.nowMin - (s.startMin + s.durationMin);
  return over > 0 ? Math.round(over) : 0;
}

/** Overruns under five minutes are noise, not a delay. */
export const STRETCH_MIN_OVERRUN = 5;

/** Which stretch level the rail shows: none, or 1 to 3 by how far the stop ran over. */
export function stretchLevel(overrunMin: number): 0 | 1 | 2 | 3 {
  if (overrunMin < STRETCH_MIN_OVERRUN) return 0;
  if (overrunMin < 15) return 1;
  if (overrunMin < 30) return 2;
  return 3;
}

/** Plain words for the stretch, for the screen reader and the sighted alike. */
export function stretchNote(overrunMin: number): string | null {
  if (stretchLevel(overrunMin) === 0) return null;
  return 'Running ' + overrunMin + ' min past the plan. What follows is pushed back.';
}

/** The draw-in plays once per mount, and never when motion is reduced. */
export function shouldDrawIn(alreadyDrawn: boolean, reducedMotion: boolean): boolean {
  return !alreadyDrawn && !reducedMotion;
}
