// UI iteration 12 (set M judging): the applied change review as
// a receipt with the full explanation behind one disclosure,
// the day view toggle's contrast and 44px floor, the FIXED
// badge's dark ground treatment, the swap deck heading's bright
// amber on teal, the sticky collapsing day header, the fork
// deck's fully readable rear card name, and the tab bar spacer
// derived from the bar's own height. Contrast is measured with
// the app's own contrastRatio, the way the a11y iteration
// pinned its pairs. All data fictional.
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { reflowDay } from '../src/core/reflow';
import { buildStayChangeReview } from '../src/core/change-review';
import {
  CHANGE_REVIEW_DETAILS_LABEL,
  changeReviewSummaryLines,
  renderChangeReview,
} from '../src/ui/change-review';
import { contrastRatio } from '../src/ui/journey';
import { DAYHEAD_COMPACT_CLASS, registerDayHead } from '../src/ui/day-head';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp('(?:^|\\n)' + escaped + ' \\{([^}]*)\\}'));
  expect(m, 'rule for ' + selector).not.toBeNull();
  return (m as RegExpMatchArray)[1];
}

function rules(selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return Array.from(css.matchAll(new RegExp('(?:^|\\n)' + escaped + ' \\{([^}]*)\\}', 'g'))).map(
    (m) => m[1],
  );
}

describe('the day view toggle (claims 1 and 2)', () => {
  it('measures the old tinted active state at the judged 1.06 to 1', () => {
    // Amber soft #ffd9a0 on the 22 percent amber tint composited
    // over paper deep #f6eee6, which is #f8e2c4.
    expect(contrastRatio('#ffd9a0', '#f8e2c4')).toBeCloseTo(1.06, 1);
    expect(contrastRatio('#ffd9a0', '#f8e2c4')).toBeLessThan(4.5);
  });

  it('measures the solid amber active state at 9.96 to 1', () => {
    expect(contrastRatio('#241a08', '#ffb84d')).toBeCloseTo(9.96, 1);
    expect(contrastRatio('#241a08', '#ffb84d')).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the inactive segment at its passing 5.23 to 1', () => {
    expect(contrastRatio('#6b6252', '#f6eee6')).toBeCloseTo(5.23, 1);
  });

  it('pins the solid fill in the final override and the 44px floor on both button rules', () => {
    const active = rule('.day-view__toggle-btn--active');
    expect(active).toContain('background: var(--amber-bright)');
    expect(active).toContain('color: #241a08');
    expect(css).not.toContain('background: rgba(255, 184, 77, 0.22)');
    // The hover guard: the global button:hover rule outranks a
    // single class, so the treatment repeats at doubled
    // specificity and the selected state survives a hover.
    const guard = rule('.day-view__toggle-btn.day-view__toggle-btn--active');
    expect(guard).toContain('background: var(--amber-bright)');
    expect(guard).toContain('color: #241a08');
    const buttons = css.match(/\.day-view__toggle-btn \{[^}]*\}/g) ?? [];
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    for (const b of buttons) expect(b).toContain('min-height: 44px');
  });
});

describe('the FIXED badge on dark grounds (claim 3)', () => {
  it('measures leaf strong under the floor on teal and passing on cream', () => {
    expect(contrastRatio('#2a7030', '#0b2831')).toBeCloseTo(2.54, 1);
    expect(contrastRatio('#2a7030', '#0b2831')).toBeLessThan(4.5);
    expect(contrastRatio('#2a7030', '#f7efdb')).toBeCloseTo(5.3, 1);
  });

  it('measures the brighter leaf clear of the floor on both teal grounds', () => {
    expect(contrastRatio('#7fb069', '#0b2831')).toBeCloseTo(6.11, 1);
    expect(contrastRatio('#7fb069', '#0e323d')).toBeCloseTo(5.39, 1);
    expect(contrastRatio('#7fb069', '#0e323d')).toBeGreaterThanOrEqual(4.5);
  });

  it('pins the dark ground rule and leaves the cream base rule standing', () => {
    expect(css).toContain('.journey--ts .journey__connector .fixed-badge');
    expect(css).toContain('.day-list .fixed-badge');
    const dark = css.match(
      /\.journey--ts \.journey__connector \.fixed-badge,\s*\.day-list \.fixed-badge \{([^}]*)\}/,
    );
    expect(dark?.[1]).toContain('color: var(--leaf) !important');
    expect(rule('.fixed-badge')).toContain('color: var(--leaf-strong) !important');
  });
});

describe('the swap deck heading (claim 4)', () => {
  it('measures amber dark at 3.26 to 1 on teal deep and amber bright at 8.97', () => {
    expect(contrastRatio('#9a6a00', '#0b2831')).toBeCloseTo(3.26, 1);
    expect(contrastRatio('#9a6a00', '#0b2831')).toBeLessThan(4.5);
    expect(contrastRatio('#ffb84d', '#0b2831')).toBeCloseTo(8.97, 1);
    expect(contrastRatio('#ffb84d', '#0e323d')).toBeGreaterThanOrEqual(4.5);
  });

  it('pins the bright treatment inside the Today shell only', () => {
    expect(rule('.today-shell .swap-deck__heading')).toContain('color: var(--amber-bright)');
    expect(rule('.swap-deck__heading')).toContain('color: var(--amber-dark)');
  });
});

describe('the fork and swap deck rear names (claim 9)', () => {
  it('lets the swap peek wrap instead of clipping with an ellipsis', () => {
    const peek = rule('.swap-deck__peek');
    expect(peek).not.toContain('text-overflow: ellipsis');
    expect(peek).not.toContain('white-space: nowrap');
    expect(peek).toContain('height: 58px');
    // The band of the near peek visible below the front card
    // (stack padding minus the peek's bottom offset) must fit
    // the two wrapped lines: 76 minus 26 is 50px.
    expect(rule('.swap-deck__stack')).toContain('padding-bottom: 76px');
    expect(rule('.swap-deck__peek:has(+ .swap-deck__card)')).toContain('bottom: 26px');
  });

  it('raises the previous-card peek fully above the front card', () => {
    const back = rule('.swap-deck__peek--back');
    expect(back).toContain('top: -58px');
    expect(back).toContain('height: 58px');
    expect(back).toContain('align-items: flex-start');
    expect(back).toContain('padding-top: 8px');
    // The forward peek keeps the iteration 12 two-line band intact.
    expect(rule('.swap-deck__stack')).toContain('padding-bottom: 76px');
    expect(rule('.swap-deck__peek:has(+ .swap-deck__card)')).toContain('bottom: 26px');
  });

  it('reserves the back peek clearance above the stack only when it renders', () => {
    // Iteration 18 (set S item A): the raised back peek paints
    // 58px above the stack, over the deck heading. When the back
    // peek renders, the stack's top margin grows to the strip's
    // full height, so the heading above it reads in full.
    expect(rule('.swap-deck:has(.swap-deck__peek--back) .swap-deck__stack')).toContain(
      'margin-top: 58px',
    );
    // A deck with no back peek keeps the base margin, no dead space.
    expect(rule('.swap-deck__stack')).toContain('margin-top: 14px');
  });

  it('collapses the bottom reserve without forward peeks and keeps the back peek flat', () => {
    const noForwardPeek = rule(
      '.swap-deck__stack:not(:has(.swap-deck__peek:not(.swap-deck__peek--back)))',
    );
    expect(noForwardPeek).toContain('padding-bottom: 8px');

    const flatBack = rule('.swap-deck .swap-deck__peek.swap-deck__peek--back');
    expect(flatBack).toContain('transform: none');
  });

  it('keeps the pivot peek label a wrapping block', () => {
    const source = readFileSync(new URL('../src/ui/pivot-card.ts', import.meta.url), 'utf8');
    expect(source).toContain('pivot-card__peek-label');
    expect(rule('.pivot-card__peek-label')).toContain('display: block');
  });
});

describe('the tab bar spacer (claim 11)', () => {
  it('derives the reserve from the bar math and points both spacer rules at it', () => {
    expect(css).toContain(
      '--tab-bar-reserve: calc(58px + 20px + env(safe-area-inset-bottom, 0px) + 8px)',
    );
    const spacers = css.match(/\.tab-bar-spacer \{[^}]*\}/g) ?? [];
    expect(spacers).toHaveLength(2);
    for (const s of spacers) expect(s).toContain('height: var(--tab-bar-reserve)');
    // The link the reserve is derived from keeps its own numbers.
    expect(rule('.tab-bar__link')).toContain('min-height: 58px');
  });
});

describe('the sticky collapsing day header (claim 7)', () => {
  it('pins the sticky position, the shell clearance, and the wrapping compact row', () => {
    const head = rule('.today-shell .journey__dayhead,\n.journey--ts .journey__dayhead');
    expect(head).toContain('position: sticky');
    expect(head).toContain('top: var(--quickbar-clearance)');
    // The list head carries several rules; the iteration 12 one
    // makes it sticky at 8px outside the shell.
    const listHeads = rules('.day-list__dayhead');
    expect(listHeads.some((b) => b.includes('position: sticky') && b.includes('top: 8px'))).toBe(true);
    expect(rule('.today-shell .day-list__dayhead')).toContain('top: var(--quickbar-clearance)');
    const compact = rule('.journey__dayhead.dayhead--compact,\n.day-list__dayhead.dayhead--compact');
    expect(compact).toContain('display: flex');
    // Iteration 14: the compact header wraps instead of clipping.
    expect(compact).toContain('flex-wrap: wrap');
    expect(compact).not.toContain('overflow: hidden');
    const main = rule(
      '.dayhead--compact .journey__dayhead-main,\n.dayhead--compact .day-list__dayhead-main',
    );
    expect(main).toContain('font-size: var(--type-caption)');
    // Iteration 14: the title takes its own line at full width
    // instead of being ellipsized.
    expect(main).toContain('flex-basis: 100%');
    expect(main).not.toContain('white-space: nowrap');
    expect(main).not.toContain('overflow: hidden');
    expect(main).not.toContain('text-overflow: ellipsis');
  });

  it('registers without a window and names the compact class', () => {
    expect(DAYHEAD_COMPACT_CLASS).toBe('dayhead--compact');
    expect(() => registerDayHead(new FakeElement('header') as unknown as HTMLElement)).not.toThrow();
  });
});

// The applied receipt (claim 5), at renderer level. The fixture
// mirrors the change review presentation tests: one stay longer
// candidate, anchors that move, one bench idea that leaves, one
// fixed evening train.
function installFakeDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };
const opts = { atISO: '2027-05-10T08:00:00.000Z', makeId: (p: string) => p + '_x' };

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...over,
  };
}

function booking(over: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'transport', provider: 'Sample Rail', reference: 'SAMPLE-1', address: '', cutoffs: [], ...over };
}

function stayReview() {
  const items: Item[] = [
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    item({ id: 'market', kind: 'anchor', title: 'Harbor Market', startMin: 690, endMin: 750, sortOrder: 2 }),
    item({ id: 'garden', kind: 'anchor', title: 'Hill Garden', startMin: 780, endMin: 840, sortOrder: 3 }),
    item({ id: 'cafe', kind: 'bench', title: 'Cafe Alba', durationMin: 300, sortOrder: 4 }),
    item({
      id: 'train',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 1140,
      endMin: 1230,
      sortOrder: 5,
      booking: booking(),
    }),
  ];
  const result = reflowDay(day, items, 30, 600, opts);
  return buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
}

describe('the applied receipt (claim 5)', () => {
  it('shows the state, one bold line, and the strip above the disclosure', () => {
    installFakeDom();
    const review = stayReview();
    const el = renderChangeReview(review, {
      applied: true,
      onUndo: () => {},
      undoLabel: 'Undo stay longer',
    }) as unknown as FakeElement;
    const classes = (el.children as FakeElement[]).map((c) => c.className);
    expect(classes[0]).toBe('change-review__state');
    expect(classes[1]).toBe('change-review__receipt');
    const detailsAt = classes.indexOf('change-review__details');
    expect(detailsAt).toBeGreaterThan(1);
    // The before and after strip, when the core supplies one,
    // sits between the receipt line and the disclosure.
    const stripAt = classes.findIndex((c) => c.includes('change-review__before-after'));
    if (stripAt >= 0) expect(stripAt).toBeLessThan(detailsAt);
    // Iteration 14: the undo button is the last child directly,
    // carrying change-review__undo--sticky (no <p> wrapper).
    expect(classes[classes.length - 1]).toContain('change-review__undo--sticky');
    const receipt = findAll(el, 'p').find((p) => p.className === 'change-review__receipt');
    expect(receipt?.textContent).toBe(changeReviewSummaryLines(review.summaryLine)[0]);
    expect(receipt?.textContent).toContain('Stay longer at Museum');
  });

  it('keeps every fact word for word, none deleted: the summary head stands as the receipt line, the rest inside the disclosure', () => {
    installFakeDom();
    const review = stayReview();
    const el = renderChangeReview(review, { applied: true, onUndo: () => {} }) as unknown as FakeElement;
    const details = findAll(el, 'details');
    expect(details).toHaveLength(1);
    expect(details[0].className).toBe('change-review__details');
    const summaryEl = findAll(details[0], 'summary');
    expect(summaryEl).toHaveLength(1);
    // Iteration 13: the label stands in its own span beside the
    // disclosure chevron; the label words are unchanged.
    const labelSpan = findAll(summaryEl[0], 'span').find(
      (s) => s.className === 'change-review__disclosure-text',
    );
    expect(labelSpan?.textContent).toBe(CHANGE_REVIEW_DETAILS_LABEL);
    expect(CHANGE_REVIEW_DETAILS_LABEL).toBe('How the plan changed');
    // Iteration 15: the summary element no longer stands inside
    // the disclosure. Its head statement stands once as the
    // receipt line above the fold, exactly the engine's words;
    // the disclosure carries only what the collapsed form omits.
    const summary = findAll(details[0], 'p').find((p) => p.className === 'change-review__summary');
    expect(summary).toBeUndefined();
    const receipt = findAll(el, 'p').find((p) => p.className === 'change-review__receipt');
    expect(receipt?.textContent).toBe(changeReviewSummaryLines(review.summaryLine)[0]);
    // Trigger and protected lines stand inside too, when present.
    if (review.triggerLine !== null) {
      const trigger = findAll(details[0], 'p').find((p) => p.className === 'change-review__trigger');
      expect(trigger?.textContent).toBe(review.triggerLine);
    }
    if (review.protectedLine !== null) {
      const prot = findAll(details[0], 'p').find((p) => p.className === 'change-review__protected');
      expect(prot?.textContent).toBe(review.protectedLine);
    }
    // The groups stand inside: the removal row and its reason.
    const removal = findAll(details[0], 'li').filter((li) =>
      li.textContent.includes('Cafe Alba leaves'),
    );
    expect(removal).toHaveLength(1);
    // Iteration 15: no summary paragraph stands anywhere in the
    // applied box; the receipt line above the fold carries its
    // head statement, and nothing else of it is duplicated.
    expect(
      findAll(el, 'p').filter((p) => p.className === 'change-review__summary'),
    ).toHaveLength(0);
  });

  it('leaves the proposal in its flat layout, no receipt, no disclosure', () => {
    installFakeDom();
    const review = stayReview();
    const el = renderChangeReview(review, {
      onApply: () => {},
      onCancel: () => {},
    }) as unknown as FakeElement;
    expect(findAll(el, 'details')).toHaveLength(0);
    expect(
      findAll(el, 'p').filter((p) => p.className === 'change-review__receipt'),
    ).toHaveLength(0);
    const summary = findAll(el, 'p').find((p) => p.className === 'change-review__summary');
    expect(summary?.textContent).toBe(review.summaryLine);
    expect(findAll(el, 'button').map((b) => b.textContent)).toEqual(['Apply', 'Cancel']);
  });

  it('keeps exactly one undo in the applied receipt', () => {
    installFakeDom();
    const onUndo = vi.fn();
    const el = renderChangeReview(stayReview(), {
      applied: true,
      onUndo,
      undoLabel: 'Undo stay longer',
    }) as unknown as FakeElement;
    const buttons = findAll(el, 'button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe('Undo stay longer');
  });
});
