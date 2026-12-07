// "Day finished": true once the last planned thing of the day has ended, so the app can mark the
// moment once. Pure. A day with fewer than two planned things has nothing worth celebrating, and
// ideas on the bench, dropped items and untimed items never count as the day's last thing.

import type { Item } from './types';

export function dayEndMinute(items: readonly Item[]): number | null {
  let end: number | null = null;
  let counted = 0;
  for (const it of items) {
    if (it.kind === 'bench' || it.status === 'dropped' || it.startMin === null) continue;
    counted += 1;
    const stop = it.endMin ?? it.startMin + (it.durationMin ?? 0);
    end = end === null ? stop : Math.max(end, stop);
  }
  return counted >= 2 ? end : null;
}

export function isDayFinished(items: readonly Item[], nowMin: number): boolean {
  const end = dayEndMinute(items);
  return end !== null && nowMin >= end;
}
