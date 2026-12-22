import { describe, expect, it, vi } from 'vitest';
import type { BundledStatus } from '../src/services/bundled-model';
import type { BundledSettingsManager } from '../src/ui/bundled-model-settings';
import { wireBundledModelSettings } from '../src/ui/bundled-model-settings';
import { FakeRoot, ticks } from './bundled-model-fake-dom';

// The fake DOM (FakeRoot and friends) and the microtask ticks are
// shared with bundled-model-settings-active-poll.test.ts in
// tests/bundled-model-fake-dom.ts (S75-2).

function readyStatus(): BundledStatus {
  return { state: 'ready', progress: null, sizeBytes: 347_251_840, error: null };
}

function downloadingStatus(progress: number): BundledStatus {
  return { state: 'downloading', progress, sizeBytes: null, error: null };
}

function notDownloadedStatus(): BundledStatus {
  return { state: 'not-downloaded', progress: null, sizeBytes: null, error: null };
}

describe('fix/bundled-model-settings-poll-race', () => {
  it('a poll that resolves after the download terminal render does not overwrite it', async () => {
    // Simulate the race: manager.download() settles and renders 'ready',
    // then a poll's status() that read 'downloading' just before resolves.
    // Without the generation guard the late poll would repaint 'downloading'
    // over 'ready'. With the fix it is silently discarded.

    let statusCallCount = 0;
    const latePolls: Array<{ resolve: (s: BundledStatus) => void }> = [];
    // The download is held pending until the test resolves it: the
    // race needs a poll to start while the download is still in
    // flight and resolve only after the download settles. An
    // immediately resolving download settles (and clears the poll
    // interval) before any timer advance can fire a poll.
    let resolveDownload: (s: BundledStatus) => void = () => {};

    const manager: BundledSettingsManager = {
      status: () => {
        statusCallCount++;
        // The first status() call is the initial mount; resolve immediately.
        if (statusCallCount === 1) {
          return Promise.resolve(notDownloadedStatus());
        }
        // Subsequent status() calls are polls; hold them so we can
        // resolve them after the download settles.
        return new Promise<BundledStatus>((resolve) => {
          latePolls.push({ resolve });
        });
      },
      download: () =>
        new Promise<BundledStatus>((resolve) => {
          resolveDownload = resolve;
        }),
      remove: () => Promise.resolve(notDownloadedStatus()),
    };

    const root = new FakeRoot();
    wireBundledModelSettings(root as unknown as HTMLElement, manager);

    // Let the initial status() → render settle.
    await ticks(3);

    const container = root.container;
    // The section should show the download button.
    expect(container.innerHTML).toContain('data-action="bundled-model-download"');

    // Click the download button. Use vi.useFakeTimers to control the
    // setInterval so we can fire exactly one poll tick.
    vi.useFakeTimers();

    const downloadBtn = container.querySelector('[data-action="bundled-model-download"]')!;
    downloadBtn.dispatchEvent('click');

    // The click handler is async; let it start (the synchronous render
    // of 'downloading' and the setInterval setup happen immediately,
    // then manager.download() is awaited).
    await ticks(2);

    // Advance the fake timer by 500 ms to fire one poll interval.
    vi.advanceTimersByTime(500);

    // The poll's manager.status() is now pending in latePolls, and
    // the download is still in flight. Settle the download now, so
    // its terminal render lands before the poll resolves.
    resolveDownload(readyStatus());
    await ticks(3);

    // At this point manager.download() has settled and rendered 'ready',
    // and stopPolling has cleared the interval. The container should
    // show the terminal 'ready' state with the delete button.
    expect(container.innerHTML).toContain('data-action="bundled-model-remove"');
    expect(container.innerHTML).toContain('downloaded and ready');

    // Now resolve the late poll with a stale 'downloading' snapshot,
    // as if status() had read the state just before the download settled.
    expect(latePolls.length).toBeGreaterThanOrEqual(1);
    for (const poll of latePolls) {
      poll.resolve(downloadingStatus(0.75));
    }
    await ticks(3);

    // THE FIX: the late poll result must NOT overwrite the terminal render.
    // The container must still show 'ready', not 'downloading'.
    expect(container.innerHTML).toContain('data-action="bundled-model-remove"');
    expect(container.innerHTML).toContain('downloaded and ready');
    expect(container.innerHTML).not.toContain('Downloading the model');

    vi.useRealTimers();
  });
});
