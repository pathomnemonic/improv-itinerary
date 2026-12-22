// Pins for audit spot fixes batch 12 (slice 67: S67-1 to S67-5).
// Each pin fails on the pre fix tree (negative controls run at
// settlement, one file at a time) and passes with its fix in place.
//
// S67-1 is behavioral, against a local fake DOM in the pattern of
// tests/bundled-model-settings-active-poll.test.ts, extended with
// an isConnected flag the shared fakes do not carry. S67-5 is
// behavioral against a local fake DOM for the same reason: the
// shared tests/fake-dom closest() cannot read the comma joined id
// selector list hostOf builds. S67-2, S67-3 and S67-4's wiring half
// are source pins in the pattern of tests/autofill-sweep.test.ts:
// the MapLibre factory needs WebGL and a live style fetch, and the
// trip deletion commit and the capture mount live inside the App
// class, so the call sites are what can be pinned; the behavior
// each call site reaches is pinned by its own suite (the error
// log's record, saveTripBudget's removal in
// tests/budget-forecast-ui.test.ts, BrowserPhotoTextReader's
// available() in the photo text tests). S67-4's render half is
// behavioral on the pure captureSheetHtml().

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { BundledStatus } from '../src/services/bundled-model';
import type { BundledSettingsManager } from '../src/ui/bundled-model-settings';
import { wireBundledModelSettings } from '../src/ui/bundled-model-settings';
import { captureSheetHtml } from '../src/ui/capture';
import { attachCardMute } from '../src/ui/card-mute';
import { hiddenCards } from '../src/core/hidden-cards';

// ----------------------------------------------------------------
// S67-1: the bundled model settings poll self cancels when its
// container leaves the document.

class PollElement {
  innerHTML = '';
  isConnected = true;
  children: PollElement[] = [];

  querySelector(_selector: string): PollElement | null {
    return null;
  }
}

class PollRoot extends PollElement {
  container = new PollElement();

  override querySelector(selector: string): PollElement | null {
    if (selector === '#bundled-model-body') return this.container;
    return null;
  }
}

class PollManager implements BundledSettingsManager {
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

const tick = () => Promise.resolve();

async function ticks(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await tick();
}

describe('S67-1: the bundled model poll self cancels once its container leaves the document', () => {
  it('keeps polling while connected, then stops on the first tick after detach and never polls again', async () => {
    vi.useFakeTimers();
    try {
      const manager = new PollManager({ state: 'downloading', progress: 0.3, sizeBytes: null, error: null });
      const root = new PollRoot();
      wireBundledModelSettings(root as unknown as HTMLElement, manager);
      await ticks(3);
      expect(root.container.innerHTML).toContain('Downloading the model');

      // Still connected: the poll keeps observing the download.
      manager.statusCalls = 0;
      vi.advanceTimersByTime(500);
      await ticks(3);
      expect(manager.statusCalls).toBeGreaterThanOrEqual(1);

      // The Settings page is replaced: the container leaves the
      // document. The next tick must cancel the poll without even
      // asking for a status, and no later tick may run at all.
      root.container.isConnected = false;
      manager.statusCalls = 0;
      vi.advanceTimersByTime(500);
      await ticks(3);
      expect(manager.statusCalls).toBe(0);
      vi.advanceTimersByTime(5000);
      await ticks(3);
      expect(manager.statusCalls).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

// ----------------------------------------------------------------
// S67-2: the MapLibre error handler also records in the on device
// error log.

describe('S67-2: MapLibre map errors reach the on device error log', () => {
  const source = readFileSync('src/ui/day-map-maplibre.ts', 'utf8');

  it('imports getErrorLog from the error log service', () => {
    expect(source).toContain("import { getErrorLog } from '../services/error-log';");
  });

  it('the map error handler records beside the console.debug', () => {
    const at = source.indexOf("map.on('error'");
    expect(at).toBeGreaterThanOrEqual(0);
    const handler = source.slice(at, at + 600);
    expect(handler).toContain('console.debug');
    expect(handler).toContain("getErrorLog().record('error'");
    expect(handler).toContain('day map (MapLibre)');
  });
});

// ----------------------------------------------------------------
// S67-3: the trip deletion commit removes the trip's budget key.

describe("S67-3: the deletion commit removes the deleted trip's budget key", () => {
  const source = readFileSync('src/ui/app.ts', 'utf8');

  it('imports saveTripBudget from budget-forecast', () => {
    expect(source).toContain("import { budgetForecastCard, saveTripBudget } from './budget-forecast';");
  });

  it('removes the budget key inside the delete onCommit, after deleteTrip', () => {
    const at = source.indexOf('await this.repo.deleteTrip(this.vault, tripId);');
    expect(at).toBeGreaterThanOrEqual(0);
    const after = source.slice(at, at + 800);
    expect(after).toContain('saveTripBudget(tripId, null);');
  });
});

// ----------------------------------------------------------------
// S67-4: the photo control follows the extras pattern, hidden until
// a BrowserPhotoTextReader reports available.

describe('S67-4: the capture photo control is offered only when the device can read a photo', () => {
  it('captureSheetHtml renders the photo control hidden', () => {
    expect(captureSheetHtml()).toContain('<p class="capture-sheet__photo" hidden>');
  });

  it('openCapture reveals it only when a BrowserPhotoTextReader reports available', () => {
    const source = readFileSync('src/ui/app.ts', 'utf8');
    const at = source.indexOf('private openCapture(');
    expect(at).toBeGreaterThanOrEqual(0);
    const body = source.slice(at, at + 4000);
    const reveal = body.indexOf("querySelector('.capture-sheet__photo')");
    expect(reveal).toBeGreaterThanOrEqual(0);
    const wiring = body.slice(reveal, reveal + 400);
    expect(wiring).toContain('new BrowserPhotoTextReader().available()');
    expect(wiring).toContain('hidden = false');
  });
});

// ----------------------------------------------------------------
// S67-5: attachCardMute gains a keyboard path to the same hide
// confirmation.

type Listener = (e: unknown) => void;

class MuteElement {
  tagName: string;
  id = '';
  className = '';
  textContent = '';
  type = '';
  isContentEditable = false;
  children: MuteElement[] = [];
  parent: MuteElement | null = null;
  private listeners = new Map<string, Set<Listener>>();

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }

  get childElementCount(): number {
    return this.children.length;
  }

  setAttribute(_name: string, _value: string): void {}

  appendChild<T extends MuteElement>(child: T): T {
    child.parent = this;
    this.children.push(child);
    return child;
  }

  append(...nodes: MuteElement[]): void {
    for (const node of nodes) this.appendChild(node);
  }

  remove(): void {
    if (!this.parent) return;
    const at = this.parent.children.indexOf(this);
    if (at >= 0) this.parent.children.splice(at, 1);
    this.parent = null;
  }

  addEventListener(type: string, fn: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: Listener): void {
    this.listeners.get(type)?.delete(fn);
  }

  dispatch(type: string, event: unknown): void {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event);
  }

  click(): void {
    this.dispatch('click', { target: this });
  }

  focus(): void {}

  private matchesPart(part: string): boolean {
    const p = part.trim();
    if (p.startsWith('#')) return this.id === p.slice(1);
    if (p.startsWith('.')) return this.className.split(/\s+/).includes(p.slice(1));
    return this.tagName === p.toUpperCase();
  }

  closest(selector: string): MuteElement | null {
    let node: MuteElement | null = this;
    while (node) {
      if (selector.split(',').some((part) => node!.matchesPart(part))) return node;
      node = node.parent;
    }
    return null;
  }

  findByClass(cls: string): MuteElement | null {
    if (this.className.split(/\s+/).includes(cls)) return this;
    for (const child of this.children) {
      const found = child.findByClass(cls);
      if (found) return found;
    }
    return null;
  }

  findButton(text: string): MuteElement | null {
    if (this.tagName === 'BUTTON' && this.textContent === text) return this;
    for (const child of this.children) {
      const found = child.findButton(text);
      if (found) return found;
    }
    return null;
  }
}

describe('S67-5: hiding a Today card has a keyboard path to the same confirmation', () => {
  function setup() {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    const body = new MuteElement('body');
    (globalThis as { document?: unknown }).document = {
      createElement: (tag: string) => new MuteElement(tag),
      body,
      querySelector: (selector: string) =>
        selector === '.card-mute' ? body.findByClass('card-mute') : null,
    };
    const root = new MuteElement('div');
    const host = new MuteElement('section');
    host.id = 'today-weather-swap';
    const inner = new MuteElement('button');
    inner.textContent = 'Swap';
    host.appendChild(inner);
    root.appendChild(host);
    let rerenders = 0;
    const detach = attachCardMute(root as unknown as HTMLElement, () => {
      rerenders++;
    });
    return { body, root, host, inner, detach, rerenders: () => rerenders };
  }

  it('H with focus inside a hideable card opens the ask bar, and Hide it hides through the same confirmation', () => {
    const { body, root, inner, rerenders } = setup();
    root.dispatch('keydown', { key: 'h', target: inner, ctrlKey: false, metaKey: false, altKey: false });
    const bar = body.findByClass('card-mute');
    expect(bar).not.toBeNull();
    expect(bar!.findButton('Hide it')).not.toBeNull();
    bar!.findButton('Hide it')!.click();
    expect(hiddenCards()).toContain('today-weather-swap');
    expect(rerenders()).toBe(1);
    expect(body.findByClass('card-mute')).toBeNull();
  });

  it('typing h in a field inside the card, a modified H, and other keys open nothing', () => {
    const { body, root, host } = setup();
    const field = new MuteElement('input');
    host.appendChild(field);
    root.dispatch('keydown', { key: 'h', target: field, ctrlKey: false, metaKey: false, altKey: false });
    expect(body.findByClass('card-mute')).toBeNull();
    root.dispatch('keydown', { key: 'h', target: host, ctrlKey: true, metaKey: false, altKey: false });
    expect(body.findByClass('card-mute')).toBeNull();
    root.dispatch('keydown', { key: 'x', target: host, ctrlKey: false, metaKey: false, altKey: false });
    expect(body.findByClass('card-mute')).toBeNull();
  });
});
