// One calm sentence about what a change does to the day, built from the
// energy score and the meal check. Returns an empty string when nothing
// notable changes, so a small edit says nothing at all.
import { dayLoad, LEVEL_LABEL, type LoadOptions } from './energy';
import { mealFindings } from './meal-gaps';
import type { Item } from './types';

export type Change =
  | { type: 'drop'; itemId: string }
  | { type: 'add'; item: Item }
  | { type: 'move'; itemId: string; startMin: number; endMin: number };

export function consequenceOf(change: Change, dayItems: readonly Item[], opts: LoadOptions = {}): string {
  const live = dayItems.filter((i) => i.status !== 'dropped');
  let after: Item[];
  if (change.type === 'drop') {
    const target = live.find((i) => i.id === change.itemId);
    if (target?.kind === 'booking') return 'A booking is not removed here. Cancel it with the provider first.';
    after = live.filter((i) => i.id !== change.itemId);
  } else if (change.type === 'add') {
    after = [...live, change.item];
  } else {
    const target = live.find((i) => i.id === change.itemId);
    if (!target) return '';
    if (target.kind === 'booking') return 'A booking keeps its time. Change it with the provider.';
    after = live.map((i) => (i.id === change.itemId ? { ...i, startMin: change.startMin, endMin: change.endMin } : i));
  }
  const before = dayLoad(live, opts);
  const now = dayLoad(after, opts);
  const parts: string[] = [];
  const walkDiff = Math.round((now.walkKm - before.walkKm) * 10) / 10;
  if (Math.abs(walkDiff) >= 0.5) {
    parts.push((walkDiff > 0 ? 'Adds about ' : 'Saves about ') + Math.abs(walkDiff) + ' km of walking.');
  }
  if (now.level !== before.level) {
    parts.push('The day goes from ' + LEVEL_LABEL[before.level] + ' to ' + LEVEL_LABEL[now.level] + '.');
  }
  const mealsBefore = new Set(mealFindings(live).map((m) => m.meal));
  const mealsAfter = mealFindings(after).map((m) => m.meal);
  const lost = mealsAfter.filter((m) => !mealsBefore.has(m));
  if (lost.length) parts.push('That leaves no room for ' + lost[0] + '.');
  const gained = [...mealsBefore].filter((m) => !mealsAfter.includes(m));
  if (gained.length) parts.push('That makes room for ' + gained[0] + '.');
  return parts.join(' ');
}
