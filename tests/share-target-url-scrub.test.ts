import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// fix/share-target-url-scrub (code pass 02 slice 10, GPT unasked):
// renderShareTarget reads the shared title, text, and url out of the
// location and used to leave them there, so shared confirmation text
// sat in the address bar and browser history for the life of the view.
// After the parameters are read, the app now replaces the location
// with the clean share route. The pure parsing functions are covered
// in tests/ics-import.test.ts; this pins the scrub itself through
// renderShareTarget, driven the way tests/app-shell-defects.test.ts
// drives the shell (a stub root and plain object location/history).

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

type AppViews = {
  renderShareTarget(): Promise<void>;
};

let root: StubRoot;
let views: AppViews;
let replaceState: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  (globalThis as { location?: unknown }).location = {
    search: '?text=Hotel%20confirmation%20ref%20TESTH2',
    hash: '#/share-target',
    pathname: '/',
  };
  replaceState = vi.fn();
  (globalThis as { history?: unknown }).history = { replaceState };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  const parser = {
    parse: async () => ({ bookings: [], extras: [], tierUsed: 'none' as const }),
  } as unknown as ParseService;
  root = new StubRoot();
  const app = new App(
    root as unknown as HTMLElement,
    repo,
    parser,
    {} as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  views = app as unknown as AppViews;
});

afterEach(() => {
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { history?: unknown }).history;
  delete (globalThis as { window?: unknown }).window;
});

describe('share target URL scrub', () => {
  it('replaces the location with the clean share route after reading the parameters', async () => {
    await views.renderShareTarget();
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/#/share-target');
    // The shared content was still read and rendered before the scrub.
    expect(root.innerHTML).toContain('share-target__review');
  });

  it('still scrubs when nothing was shared', async () => {
    (globalThis as { location?: unknown }).location = {
      search: '',
      hash: '#/share-target',
      pathname: '/',
    };
    await views.renderShareTarget();
    expect(replaceState).toHaveBeenCalledWith(null, '', '/#/share-target');
    expect(root.innerHTML).toContain('share-target__review--empty');
  });
});
