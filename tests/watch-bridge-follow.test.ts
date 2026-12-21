// Watch bridge follow channel (G9) and haptic hold tests.

import { afterEach, describe, expect, it } from 'vitest';
import {
  publishFollow,
  clearFollow,
  readPublishedFollow,
  WATCH_FOLLOW_STORAGE_KEY,
} from '../src/services/watch-bridge';
import type { Follow } from '../src/core/navigation';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null { return this.map.get(k) ?? null; }
  setItem(k: string, v: string): void { this.map.set(k, v); }
  removeItem(k: string): void { this.map.delete(k); }
}

afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

const follow: Follow = {
  stepIndex: 2,
  toStepM: 45,
  remainingM: 320,
  offRouteM: 12,
  arrived: false,
};

describe('G9: follow channel', () => {
  it('publishes and reads back the follow state', async () => {
    (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
    await publishFollow(follow);
    expect(readPublishedFollow()).toEqual(follow);
  });

  it('clearFollow removes the stored follow state', async () => {
    (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
    await publishFollow(follow);
    await clearFollow();
    expect(readPublishedFollow()).toBeNull();
  });

  it('the follow key is distinct from the plan key', () => {
    expect(WATCH_FOLLOW_STORAGE_KEY).not.toBe('improv-itinerary.watch-plan');
  });
});
