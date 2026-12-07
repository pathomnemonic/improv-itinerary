// Time scrubber maths: given a day's stops and a minute, say where the
// day stands. Pure; the slider in ui/scrubber.ts only moves the minute.
import type { Item } from './types';
import { durationWords, minutesToLabel } from './time';

export interface ScrubResult {
  current: Item | null;
  next: Item | null;
  between: { from: Item; to: Item } | null;
  label: string;
}

function timed(items: readonly Item[]): Item[] {
  return items
    .filter((i) => i.status !== 'dropped' && i.startMin != null)
    .slice()
    .sort((a, b) => (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder);
}

function endOf(i: Item): number {
  return i.endMin ?? (i.startMin as number) + (i.durationMin ?? 0);
}

/** The span the scrubber covers: first start to last end, or null. */
export function scrubRange(items: readonly Item[]): { min: number; max: number } | null {
  const t = timed(items);
  if (t.length === 0) return null;
  return { min: t[0].startMin as number, max: Math.max(...t.map(endOf)) };
}

export function scrubAt(items: readonly Item[], minute: number): ScrubResult {
  const t = timed(items);
  const at = minutesToLabel(minute);
  if (t.length === 0) return { current: null, next: null, between: null, label: 'Nothing is timed on this day.' };
  const inside = t.filter((i) => (i.startMin as number) <= minute && minute < Math.max(endOf(i), (i.startMin as number) + 1));
  if (inside.length) {
    const current = inside[inside.length - 1];
    const next = t.find((i) => (i.startMin as number) > minute) ?? null;
    return { current, next, between: null, label: 'At ' + at + ': ' + current.title };
  }
  const nextItem = t.find((i) => (i.startMin as number) > minute) ?? null;
  const prev = [...t].reverse().find((i) => endOf(i) <= minute) ?? null;
  if (!prev && nextItem) return { current: null, next: nextItem, between: null, label: 'Before ' + nextItem.title + ' at ' + minutesToLabel(nextItem.startMin as number) };
  if (prev && !nextItem) return { current: null, next: null, between: null, label: 'After ' + prev.title + ', the day is clear.' };
  if (prev && nextItem) {
    const free = (nextItem.startMin as number) - endOf(prev);
    return {
      current: null,
      next: nextItem,
      between: { from: prev, to: nextItem },
      label: 'Between ' + prev.title + ' and ' + nextItem.title + ', free for ' + durationWords(free) + '.',
    };
  }
  return { current: null, next: null, between: null, label: 'At ' + at };
}
