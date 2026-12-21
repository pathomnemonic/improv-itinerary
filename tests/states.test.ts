import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_COPY,
  OFFLINE_COPY,
  emptyArt,
  emptyStateHtml,
  isOffline,
  mountOfflineChip,
  offlineChipHtml,
  paintFirstSkeleton,
  skeletonHtml,
  skeletonRowsForRoute,
  type EmptyKind,
  type OfflineHost,
} from '../src/ui/states';
import { applyTint, readGrounds } from '../src/ui/trip-tint-mount';

const KINDS = Object.keys(EMPTY_COPY) as EmptyKind[];
const css = readFileSync('src/style.css', 'utf8');

describe('copy', () => {
  it('uses plain words and no em or en dashes', () => {
    const all = [
      ...KINDS.flatMap((k) => [EMPTY_COPY[k].title, EMPTY_COPY[k].body, EMPTY_COPY[k].action]),
      OFFLINE_COPY.label,
      OFFLINE_COPY.detail,
    ];
    for (const t of all) {
      expect(t).not.toMatch(/[–—]/);
      expect(t.length).toBeGreaterThan(3);
    }
  });
});

describe('skeleton', () => {
  it('announces one loading status and hides the placeholder rows', () => {
    const html = skeletonHtml({ rows: 3 });
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html.match(/skeleton__row/g)).toHaveLength(3);
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(3);
  });
  it('clamps the row count', () => {
    expect(skeletonHtml({ rows: 0 }).match(/skeleton__row/g)).toHaveLength(1);
    expect(skeletonHtml({ rows: 99 }).match(/skeleton__row/g)).toHaveLength(8);
  });
  it('switches the shimmer off under reduced motion', () => {
    const block = css.slice(css.indexOf('.skeleton__bar--short'));
    expect(block).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.skeleton__bar\s*\{\s*animation: none/);
  });
  it('picks skeleton rows only for Today, Plan and Kit', () => {
    expect(skeletonRowsForRoute(['trip', 'a', 'today'])).toBeGreaterThan(0);
    expect(skeletonRowsForRoute(['trip', 'a'])).toBeGreaterThan(0);
    expect(skeletonRowsForRoute(['trip', 'a', 'kit'])).toBeGreaterThan(0);
    expect(skeletonRowsForRoute(['trip', 'a', 'vault'])).toBe(0);
    expect(skeletonRowsForRoute([])).toBe(0);
  });
  it('paints only on an empty root', () => {
    const empty = { childElementCount: 0, innerHTML: '' };
    expect(paintFirstSkeleton(empty, ['trip', 'a', 'today'])).toBe(true);
    expect(empty.innerHTML).toContain('skeleton');
    const full = { childElementCount: 2, innerHTML: 'x' };
    expect(paintFirstSkeleton(full, ['trip', 'a', 'today'])).toBe(false);
    expect(full.innerHTML).toBe('x');
  });
});

describe('empty states', () => {
  it.each(KINDS)('%s has art, a title, a sentence and exactly one action', (kind) => {
    const html = emptyStateHtml(kind, { href: '#/somewhere' });
    expect(html).toContain('<svg');
    expect(html).toContain('empty-state__title');
    expect(html).toContain('empty-state__body');
    expect(html.match(/empty-state__action/g)).toHaveLength(1);
    expect(html).toContain('href="#/somewhere"');
    expect(html).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i);
  });
  it('draws a button for data-action and nothing when no action is given', () => {
    expect(emptyStateHtml('no-trips', { action: 'new-trip-open' })).toContain('data-action="new-trip-open"');
    expect(emptyStateHtml('no-trips')).not.toContain('empty-state__action');
    expect(emptyStateHtml('no-trips', { href: '#/x', showAction: false })).not.toContain('<a ');
  });
  it('escapes overridden labels', () => {
    expect(emptyStateHtml('no-tasks', { href: '#/x', actionLabel: '<b>' })).not.toContain('<b>');
  });
  it('art is decorative svg only', () => {
    for (const k of KINDS) expect(emptyArt(k)).toContain('aria-hidden="true"');
  });
  it('the art is a button that names its practice, with a polite line for the answer', () => {
    for (const k of KINDS) {
      const html = emptyArt(k);
      expect(html).toContain('<button type="button" class="es-art-btn"');
      expect(html).toContain('aria-label="Try it:');
      expect(html).toContain('role="status" hidden');
    }
  });
  it('keeps the vault copy the vault tests expect', () => {
    expect(EMPTY_COPY['no-documents'].title).toBe('No documents yet');
  });
});

describe('offline chip', () => {
  it('is a status, not an alert', () => {
    const html = offlineChipHtml();
    expect(html).toContain('role="status"');
    expect(html).not.toContain('role="alert"');
    expect(html).toContain('Offline');
  });
  it('treats unknown connectivity as online', () => {
    expect(isOffline(undefined)).toBe(false);
    expect(isOffline({})).toBe(false);
    expect(isOffline({ onLine: true })).toBe(false);
    expect(isOffline({ onLine: false })).toBe(true);
  });
  it('shows and hides with the connection and cleans up', () => {
    let chip = false;
    const listeners = new Map<string, () => void>();
    const nav = { onLine: false };
    const host: OfflineHost = {
      navigator: nav,
      document: {
        body: {
          insertAdjacentHTML: () => {
            chip = true;
          },
          querySelector: () =>
            chip
              ? {
                  remove: () => {
                    chip = false;
                  },
                }
              : null,
        },
      },
      addEventListener: (t, fn) => void listeners.set(t, fn),
      removeEventListener: (t) => void listeners.delete(t),
    };
    const m = mountOfflineChip(host);
    expect(chip).toBe(true);
    nav.onLine = true;
    listeners.get('online')!();
    expect(chip).toBe(false);
    nav.onLine = false;
    listeners.get('offline')!();
    expect(chip).toBe(true);
    m.destroy();
    expect(chip).toBe(false);
    expect(listeners.size).toBe(0);
  });
});

describe('tint stylesheet wiring', () => {
  it('uses tokens and the tint with fallbacks, never a new hex color in the added rules', () => {
    const from = css.indexOf('/* ---------- Trip identity tint');
    const to = css.indexOf('/* ---------- Ticket wallet (stack of passes');
    const added = css.slice(from, to > from ? to : undefined);
    expect(added).toContain('var(--trip-accent');
    expect(added).toContain('var(--trip-accent-soft');
    const noComments = added.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(noComments).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('tint mount helpers', () => {
  it('reads the palette grounds and skips empty ones', () => {
    const vars: Record<string, string> = { '--paper': ' #0e323d ', '--surface': '#123a46' };
    expect(readGrounds((n) => vars[n] ?? '')).toEqual(['#0e323d', '#123a46']);
  });
  it('sets both properties on a style target', () => {
    const set: Record<string, string> = {};
    applyTint({ setProperty: (k, v) => void (set[k] = v), removeProperty: () => '' }, 'trip-x', [
      '#0e323d',
    ]);
    expect(set['--trip-accent']).toMatch(/^#[0-9a-f]{6}$/);
    expect(set['--trip-accent-soft']).toMatch(/^#[0-9a-f]{6}$/);
  });
});
