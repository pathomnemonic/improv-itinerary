// Walkable together: for a free slot, the other saved ideas that sit within a short walk of the one
// being offered and still fit in the same time. Pure. Only ideas with a stated position count; an idea
// with no coordinates is never placed on a guess.

import { haversineM } from './day-map';
import { walkMinutes } from './navigation';
import { DEFAULT_BENCH_DURATION_MIN } from './bench';
import type { Item } from './types';

const DETOUR = 1.3;

export interface Companion {
  item: Item;
  walkMin: number;
}

function dur(i: Item): number {
  return i.durationMin ?? DEFAULT_BENCH_DURATION_MIN;
}

/**
 * Other ideas within maxWalkMin on foot of `pick` (nearest first) that, added one after another,
 * still fit in freeMin together with the pick. Walking time between them is not counted against the slot.
 */
export function companionsNear(pick: Item, others: readonly Item[], freeMin: number, maxWalkMin = 10): Companion[] {
  if (!pick.coords) return [];
  const near: Companion[] = [];
  for (const o of others) {
    if (o.id === pick.id || !o.coords || o.status !== 'planned') continue;
    const m = walkMinutes(haversineM(pick.coords, o.coords) * DETOUR);
    if (m <= maxWalkMin) near.push({ item: o, walkMin: m });
  }
  near.sort((a, b) => a.walkMin - b.walkMin);
  const out: Companion[] = [];
  let used = dur(pick);
  for (const c of near) {
    if (used + dur(c.item) > freeMin) continue;
    used += dur(c.item);
    out.push(c);
  }
  return out;
}

export function companionsWords(list: readonly Companion[]): string | null {
  if (!list.length) return null;
  return 'Close by, and it still fits: ' + list.slice(0, 2).map((c) => (c.item.title.trim() || 'Another idea') + ' (' + c.walkMin + ' min on foot)').join(', ') + '.';
}
