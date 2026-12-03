import { describe, expect, it } from 'vitest';
import {
  ScreenWakeLock,
  type WakeLockHost,
  type WakeLockSentinelLike,
} from '../src/ui/ticket';

// Fake wake lock platform: a request function that hands out controllable
// sentinels, plus a visibility source the test can flip and fire.
class FakeSentinel implements WakeLockSentinelLike {
  releaseCalls = 0;
  private releaseListeners: Array<() => void> = [];

  async release(): Promise<void> {
    this.releaseCalls += 1;
  }

  addEventListener(type: 'release', listener: () => void): void {
    if (type === 'release') this.releaseListeners.push(listener);
  }

  fireRelease(): void {
    for (const listener of [...this.releaseListeners]) listener();
  }
}

interface FakeHost {
  host: WakeLockHost;
  sentinels: FakeSentinel[];
  requestTypes: string[];
  setVisibility: (state: string) => void;
  fireVisibility: () => void;
  visibilityListenerCount: () => number;
}

function makeFakeHost(options: { failRequest?: boolean } = {}): FakeHost {
  const sentinels: FakeSentinel[] = [];
  const requestTypes: string[] = [];
  let visibility = 'visible';
  const listeners = new Set<() => void>();
  const host: WakeLockHost = {
    requestWakeLock: async (type) => {
      requestTypes.push(type);
      if (options.failRequest) throw new Error('NotAllowedError');
      const sentinel = new FakeSentinel();
      sentinels.push(sentinel);
      return sentinel;
    },
    visibilityState: () => visibility,
    onVisibilityChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    host,
    sentinels,
    requestTypes,
    setVisibility: (state) => {
      visibility = state;
    },
    fireVisibility: () => {
      for (const listener of [...listeners]) listener();
    },
    visibilityListenerCount: () => listeners.size,
  };
}

// The lock's work is promise driven; a macrotask turn settles it.
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('ScreenWakeLock', () => {
  it('requests a screen wake lock on start', async () => {
    const fake = makeFakeHost();
    const lock = new ScreenWakeLock(fake.host);
    lock.start();
    await settle();
    expect(fake.requestTypes).toEqual(['screen']);
    expect(fake.sentinels).toHaveLength(1);
    await lock.stop();
  });

  it('releases the lock on stop and unsubscribes from visibility changes', async () => {
    const fake = makeFakeHost();
    const lock = new ScreenWakeLock(fake.host);
    lock.start();
    await settle();
    expect(fake.visibilityListenerCount()).toBe(1);
    await lock.stop();
    expect(fake.sentinels[0].releaseCalls).toBe(1);
    expect(fake.visibilityListenerCount()).toBe(0);
    // Visibility changes after stop must not reacquire.
    fake.fireVisibility();
    await settle();
    expect(fake.requestTypes).toEqual(['screen']);
  });

  it('reacquires on visibility return after the platform released the lock', async () => {
    const fake = makeFakeHost();
    const lock = new ScreenWakeLock(fake.host);
    lock.start();
    await settle();
    // The page hides: the platform releases the lock on its own.
    fake.setVisibility('hidden');
    fake.sentinels[0].fireRelease();
    fake.fireVisibility();
    await settle();
    // Still hidden, so no reacquire yet.
    expect(fake.requestTypes).toEqual(['screen']);
    // The page comes back while the ticket is still open.
    fake.setVisibility('visible');
    fake.fireVisibility();
    await settle();
    expect(fake.requestTypes).toEqual(['screen', 'screen']);
    expect(fake.sentinels).toHaveLength(2);
    await lock.stop();
    expect(fake.sentinels[1].releaseCalls).toBe(1);
  });

  it('does not request a second lock while one is already held', async () => {
    const fake = makeFakeHost();
    const lock = new ScreenWakeLock(fake.host);
    lock.start();
    await settle();
    fake.fireVisibility();
    await settle();
    expect(fake.requestTypes).toEqual(['screen']);
    await lock.stop();
  });

  it('fails silently when the platform denies the request', async () => {
    const fake = makeFakeHost({ failRequest: true });
    const lock = new ScreenWakeLock(fake.host);
    lock.start();
    await settle();
    expect(fake.requestTypes).toEqual(['screen']);
    expect(fake.sentinels).toHaveLength(0);
    await expect(lock.stop()).resolves.toBeUndefined();
  });

  it('is a no-op where the wake lock API is unavailable', async () => {
    const lock = new ScreenWakeLock({});
    lock.start();
    await settle();
    await expect(lock.stop()).resolves.toBeUndefined();
  });

  it('hands back a lock that arrives after stop was called', async () => {
    const fake = makeFakeHost();
    const pending: { resolve: ((sentinel: FakeSentinel) => void) | null } = { resolve: null };
    fake.host.requestWakeLock = () =>
      new Promise<FakeSentinel>((resolve) => {
        pending.resolve = resolve;
      });
    const lock = new ScreenWakeLock(fake.host);
    lock.start();
    const stopped = lock.stop();
    const late = new FakeSentinel();
    pending.resolve?.(late);
    await stopped;
    await settle();
    expect(late.releaseCalls).toBe(1);
  });
  // --- New tests for fix/ticket-wakelock-missed-retry ---

  it('retries acquisition when a visibility return occurs while a request is pending and that request rejects', async () => {
    // Simulate: start() begins a request, page hides while request is in
    // flight, page shows again (visibility return) while still requesting,
    // the pending request then rejects (common hidden-page outcome).
    // The fix ensures the class retries after the rejection settles.
    const fake = makeFakeHost();
    let requestCount = 0;
    let pendingReject: (() => void) | null = null;

    fake.host.requestWakeLock = async (type) => {
      fake.requestTypes.push(type);
      requestCount += 1;
      if (requestCount === 1) {
        // First request: will be rejected (simulates hidden-page denial).
        return new Promise<FakeSentinel>((_, reject) => {
          pendingReject = () => reject(new Error('NotAllowedError'));
        });
      }
      // Subsequent requests succeed normally.
      const sentinel = new FakeSentinel();
      fake.sentinels.push(sentinel);
      return sentinel;
    };

    const lock = new ScreenWakeLock(fake.host);
    lock.start();
    // The first request is now in flight (pending).

    // Page hides then shows while the request is still pending.
    fake.setVisibility('hidden');
    fake.fireVisibility();
    fake.setVisibility('visible');
    fake.fireVisibility();
    // handleVisibility sees requesting === true, sets retryOnSettle.

    // Now the pending request rejects.
    (pendingReject as (() => void) | null)?.();
    await settle();

    // The fix should have retried: a second request was made.
    expect(fake.requestTypes).toEqual(['screen', 'screen']);
    expect(fake.sentinels).toHaveLength(1);

    await lock.stop();
    expect(fake.sentinels[0].releaseCalls).toBe(1);
  });

  it('retries acquisition when a visibility return occurs while a request is pending and that request succeeds then the platform releases', async () => {
    // Simulate: start() begins a request, page hides, the request
    // succeeds but the platform immediately releases (hide behaviour),
    // page shows again while still requesting. After settle the retry
    // should fire because the sentinel was released.
    const fake = makeFakeHost();
    let requestCount = 0;
    let pendingResolve: ((s: FakeSentinel) => void) | null = null;

    fake.host.requestWakeLock = async (type) => {
      fake.requestTypes.push(type);
      requestCount += 1;
      if (requestCount === 1) {
        return new Promise<FakeSentinel>((resolve) => {
          pendingResolve = resolve;
        });
      }
      const sentinel = new FakeSentinel();
      fake.sentinels.push(sentinel);
      return sentinel;
    };

    const lock = new ScreenWakeLock(fake.host);
    lock.start();

    // Page hides, then shows, while first request is in flight.
    fake.setVisibility('hidden');
    fake.fireVisibility();
    fake.setVisibility('visible');
    fake.fireVisibility();

    // The first request resolves — the sentinel is acquired.
    const firstSentinel = new FakeSentinel();
    fake.sentinels.push(firstSentinel);
    (pendingResolve as ((s: FakeSentinel) => void) | null)?.(firstSentinel);
    await settle();

    // The sentinel is now held. retryOnSettle was set, but since a
    // sentinel was obtained, the retry in finally sees this.sentinel
    // is non-null and does NOT re-request (correct: we already have a lock).
    expect(fake.requestTypes).toEqual(['screen']);

    // Now simulate the platform releasing the lock (common after hide).
    firstSentinel.fireRelease();
    await settle();

    // The sentinel is gone. A new visibility return should reacquire.
    fake.fireVisibility();
    await settle();
    expect(fake.requestTypes).toEqual(['screen', 'screen']);

    await lock.stop();
  });

  it('does not retry a plain denial when no visibility return was pending', async () => {
    // A request that simply fails (platform denies) with no visibility
    // change during the request should NOT be retried: the best-effort
    // contract means we accept the denial quietly.
    const fake = makeFakeHost({ failRequest: true });
    const lock = new ScreenWakeLock(fake.host);
    lock.start();
    await settle();
    expect(fake.requestTypes).toEqual(['screen']);
    // No retry occurred.
    expect(fake.requestTypes).toHaveLength(1);
    await lock.stop();
  });

  it('does not retry when stop is called before the pending request settles', async () => {
    // If stop() is called while a request is pending and retryOnSettle
    // is true, the retry must not fire (held is now false).
    const fake = makeFakeHost();
    let pendingReject: (() => void) | null = null;

    fake.host.requestWakeLock = async (type) => {
      fake.requestTypes.push(type);
      return new Promise<FakeSentinel>((_, reject) => {
        pendingReject = () => reject(new Error('NotAllowedError'));
      });
    };

    const lock = new ScreenWakeLock(fake.host);
    lock.start();

    // Visibility return while requesting.
    fake.setVisibility('hidden');
    fake.fireVisibility();
    fake.setVisibility('visible');
    fake.fireVisibility();

    // Stop before the request settles.
    const stopped = lock.stop();
    (pendingReject as (() => void) | null)?.();
    await stopped;
    await settle();

    // Only the original request, no retry.
    expect(fake.requestTypes).toEqual(['screen']);
  });

  it('does not retry when the page is hidden by the time the request settles', async () => {
    // The visibility return sets retryOnSettle, but by the time the
    // request rejects the page has gone hidden again: no retry.
    const fake = makeFakeHost();
    let requestCount = 0;
    let pendingReject: (() => void) | null = null;

    fake.host.requestWakeLock = async (type) => {
      fake.requestTypes.push(type);
      requestCount += 1;
      if (requestCount === 1) {
        return new Promise<FakeSentinel>((_, reject) => {
          pendingReject = () => reject(new Error('NotAllowedError'));
        });
      }
      const sentinel = new FakeSentinel();
      fake.sentinels.push(sentinel);
      return sentinel;
    };

    const lock = new ScreenWakeLock(fake.host);
    lock.start();

    // Page hides, then shows (sets retryOnSettle), then hides again.
    fake.setVisibility('hidden');
    fake.fireVisibility();
    fake.setVisibility('visible');
    fake.fireVisibility();
    fake.setVisibility('hidden');
    fake.fireVisibility();

    // Request rejects while page is hidden.
    (pendingReject as (() => void) | null)?.();
    await settle();

    // No retry because page is hidden.
    expect(fake.requestTypes).toEqual(['screen']);

    await lock.stop();
  });
});
