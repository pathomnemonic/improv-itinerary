// @vitest-environment jsdom
//
// Tests for the teaching empty state demos (Leg 34).
// Each kind renders its demo, "Show me" plays and ends in the final
// state, the reduced motion path is tested, and no network or store
// call is made. Fictional sample data only.

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { DEMO_KINDS, DEMO_COPY, buildDemo, mountEmptyDemos } from '../src/ui/empty-demos';
import { emptyStateHtml, type EmptyKind } from '../src/ui/states';
import { COMPLETE_BEAT_MS } from '../src/ui/complete-motion';

function makeContainer(kind: EmptyKind): HTMLElement {
  const div = document.createElement('div');
  div.innerHTML = emptyStateHtml(kind, { href: '#/test' });
  return div.querySelector('.empty-state') as HTMLElement;
}

// Spy on fetch to prove no network calls
let fetchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'));
  vi.useFakeTimers();
});

afterEach(() => {
  fetchSpy.mockRestore();
  vi.useRealTimers();
});

describe('demo rendering', () => {
  it.each(DEMO_KINDS)('%s renders a demo element', (kind) => {
    const container = makeContainer(kind);
    const demo = buildDemo(kind, container);
    expect(demo).not.toBeNull();
    expect(demo!.classList.contains('empty-demo')).toBe(true);
    // Ghost elements are aria-hidden
    expect(demo!.getAttribute('aria-hidden')).toBe('true');
  });

  it('no-lessons returns null (no demo)', () => {
    const container = makeContainer('no-lessons');
    expect(buildDemo('no-lessons', container)).toBeNull();
  });
});

describe('no-trips demo', () => {
  it('renders a looping SVG that is not a control', () => {
    const container = makeContainer('no-trips');
    const demo = buildDemo('no-trips', container)!;
    container.appendChild(demo);
    expect(demo.querySelector('svg')).not.toBeNull();
    // The demo itself is aria-hidden and pressing it does nothing
    expect(demo.getAttribute('aria-hidden')).toBe('true');
    // No buttons in the trips demo (it is not a control)
    expect(demo.querySelectorAll('button').length).toBe(0);
  });
});

describe('empty-day demo', () => {
  it('has two ghost cards and a Show me button', () => {
    const container = makeContainer('empty-day');
    const demo = buildDemo('empty-day', container)!;
    container.appendChild(demo);
    const ghosts = demo.querySelectorAll('.empty-demo-day__ghost');
    expect(ghosts.length).toBe(2);
    const showMe = demo.querySelector('.empty-demo__show-me') as HTMLButtonElement;
    expect(showMe).not.toBeNull();
    expect(showMe.textContent).toBe(DEMO_COPY.showMe);
  });

  it('Show me plays and ends in the final state', () => {
    const container = makeContainer('empty-day');
    const demo = buildDemo('empty-day', container)!;
    container.appendChild(demo);
    const showMe = demo.querySelector('.empty-demo__show-me') as HTMLButtonElement;
    showMe.click();
    vi.advanceTimersByTime(500);
    // The sentence changes
    const body = container.querySelector('.empty-state__body');
    expect(body!.textContent).toBe(DEMO_COPY.emptyDayDone);
    // The solid card appears
    expect(demo.querySelector('.empty-demo-day__solid')).not.toBeNull();
    // The ghost bench is gone
    expect(demo.querySelector('.empty-demo-day__bench')).toBeNull();
  });

  it('click on a ghost card finishes the demo', () => {
    const container = makeContainer('empty-day');
    const demo = buildDemo('empty-day', container)!;
    container.appendChild(demo);
    const ghost = demo.querySelector('.empty-demo-day__ghost') as HTMLElement;
    ghost.click();
    const body = container.querySelector('.empty-state__body');
    expect(body!.textContent).toBe(DEMO_COPY.emptyDayDone);
  });

  it('keyboard Enter on a ghost card finishes the demo', () => {
    const container = makeContainer('empty-day');
    const demo = buildDemo('empty-day', container)!;
    container.appendChild(demo);
    const ghost = demo.querySelector('.empty-demo-day__ghost') as HTMLElement;
    ghost.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const body = container.querySelector('.empty-state__body');
    expect(body!.textContent).toBe(DEMO_COPY.emptyDayDone);
  });

  it('no network or store call', () => {
    const container = makeContainer('empty-day');
    const demo = buildDemo('empty-day', container)!;
    container.appendChild(demo);
    const showMe = demo.querySelector('.empty-demo__show-me') as HTMLButtonElement;
    showMe.click();
    vi.advanceTimersByTime(500);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('no-documents demo', () => {
  it('has a ghost pass card and a Show me button', () => {
    const container = makeContainer('no-documents');
    const demo = buildDemo('no-documents', container)!;
    container.appendChild(demo);
    expect(demo.querySelector('.empty-demo-docs__card')).not.toBeNull();
    const showMe = demo.querySelector('.empty-demo__show-me') as HTMLButtonElement;
    expect(showMe).not.toBeNull();
    expect(showMe.textContent).toBe(DEMO_COPY.showMe);
  });

  it('tapping the card flips it once and shows the sentence', () => {
    const container = makeContainer('no-documents');
    const demo = buildDemo('no-documents', container)!;
    container.appendChild(demo);
    const card = demo.querySelector('.empty-demo-docs__card') as HTMLElement;
    card.click();
    expect(card.classList.contains('empty-demo-docs__card--flipped')).toBe(true);
    const body = container.querySelector('.empty-state__body');
    expect(body!.textContent).toBe(DEMO_COPY.documentsFlipped);
    // Show me button is removed after flip
    expect(demo.querySelector('.empty-demo__show-me')).toBeNull();
  });

  it('tapping twice does not un-flip', () => {
    const container = makeContainer('no-documents');
    const demo = buildDemo('no-documents', container)!;
    container.appendChild(demo);
    const card = demo.querySelector('.empty-demo-docs__card') as HTMLElement;
    card.click();
    card.click();
    expect(card.classList.contains('empty-demo-docs__card--flipped')).toBe(true);
  });

  it('keyboard Enter flips the card', () => {
    const container = makeContainer('no-documents');
    const demo = buildDemo('no-documents', container)!;
    container.appendChild(demo);
    const card = demo.querySelector('.empty-demo-docs__card') as HTMLElement;
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(card.classList.contains('empty-demo-docs__card--flipped')).toBe(true);
  });

  it('Show me button flips the card', () => {
    const container = makeContainer('no-documents');
    const demo = buildDemo('no-documents', container)!;
    container.appendChild(demo);
    const showMe = demo.querySelector('.empty-demo__show-me') as HTMLButtonElement;
    showMe.click();
    const card = demo.querySelector('.empty-demo-docs__card') as HTMLElement;
    expect(card.classList.contains('empty-demo-docs__card--flipped')).toBe(true);
  });
});

describe('no-ideas demo', () => {
  it('has two ghost idea cards and a Show me button', () => {
    const container = makeContainer('no-ideas');
    const demo = buildDemo('no-ideas', container)!;
    container.appendChild(demo);
    const cards = demo.querySelectorAll('.empty-demo-ideas__card');
    expect(cards.length).toBe(2);
    expect(demo.querySelector('.empty-demo__show-me')).not.toBeNull();
  });

  it('clicking the first card shows it swiped', () => {
    const container = makeContainer('no-ideas');
    const demo = buildDemo('no-ideas', container)!;
    container.appendChild(demo);
    const card = demo.querySelector('.empty-demo-ideas__card') as HTMLElement;
    card.click();
    expect(card.classList.contains('empty-demo-ideas__card--swiped')).toBe(true);
  });

  it('keyboard ArrowRight swipes the card', () => {
    const container = makeContainer('no-ideas');
    const demo = buildDemo('no-ideas', container)!;
    container.appendChild(demo);
    const card = demo.querySelector('.empty-demo-ideas__card') as HTMLElement;
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(card.classList.contains('empty-demo-ideas__card--swiped')).toBe(true);
  });

  it('Show me plays and ends in the swiped state', () => {
    const container = makeContainer('no-ideas');
    const demo = buildDemo('no-ideas', container)!;
    container.appendChild(demo);
    const showMe = demo.querySelector('.empty-demo__show-me') as HTMLButtonElement;
    showMe.click();
    vi.advanceTimersByTime(500);
    const card = demo.querySelector('.empty-demo-ideas__card') as HTMLElement;
    expect(card.classList.contains('empty-demo-ideas__card--swiped')).toBe(true);
  });

  it('shows a ghost day target', () => {
    const container = makeContainer('no-ideas');
    const demo = buildDemo('no-ideas', container)!;
    container.appendChild(demo);
    expect(demo.querySelector('.empty-demo-ideas__ghost-day')).not.toBeNull();
  });
});

describe('no-tasks demo', () => {
  it('has a ghost check row with a circle', () => {
    const container = makeContainer('no-tasks');
    const demo = buildDemo('no-tasks', container)!;
    container.appendChild(demo);
    expect(demo.querySelector('.empty-demo-tasks__row')).not.toBeNull();
    expect(demo.querySelector('.empty-demo-tasks__circle')).not.toBeNull();
    expect(demo.querySelector('.empty-demo-tasks__label')!.textContent).toBe(
      'Book the airport shuttle',
    );
  });

  it('tapping the circle plays the completion sweep and shows the sentence', () => {
    const container = makeContainer('no-tasks');
    const demo = buildDemo('no-tasks', container)!;
    container.appendChild(demo);
    const circle = demo.querySelector('.empty-demo-tasks__circle') as HTMLButtonElement;
    circle.click();
    // The row gets the completing class (reused from complete-motion.ts)
    const row = demo.querySelector('.empty-demo-tasks__row') as HTMLElement;
    expect(row.classList.contains('row--completing')).toBe(true);
    // After the beat, it finishes
    vi.advanceTimersByTime(COMPLETE_BEAT_MS + 10);
    expect(row.classList.contains('empty-demo-tasks__row--done')).toBe(true);
    const body = container.querySelector('.empty-state__body');
    expect(body!.textContent).toBe(DEMO_COPY.tasksDone);
  });

  it('keyboard Enter on the circle completes the demo', () => {
    const container = makeContainer('no-tasks');
    const demo = buildDemo('no-tasks', container)!;
    container.appendChild(demo);
    const circle = demo.querySelector('.empty-demo-tasks__circle') as HTMLButtonElement;
    circle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    vi.advanceTimersByTime(COMPLETE_BEAT_MS + 10);
    const row = demo.querySelector('.empty-demo-tasks__row') as HTMLElement;
    expect(row.classList.contains('empty-demo-tasks__row--done')).toBe(true);
  });

  it('tapping twice does not replay', () => {
    const container = makeContainer('no-tasks');
    const demo = buildDemo('no-tasks', container)!;
    container.appendChild(demo);
    const circle = demo.querySelector('.empty-demo-tasks__circle') as HTMLButtonElement;
    circle.click();
    vi.advanceTimersByTime(COMPLETE_BEAT_MS + 10);
    circle.click();
    // Still done, no error
    const row = demo.querySelector('.empty-demo-tasks__row') as HTMLElement;
    expect(row.classList.contains('empty-demo-tasks__row--done')).toBe(true);
  });
});

describe('reduced motion', () => {
  // Settlement repair: jsdom does not implement window.matchMedia, so
  // the delivered vi.spyOn(window, 'matchMedia') had nothing to spy on
  // and its beforeEach threw. Stub the global instead; the mock body
  // and every assertion below are the delivered ones, unchanged.
  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          matches: query === '(prefers-reduced-motion: reduce)',
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          addListener: vi.fn(),
          removeListener: vi.fn(),
          onchange: null,
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('no-trips: shows final frame with static class', () => {
    const container = makeContainer('no-trips');
    const demo = buildDemo('no-trips', container)!;
    container.appendChild(demo);
    expect(demo.querySelector('.empty-demo-trips__svg--static')).not.toBeNull();
  });

  it('empty-day: shows final frame immediately', () => {
    const container = makeContainer('empty-day');
    const demo = buildDemo('empty-day', container)!;
    container.appendChild(demo);
    // No bench, solid card present
    expect(demo.querySelector('.empty-demo-day__bench')).toBeNull();
    expect(demo.querySelector('.empty-demo-day__solid')).not.toBeNull();
    const body = container.querySelector('.empty-state__body');
    expect(body!.textContent).toBe(DEMO_COPY.emptyDayDone);
  });

  it('no-documents: shows back face with no transition', () => {
    const container = makeContainer('no-documents');
    const demo = buildDemo('no-documents', container)!;
    container.appendChild(demo);
    const card = demo.querySelector('.empty-demo-docs__card') as HTMLElement;
    expect(card.classList.contains('empty-demo-docs__card--flipped')).toBe(true);
    expect(card.classList.contains('empty-demo-docs__card--static')).toBe(true);
    const body = container.querySelector('.empty-state__body');
    expect(body!.textContent).toBe(DEMO_COPY.documentsFlipped);
  });

  it('no-ideas: shows swiped state with static class', () => {
    const container = makeContainer('no-ideas');
    const demo = buildDemo('no-ideas', container)!;
    container.appendChild(demo);
    const card = demo.querySelector('.empty-demo-ideas__card') as HTMLElement;
    expect(card.classList.contains('empty-demo-ideas__card--swiped')).toBe(true);
    expect(card.classList.contains('empty-demo-ideas__card--static')).toBe(true);
  });

  it('no-tasks: shows completed state immediately', () => {
    const container = makeContainer('no-tasks');
    const demo = buildDemo('no-tasks', container)!;
    container.appendChild(demo);
    const row = demo.querySelector('.empty-demo-tasks__row') as HTMLElement;
    expect(row.classList.contains('empty-demo-tasks__row--done')).toBe(true);
    const body = container.querySelector('.empty-state__body');
    expect(body!.textContent).toBe(DEMO_COPY.tasksDone);
  });
});

describe('no network or store calls across all demos', () => {
  it.each(DEMO_KINDS)('%s makes no fetch call', (kind) => {
    const container = makeContainer(kind);
    const demo = buildDemo(kind, container)!;
    container.appendChild(demo);
    // Trigger the demo where possible
    const showMe = demo.querySelector('.empty-demo__show-me') as HTMLButtonElement | null;
    if (showMe) showMe.click();
    vi.advanceTimersByTime(1000);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('ghost elements are aria-hidden', () => {
  it.each(DEMO_KINDS)('%s demo wrapper has aria-hidden="true"', (kind) => {
    const container = makeContainer(kind);
    const demo = buildDemo(kind, container)!;
    expect(demo.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('copy rules', () => {
  it('demo sentences use plain words and no em dashes', () => {
    const sentences = [
      DEMO_COPY.emptyDayDone,
      DEMO_COPY.documentsFlipped,
      DEMO_COPY.tasksDone,
      DEMO_COPY.showMe,
    ];
    for (const s of sentences) {
      expect(s).not.toMatch(/[–—]/);
      expect(s.length).toBeGreaterThan(0);
    }
  });

  it('demo sentences are exactly as specified', () => {
    expect(DEMO_COPY.emptyDayDone).toBe("That's all it takes.");
    expect(DEMO_COPY.documentsFlipped).toBe('Your tickets will look like this.');
    expect(DEMO_COPY.tasksDone).toBe('Done feels like this.');
    expect(DEMO_COPY.showMe).toBe('Show me');
  });
});

describe('settlement gates: production mount path', () => {
  it('mountEmptyDemos mounts into the states the app renders through emptyStateHtml', () => {
    const root = document.createElement('div');
    root.innerHTML =
      emptyStateHtml('no-trips', { showAction: false }) +
      emptyStateHtml('no-tasks', { href: '#/test' });
    document.body.appendChild(root);
    mountEmptyDemos(root);
    expect(root.querySelectorAll('.empty-state--no-trips .empty-demo').length).toBe(1);
    expect(root.querySelectorAll('.empty-state--no-tasks .empty-demo').length).toBe(1);
    // Idempotent: a second mount adds nothing.
    mountEmptyDemos(root);
    expect(root.querySelectorAll('.empty-demo').length).toBe(2);
    root.remove();
  });

  it('mountEmptyDemos destroy removes the mounted demos', () => {
    const root = document.createElement('div');
    root.innerHTML = emptyStateHtml('no-trips', { showAction: false });
    const handle = mountEmptyDemos(root);
    expect(root.querySelectorAll('.empty-demo').length).toBe(1);
    handle.destroy();
    expect(root.querySelectorAll('.empty-demo').length).toBe(0);
  });
});

describe('settlement gates: reduced motion leaves no dead Show me button', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          matches: query === '(prefers-reduced-motion: reduce)',
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          addListener: vi.fn(),
          removeListener: vi.fn(),
          onchange: null,
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(DEMO_KINDS)('%s reduced motion demo contains no Show me button', (kind) => {
    const container = makeContainer(kind);
    const demo = buildDemo(kind, container)!;
    container.appendChild(demo);
    expect(demo.querySelector('.empty-demo__show-me')).toBeNull();
  });
});
