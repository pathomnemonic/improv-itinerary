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
  // Build a set of item ids that live on this day, for the substitute
  // exclusion check below.
  const idsOnDay = new Set<string>();
  for (const item of items) {
    if (item.dayId === dayId) idsOnDay.add(item.id);
  }

  const out: DayIdea[] = [];
  for (const item of items) {
    if (item.kind !== 'bench' || item.status !== 'planned') continue;

    // Exclude an attached substitute whose target sits on this day:
    // it renders as a chip on its target's card, not in the bench section.
    if (item.substituteForIds && item.substituteForIds.length > 0) {
      const anyTargetOnDay = item.substituteForIds.some((id) => idsOnDay.has(id));
      if (anyTargetOnDay) continue;
    }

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

export type IdeaSort = 'recommended' | 'today' | 'near';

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

import type { Day } from './types';
import { haversineM, type LatLng } from './day-map';

/**
 * Where the plan says the traveler is: the placed stop that is under way, else
 * the next one today, else the last one done today. Null when nothing placed
 * today has a known position. Used when no device location is shared.
 */
export function planPosition(
  days: readonly Day[],
  items: readonly Item[],
  todayDate: string,
  nowMin: number,
  coordsOf: (item: Item) => LatLng | null,
): LatLng | null {
  const day = days.find((d) => d.date === todayDate);
  if (!day) return null;
  const stops = items
    .filter((i) => i.dayId === day.id && i.kind !== 'bench' && i.status !== 'dropped' && i.startMin !== null)
    .sort((a, b) => (a.startMin as number) - (b.startMin as number));
  const end = (i: Item): number => i.endMin ?? (i.startMin as number) + (i.durationMin ?? 60);
  const pick =
    stops.find((i) => (i.startMin as number) <= nowMin && nowMin < end(i)) ??
    stops.find((i) => (i.startMin as number) > nowMin) ??
    [...stops].reverse().find((i) => end(i) <= nowMin);
  const candidates = pick ? [pick, ...stops.filter((i) => i !== pick)] : stops;
  for (const c of candidates) {
    const p = coordsOf(c);
    if (p) return p;
  }
  return null;
}

/** Metres from an origin to an idea, or null when the idea has no known position. */
export function distanceFrom(origin: LatLng, item: Item, coordsOf: (item: Item) => LatLng | null): number | null {
  const p = coordsOf(item);
  return p ? haversineM(origin, p) : null;
}
