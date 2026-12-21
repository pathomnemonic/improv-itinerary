// A real App, mounted in jsdom over an in memory repo, for tests that need
// the whole shell: routing, rendering, the chrome and the click handlers.
// Import this only from a test file that starts with
//   // @vitest-environment jsdom
// The helper stubs the browser APIs jsdom does not implement, seeds the
// fictional Lisbon and Porto sample, and records thrown errors.
import { App } from '../../src/ui/app';
import { Repo } from '../../src/services/repo';
import { MemoryStore } from '../../src/services/store';
import { LocalNotifyService, MapsLinkLocateService } from '../../src/services/capabilities';
import { importFixture } from '../../src/data/import-fixture';
import { buildSampleLisbonPorto } from '../../src/data/fixture-samples';

export const SAMPLE_TRIP_ID = 'trip-sample-lisbon-porto';

// Visible text that means a value was never filled in.
export const STRAY_TEXT = /\bundefined\b|\bNaN\b|\[object Object\]|(^|[\s>(:])null([\s<).,]|$)/;

// A stand in for a service the harness does not exercise: any method it
// was not given resolves to an empty list, so a screen that asks for
// documents or a parse still renders its empty state.
function lenient<T extends object>(impl: Partial<T> = {}): T {
  return new Proxy(impl as T, {
    get: (target, key) => (key in target ? (target as Record<PropertyKey, unknown>)[key] : async () => []),
  });
}

export function installBrowserStubs(): void {
  const w = window as unknown as Record<string, unknown>;
  w.scrollTo = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
  if (!w.matchMedia) {
    w.matchMedia = (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    });
  }
  class Noop { observe(): void {} unobserve(): void {} disconnect(): void {} takeRecords(): [] { return []; } }
  if (!w.IntersectionObserver) w.IntersectionObserver = Noop;
  if (!w.ResizeObserver) w.ResizeObserver = Noop;
  if (!w.requestAnimationFrame) w.requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0);
}

export interface MountedApp {
  app: App;
  root: HTMLElement;
  repo: Repo;
  errors: string[];
  /** Go to a hash route, render, and let pending work settle. */
  go(hash: string): Promise<void>;
  text(): string;
}

export async function mountApp(): Promise<MountedApp> {
  installBrowserStubs();
  const errors: string[] = [];
  window.addEventListener('error', (e) => errors.push('error: ' + e.message));
  window.addEventListener('unhandledrejection', (e) => errors.push('rejection: ' + String((e as PromiseRejectionEvent).reason)));
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await importFixture(repo, buildSampleLisbonPorto());
  document.body.innerHTML = '';
  const root = document.createElement('div');
  document.body.appendChild(root);
  const app = new App(root, repo, lenient(), new MapsLinkLocateService(), new LocalNotifyService(), lenient());
  const go = async (hash: string): Promise<void> => {
    errors.length = 0;
    location.hash = hash;
    try {
      await (app as unknown as { render(): Promise<void> }).render();
    } catch (e) {
      errors.push('render ' + hash + ': ' + (e as Error).message);
    }
    await new Promise((r) => setTimeout(r, 30));
  };
  return { app, root, repo, errors, go, text: () => (root.textContent ?? '').replace(/\s+/g, ' ').trim() };
}
