// Ideas the AI (or the traveler) recommended for particular days. An idea
// can be suggested for several days and stays on each until it is scheduled
// on one. Pure helpers; the UI shows the rank and the suggested time.
import type { Item } from './types';

export interface DayIdea {
  item: Item;
  /** 1 is the best fit for the day; Infinity when the idea has no rank here. */
  rank: number;
  /** A suggested start (minutes after midnight) for this day, or null. */
  startMin: number | null;
}

/** Ideas to offer for a day: those suggested for its date, ranked first, then
 *  the ideas that simply sit on the day without a suggestion. */
export function ideasForDay(
  items: readonly Item[],
  dayId: string,
  date: string,
): DayIdea[] {
  const out: DayIdea[] = [];
  for (const item of items) {
    if (item.kind !== 'bench' || item.status !== 'planned') continue;
    const s = item.suggest?.find((x) => x.date === date);
    if (s) out.push({ item, rank: s.rank, startMin: s.startMin ?? null });
    else if (item.dayId === dayId && !(item.suggest && item.suggest.length > 0))
      out.push({ item, rank: Infinity, startMin: null });
  }
  return out.sort(
    (a, b) => a.rank - b.rank || a.item.sortOrder - b.item.sortOrder || a.item.id.localeCompare(b.item.id),
  );
}

/** The best rank an idea holds on any day, for "most recommended" sorting. */
export function bestRank(item: Item): number {
  const ranks = (item.suggest ?? []).map((s) => s.rank);
  return ranks.length > 0 ? Math.min(...ranks) : Infinity;
}

/** An idea is scheduled once it is no longer a bench item; remaining
 *  suggestions on other days vanish with it. */
export function suggestedDates(item: Item): string[] {
  return (item.suggest ?? []).map((s) => s.date).sort();
}

export type IdeaSort = 'recommended' | 'today';

/** A sort key for an idea. "recommended" is the best rank on any day;
 *  "today" prefers the rank for the given date, then any other rank. */
export function sortRank(item: Item, sort: IdeaSort, todayDate: string | null): number {
  if (sort === 'today' && todayDate) {
    const here = item.suggest?.find((s) => s.date === todayDate);
    if (here) return here.rank;
    // Not suggested for today: after today's picks, still ordered by merit.
    const best = bestRank(item);
    return best === Infinity ? Infinity : 1000 + best;
  }
  return bestRank(item);
}

/**
 * Scheduling an idea turns it into a planned item on a chosen day, at a
 * chosen time or loosely in the day. The suggestions disappear with the
 * bench state: an idea suggested for several days is on the bench until it
 * is scheduled on one of them.
 */
export function scheduleIdea(
  item: Item,
  day: { id: string; tripId: string },
  startMin: number | null,
): Item {
  const dur = item.durationMin ?? 60;
  const { suggest: _gone, ...rest } = item;
  void _gone;
  return {
    ...rest,
    kind: 'anchor',
    dayId: day.id,
    startMin,
    endMin: startMin === null ? null : startMin + dur,
    durationMin: dur,
    conditions: null,
    status: 'planned',
  };
}
