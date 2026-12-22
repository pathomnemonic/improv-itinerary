// Keyboard moves for the wide planner: which day or stop comes next. Pure, so
// the arrows, Home and End mean the same thing in the day column and the list.
export type PlannerKey = 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';

export function isPlannerKey(key: string): key is PlannerKey {
  return key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End';
}

/** The id to move to from `current` for a key press, or null when nothing moves. */
export function stepId(ids: readonly string[], current: string | null, key: PlannerKey): string | null {
  if (ids.length === 0) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  let next: number;
  if (key === 'Home') next = 0;
  else if (key === 'End') next = ids.length - 1;
  else if (key === 'ArrowDown') next = at < 0 ? 0 : Math.min(ids.length - 1, at + 1);
  else next = at < 0 ? ids.length - 1 : Math.max(0, at - 1);
  return ids[next] === current ? null : ids[next];
}
