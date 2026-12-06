// Device local storage for core/skip-habits.ts. Never syncs, never shared.
import { parseHabits, type SkipHabits } from '../core/skip-habits';

export const SKIP_HABITS_KEY = 'improv-itinerary.skip-habits.v1';

function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readHabits(): SkipHabits {
  try {
    return parseHabits(store()?.getItem(SKIP_HABITS_KEY) ?? null);
  } catch {
    return { skipped: {}, kept: {} };
  }
}

export function writeHabits(h: SkipHabits): void {
  try {
    store()?.setItem(SKIP_HABITS_KEY, JSON.stringify(h));
  } catch {
    // A device that refuses storage simply learns nothing.
  }
}

export function clearHabits(): void {
  try {
    store()?.removeItem(SKIP_HABITS_KEY);
  } catch {
    // Nothing to clear.
  }
}
