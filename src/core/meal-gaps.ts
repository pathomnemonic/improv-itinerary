// Meal and rest anchors. Pure. A day packed edge to edge leaves no room to eat. For each meal the
// traveler usually has (lunch and dinner, times set in Make it yours), this looks for a free stretch
// of at least 40 minutes inside a two hour window around it. No stretch, no stop already about food,
// and stops still running through the window: it says so, and names the best slot if one nearly exists.
// A stop whose title is plainly about eating counts as the meal. Only days with real timed stops are judged.

import { getPrefs } from './prefs';
import { minutesToLabel } from './time';
import type { Item } from './types';

export interface MealFinding {
  kind: 'meal';
  severity: 'note';
  meal: 'lunch' | 'dinner';
  text: string;
}

const NEED_MIN = 40;
const WINDOW_MIN = 120;
export const FOOD = /\b(lunch|dinner|brunch|breakfast|restaurant|cafe|café|bistro|tapas|trattoria|izakaya|ramen|sushi|food|eat|meal|market|bakery|pasteis|pastéis|supper|tasting|pizza|diner|bar|pub)\b/i;

function placed(i: Item): boolean {
  return i.status === 'planned' && i.startMin !== null && !(i.kind === 'booking' && (i.booking?.subtype === 'hotel' || i.booking?.subtype === 'flight'));
}

function endOf(i: Item): number {
  return i.endMin ?? (i.startMin as number) + (i.durationMin ?? 60);
}

/** Longest free run inside [from, to] given the busy intervals. */
function longestFree(busy: [number, number][], from: number, to: number): { start: number; len: number } {
  const sorted = busy.map(([a, b]) => [Math.max(a, from), Math.min(b, to)] as [number, number]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let cursor = from;
  let best = { start: from, len: 0 };
  for (const [a, b] of sorted) {
    if (a - cursor > best.len) best = { start: cursor, len: a - cursor };
    cursor = Math.max(cursor, b);
  }
  if (to - cursor > best.len) best = { start: cursor, len: to - cursor };
  return best;
}

/** nowMin, when given, drops meals whose window has already passed. */
export function mealFindings(items: readonly Item[], nowMin?: number): MealFinding[] {
  const stops = items.filter(placed);
  if (stops.length < 2) return [];
  const p = getPrefs();
  const first = Math.min(...stops.map((i) => i.startMin as number));
  const last = Math.max(...stops.map(endOf));
  const out: MealFinding[] = [];
  for (const [meal, centre] of [['lunch', p.lunchMin], ['dinner', p.dinnerMin]] as const) {
    const from = centre - WINDOW_MIN / 2;
    const to = centre + WINDOW_MIN / 2;
    if (nowMin !== undefined && nowMin > to) continue;
    // The day has to actually span the meal for it to be a problem.
    if (first > from + 30 || last < to - 30) continue;
    if (stops.some((i) => FOOD.test(i.title) && (i.startMin as number) < to && endOf(i) > from)) continue;
    const gap = longestFree(stops.map((i) => [i.startMin as number, endOf(i)] as [number, number]), from, to);
    if (gap.len >= NEED_MIN) continue;
    out.push({
      kind: 'meal',
      severity: 'note',
      meal,
      text: 'No room for ' + meal + ' today: your stops run through ' + minutesToLabel(from) + ' to ' + minutesToLabel(to) + '. Leave at least ' + NEED_MIN + ' minutes to eat' + (gap.len > 0 ? ' (the biggest gap is ' + gap.len + ' min at ' + minutesToLabel(gap.start) + ').' : '.'),
    });
  }
  return out;
}
