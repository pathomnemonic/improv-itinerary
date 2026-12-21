// B7: Today answers one question first (what now, what next, when to leave),
// so while a day is under way the full day timeline is a quiet peek away
// rather than a thousand pixels of scroll. The fold is a view choice only: it
// never hides the answer, and the traveler's own open/close wins for the session.

export interface FoldInput {
  /** Viewing today, not a preview of another date. */
  isToday: boolean;
  /** A stop is under way or still ahead today. */
  hasNowOrNext: boolean;
  /** The traveler's own choice this session, if they made one. */
  userOpen: boolean | null;
}

export function dayFoldedByDefault(i: FoldInput): boolean {
  return i.isToday && i.hasNowOrNext;
}

export function dayIsFolded(i: FoldInput): boolean {
  if (i.userOpen !== null) return !i.userOpen;
  return dayFoldedByDefault(i);
}

export function wholeDayLabel(stopCount: number): string {
  if (stopCount <= 0) return 'The whole day';
  return 'The whole day · ' + stopCount + (stopCount === 1 ? ' stop' : ' stops');
}
