import { describe, expect, it, vi } from 'vitest';
import type { BundledStatus } from '../src/services/bundled-model';
import type { BundledSettingsManager } from '../src/ui/bundled-model-settings';
import { wireBundledModelSettings } from '../src/ui/bundled-model-settings';

// Minimal fake DOM elements sufficient to exercise wireBundledModelSettings.
// The real DOM is not available in unit tests; these stubs satisfy the
// querySelector / addEventListener / innerHTML contract the function uses.

type Listener = (e: unknown) => void;

class FakeElement {
  innerHTML = '';
  private listeners: Record<string, Listener[]> = {};
  children: FakeElement[] = [];
  dataset: Record<string, string> = {};
  tagName: string;

  constructor(tagName = 'div') {
    this.tagName = tagName;
  }

  querySelector(selector: string): FakeElement | null {
    // Walk the parsed innerHTML for data-action buttons and the
    // container id. This minimal implementation covers the two
    // selectors wireBundledModelSettings uses after render.
    if (selector === '#bundled-model-body') return this;
    // After innerHTML is set, scan for data-action matches.
    const match = selector.match(/\[data-action="([^"]+)"\]/);
    if (match) {
      const action = match[1];
      for (const child of this.children) {
        if (child.dataset['action'] === action) return child;
        const found = child.querySelector(selector);
        if (found) return found;
      }
      // Parse from innerHTML if children haven't been built yet.
      if (this.innerHTML.includes(`data-action="${action}"`)) {
        const btn = new FakeElement('button');
        btn.dataset['action'] = action;
        this.children.push(btn);
        return btn;
      }
    }
    return null;
  }

  addEventListener(event: string, handler: Listener): void {
    (this.listeners[event] ??= []).push(handler);
  }

  dispatchEvent(event: string): void {
    for (const handler of this.listeners[event] ?? []) {
      handler({});
    }
  }
}

// A root element that delegates querySelector('#bundled-model-body')
// to a contained child, matching how the real DOM works (root ≠ container).
class FakeRoot extends FakeElement {
  container: FakeElement;

  constructor() {
    super('div');
    this.container = new FakeContainerElement();
  }

  querySelector(selector: string): FakeElement | null {
    if (selector === '#bundled-model-body') return this.container;
    return super.querySelector(selector);
  }
}

class FakeContainerElement extends FakeElement {
  // Every time innerHTML is set, rebuild the children array so
  // querySelector finds the new buttons. The accessor is installed
  // per instance via defineProperty: a class level accessor cannot
  // override the base class's plain innerHTML property (TS2611).
  private _innerHTML = '';

  constructor() {
    super('div');
    Object.defineProperty(this, 'innerHTML', {
      get: () => this._innerHTML,
      set: (value: string) => {
        this._innerHTML = value;
        this.children = [];
        // Extract data-action buttons from the HTML string.
        const re = /data-action="([^"]+)"/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(value)) !== null) {
          const btn = new FakeElement('button');
          btn.dataset['action'] = m[1];
          this.children.push(btn);
        }
      },
    });
  }
}

// A tick is a microtask yield, not a timer: the test switches to
// vi.useFakeTimers() mid flight, after which a setTimeout based tick
// would never fire and the test would hang until timeout. Every flow
// being awaited here settles through promise microtasks, so a
// microtask tick is sufficient.
const tick = () => Promise.resolve();

async function ticks(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await tick();
}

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
