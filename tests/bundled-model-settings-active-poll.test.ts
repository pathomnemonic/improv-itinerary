import { describe, expect, it, vi } from 'vitest';
import type { BundledStatus } from '../src/services/bundled-model';
import type { BundledSettingsManager } from '../src/ui/bundled-model-settings';
import { wireBundledModelSettings } from '../src/ui/bundled-model-settings';
import { FakeRoot, ticks } from './bundled-model-fake-dom';

// The fake DOM (FakeRoot and friends) and the microtask ticks are
// shared with bundled-model-settings-poll-race.test.ts in
// tests/bundled-model-fake-dom.ts (S75-2).

/**
 * A manager whose status() returns a controllable BundledStatus,
 * letting the test simulate an already-active download that the
 * settings view did not start.
 */
class ControllableManager implements BundledSettingsManager {
  current: BundledStatus;
  statusCalls = 0;

  constructor(initial: BundledStatus) {
    this.current = initial;
  }

  async status(): Promise<BundledStatus> {
    this.statusCalls++;
    return this.current;
  }

  async download(): Promise<BundledStatus> {
    return this.current;
  }

  async remove(): Promise<BundledStatus> {
    return { state: 'not-downloaded', progress: null, sizeBytes: null, error: null };
  }
}

describe('fix/bundled-model-settings-active-poll', () => {
  it('starts polling when the initial status is downloading', async () => {
    vi.useFakeTimers();
    try {
      const manager = new ControllableManager({
        state: 'downloading',
        progress: 0.3,
        sizeBytes: null,
        error: null,
      });

      const root = new FakeRoot();
      const body = root.container;

      wireBundledModelSettings(root as unknown as HTMLElement, manager);

      // Let the initial manager.status().then(render) resolve.
      await ticks(3);

      // The initial render should show the downloading state.
      expect(body.innerHTML).toContain('Downloading the model');

      // Reset the call counter after initial status + render.
      manager.statusCalls = 0;

      // Advance past a polling interval: status should be called
      // by the poll timer even though no download button was clicked.
      vi.advanceTimersByTime(500);
      await ticks(3);

      expect(manager.statusCalls).toBeGreaterThanOrEqual(1);

      // Transition to ready: polling should stop.
      manager.current = {
        state: 'ready',
        progress: null,
        sizeBytes: 347_251_840,
        error: null,
      };
      vi.advanceTimersByTime(500);
      await ticks(3);

      expect(body.innerHTML).toContain('downloaded and ready');

      // After reaching terminal state, no more status calls.
      manager.statusCalls = 0;
      vi.advanceTimersByTime(2000);
      await ticks(3);
      expect(manager.statusCalls).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts polling when the initial status is verifying', async () => {
    vi.useFakeTimers();
    try {
      const manager = new ControllableManager({
        state: 'verifying',
        progress: null,
        sizeBytes: null,
        error: null,
      });

      const root = new FakeRoot();
      const body = root.container;

      wireBundledModelSettings(root as unknown as HTMLElement, manager);

      await ticks(3);

      expect(body.innerHTML).toContain('Checking the downloaded file');

      manager.statusCalls = 0;
      vi.advanceTimersByTime(500);
      await ticks(3);

      expect(manager.statusCalls).toBeGreaterThanOrEqual(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not start polling when the initial status is a terminal state', async () => {
    vi.useFakeTimers();
    try {
      const manager = new ControllableManager({
        state: 'ready',
        progress: null,
        sizeBytes: 347_251_840,
        error: null,
      });

      const root = new FakeRoot();

      wireBundledModelSettings(root as unknown as HTMLElement, manager);

      await ticks(3);

      // One call for the initial status; none from polling.
      manager.statusCalls = 0;
      vi.advanceTimersByTime(2000);
      await ticks(3);

      expect(manager.statusCalls).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not start polling when the initial status is not-downloaded', async () => {
    vi.useFakeTimers();
    try {
      const manager = new ControllableManager({
        state: 'not-downloaded',
        progress: null,
        sizeBytes: null,
        error: null,
      });

      const root = new FakeRoot();

      wireBundledModelSettings(root as unknown as HTMLElement, manager);

      await ticks(3);

      manager.statusCalls = 0;
      vi.advanceTimersByTime(2000);
      await ticks(3);

      expect(manager.statusCalls).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('polling stops when an active download transitions to error', async () => {
    vi.useFakeTimers();
    try {
      const manager = new ControllableManager({
        state: 'downloading',
        progress: 0.5,
        sizeBytes: null,
        error: null,
      });

      const root = new FakeRoot();
      const body = root.container;

      wireBundledModelSettings(root as unknown as HTMLElement, manager);

      await ticks(3);

      // Transition to error.
      manager.current = {
        state: 'error',
        progress: null,
        sizeBytes: null,
        error: 'The downloaded file did not match its checksum, so it was deleted.',
      };
      vi.advanceTimersByTime(500);
      await ticks(3);

      expect(body.innerHTML).toContain('checksum');

      // No more polling after error.
      manager.statusCalls = 0;
      vi.advanceTimersByTime(2000);
      await ticks(3);
      expect(manager.statusCalls).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
