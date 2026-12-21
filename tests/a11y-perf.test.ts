// Accessibility and performance iteration 9: the three confirmed
// findings and their fixes, pinned so a later pass cannot quietly
// undo them.
//
// Finding 1 (contrast): the departure horizon's label and detail
// words sit on a fill whose color core/departure-horizon.ts
// interpolates. Measured with the app's own contrastRatio (the
// overdue fill hsl(0, 70%, 42%) is #b62020): the stylesheet's dark
// ink #1f1a2e measures 2.59 to 1 on the overdue fill (the detail,
// at its stylesheet opacity of 0.75, blends to 2.22 to 1), and the
// hot detail blends to 3.37 to 1 at the interpolation endpoint.
// All three fail the WCAG AA 4.5 to 1 floor for caption size text.
//
// Finding 2 (reduced motion): three scrollIntoView calls in
// ui/app.ts passed behavior 'smooth' literally. A JavaScript
// behavior overrides the stylesheet's scroll-behavior, so the
// stylesheet's prefers-reduced-motion block never reached them.
//
// Finding 3 (cold start weight): ui/app.ts statically imported
// the demo fixture and its writer, so both rode the startup entry
// chunk though only the load-fixture tap ever calls them.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../src/ui/journey';
import { mount } from '../src/ui/departure-horizon';
import { preferredScrollBehavior } from '../src/ui/app';
import { FakeElement, installFakeDocument } from './fake-dom';

const appSource = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');

// Start 10:00, travel 20, cushion 10: the leave by is 9:30 (570).
const BASE = {
  targetTitle: 'Harbor tour',
  startMin: 600,
  travelMin: 20,
  bufferMin: 10,
};

function mountHorizon(nowMin: number) {
  installFakeDocument();
  const container = new FakeElement('div');
  const handle = mount(container as unknown as HTMLElement, { ...BASE, nowMin });
  const root = container.children[0] as unknown as FakeElement;
  const fill = root.children[0] as unknown as FakeElement;
  const label = fill.children[0] as unknown as FakeElement;
  const detail = fill.children[1] as unknown as FakeElement;
  return { handle, root, label, detail };
}

describe('finding 1: horizon text on the overdue fill', () => {
  it('records the measured failure and the passing replacement', () => {
    // hsl(0, 70%, 42%) rounded to hex is #b62020.
    expect(contrastRatio('#1f1a2e', '#b62020')).toBeLessThan(4.5);
    expect(contrastRatio('#ffffff', '#b62020')).toBeGreaterThanOrEqual(4.5);
  });

  it('renders the overdue words in white at full opacity', () => {
    const { handle, root, label, detail } = mountHorizon(580);
    expect(root.dataset.phase).toBe('overdue');
    const labelStyle = label.style as unknown as Record<string, string>;
    const detailStyle = detail.style as unknown as Record<string, string>;
    expect(labelStyle.color).toBe('#ffffff');
    expect(detailStyle.color).toBe('#ffffff');
    expect(detailStyle.opacity).toBe('1');
    handle.destroy();
  });

  it('renders the hot detail at full opacity and leaves the label ink alone', () => {
    const { handle, root, label, detail } = mountHorizon(560);
    expect(root.dataset.phase).toBe('hot');
    const labelStyle = label.style as unknown as Record<string, string>;
    const detailStyle = detail.style as unknown as Record<string, string>;
    expect(detailStyle.opacity).toBe('1');
    expect(labelStyle.color).toBe('');
    expect(detailStyle.color).toBe('');
    handle.destroy();
  });

  it('leaves cool phases exactly as styled, and restores them after overdue', () => {
    const { handle, root, label, detail } = mountHorizon(500);
    expect(root.dataset.phase).toBe('cool');
    const labelStyle = label.style as unknown as Record<string, string>;
    const detailStyle = detail.style as unknown as Record<string, string>;
    expect(labelStyle.color).toBe('');
    expect(detailStyle.opacity).toBe('');
    handle.update({ ...BASE, nowMin: 580 });
    expect(root.dataset.phase).toBe('overdue');
    expect(labelStyle.color).toBe('#ffffff');
    handle.update({ ...BASE, nowMin: 500 });
    expect(root.dataset.phase).toBe('cool');
    expect(labelStyle.color).toBe('');
    expect(detailStyle.color).toBe('');
    expect(detailStyle.opacity).toBe('');
    handle.destroy();
  });
});

describe('finding 2: programmatic scrolls respect reduced motion', () => {
  it('chooses instant scrolling when the system asks for reduced motion', () => {
    const g = globalThis as { matchMedia?: unknown };
    const original = g.matchMedia;
    try {
      g.matchMedia = (q: string) => ({ matches: q.includes('prefers-reduced-motion') });
      expect(preferredScrollBehavior()).toBe('auto');
      g.matchMedia = () => ({ matches: false });
      expect(preferredScrollBehavior()).toBe('smooth');
      g.matchMedia = undefined;
      expect(preferredScrollBehavior()).toBe('smooth');
    } finally {
      g.matchMedia = original;
    }
  });

  it('leaves no literal smooth behavior in the app shell', () => {
    expect(appSource).not.toContain("behavior: 'smooth'");
    const uses = appSource.split('scrollIntoView({ behavior: preferredScrollBehavior() })');
    // Six sanctioned scrolls: the render tail's day scroll and its
    // country focus (the country pin's deep link), a day reveal, the
    // companions card scroll, the today decks scroll, and the search
    // result's item scroll (MN3 C6).
    expect(uses.length - 1).toBe(6);
  });
});

describe('finding 3: the demo fixture is not on the startup path', () => {
  it('loads the fixture and its writer dynamically, on the tap only', () => {
    expect(appSource).not.toContain("from '../data/fixture-demo'");
    expect(appSource).not.toContain("from '../data/import-fixture'");
    expect(appSource).toContain("import('../data/fixture-demo')");
    expect(appSource).toContain("import('../data/import-fixture')");
  });
});
