// UI iteration 14 (css fixes): amber badge contrast on
// .swap-deck__badge and .journey__branch-tag, safe area padding
// verification, and the fork deck's tonal separation with the
// deliberate gap between the pivot card's two action buttons.
// Contrast is measured with the app's own contrastRatio. All
// data fictional.
//
// The model's draft of this file also pinned the compact day
// header's nowrap and ellipsis behavior. Those three tests are
// deliberately absent: iteration 14 scope item 5 requires the
// sticky header to wrap or stack instead of clipping, so pinning
// the clipping behavior would fight the scoped fix. Item 5 did
// not land in the CSS build; only its bottom edge half (safe
// area) is pinned in the first half of this file.
//
// The remainder half (ui-iter14-remainder) closes item 5 with
// the wrap pins, and pins the receipt tightening remainder:
// strip deduplication, undo wrapper removal, chevron treatment.

import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { reflowDay } from '../src/core/reflow';
import { buildStayChangeReview } from '../src/core/change-review';
import {
  renderChangeReview,
  CHANGE_REVIEW_CHEVRON_DOWN,
} from '../src/ui/change-review';
import { contrastRatio } from '../src/ui/journey';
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

describe('amber badge contrast (flags item 2)', () => {
  // The amber ground is --amber: #e08e00. Dark text is --amber-ink: #4a3200.
  // The old treatment was --paper (#fff8f1) on amber, which is light on
  // medium and can fail AA depending on exact rendering. The Now chip
  // pattern uses dark text on amber, verified at AA by measurement.

  it('measures dark text on amber at AA or better', () => {
    // --amber-ink #4a3200 on --amber #e08e00
    const ratio = contrastRatio('#4a3200', '#e08e00');
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('measures the old light text on amber below AA to confirm the fix was needed', () => {
    // --paper #fff8f1 on --amber #e08e00
    const ratio = contrastRatio('#fff8f1', '#e08e00');
    expect(ratio).toBeLessThan(4.5);
  });

  it('pins dark text on .swap-deck__badge', () => {
    const badge = rule('.swap-deck__badge');
    expect(badge).toContain('color: var(--amber-ink)');
    expect(badge).toContain('background: var(--amber)');
    // Must not use the old light color
    expect(badge).not.toContain('color: var(--paper)');
  });

  it('pins dark text on .journey__branch-tag', () => {
    const tag = rule('.journey__branch-tag');
    expect(tag).toContain('color: var(--amber-ink)');
    expect(tag).toContain('background: var(--amber)');
    expect(tag).not.toContain('color: var(--paper)');
  });

  it('leaves the ts theme override on .journey__branch-tag unchanged (transparent on dark ground)', () => {
    const tsTag = rule('.journey--ts .journey__branch-tag');
    expect(tsTag).toContain('background: transparent');
    expect(tsTag).toContain('color: var(--amber-bright)');
  });
});

describe('frame 4 bottom edge: safe area', () => {
  it('the tab bar pads for the safe area inset', () => {
    const layout = css;
    expect(layout).toContain('.tab-bar');
    // The inset is carried by the links' bottom padding, exactly
    // once. (This test originally pinned a padding-bottom on the
    // nav itself; that second helping of the inset is the over-tall
    // bar bug fixed on fix/bottom-bar-layout, pinned in
    // tests/bottom-bar-layout.test.ts.)
    expect(rule('.tab-bar__link')).toContain(
      'padding: 10px 4px calc(10px + env(safe-area-inset-bottom))',
    );
    for (const bar of rules('.tab-bar')) {
      expect(bar).not.toContain('safe-area-inset-bottom');
    }
  });

  it('the tab bar spacer derives from the bar reserve', () => {
    const spacers = css.match(/\.tab-bar-spacer \{[^}]*\}/g) ?? [];
    expect(spacers.length).toBeGreaterThanOrEqual(1);
    for (const s of spacers) expect(s).toContain('height: var(--tab-bar-reserve)');
  });

  it('the tab bar reserve includes safe area inset', () => {
    expect(css).toContain(
      '--tab-bar-reserve: calc(58px + 20px + env(safe-area-inset-bottom, 0px) + 8px)',
    );
  });
});

describe('fork deck tonal separation', () => {
  it('the rear card (peek) takes a distinct warm paper step from the front face', () => {
    const peek = rule('.pivot-card__peek');
    const face = rule('.pivot-card__face');
    // The peek and face must have different backgrounds
    const peekBg = /background:\s*([^;]+);/.exec(peek);
    const faceBg = /background:\s*([^;]+);/.exec(face);
    expect(peekBg).not.toBeNull();
    expect(faceBg).not.toBeNull();
    expect(peekBg![1].trim()).not.toBe(faceBg![1].trim());
  });

  it('the front face takes the lightest paper tone', () => {
    const face = rule('.pivot-card__face');
    expect(face).toContain('background: var(--paper)');
  });

  it('the rear card takes a deeper warm paper tone', () => {
    const peek = rule('.pivot-card__peek');
    // Must be a warm paper tone, not white, not surface.
    // Iteration 16 (set Q finding 10): deepened with the paper
    // ladder, #f0e6d8 to #e9d8b6.
    expect(peek).toContain('background: #e9d8b6');
  });

  it('the pivot card actions have a deliberate gap between Choose and Preview', () => {
    const actions = rule('.pivot-card__actions');
    expect(actions).toContain('gap: 10px');
    expect(actions).toContain('display: flex');
    expect(actions).toContain('flex-wrap: wrap');
  });

  it('the tones stay in the paper family (warm, not white)', () => {
    // #e9d8b6 is a warm desaturated tone in the paper family
    // var(--paper) is #faeed9 since iteration 16, also warm
    // Neither is pure white #ffffff
    const peek = rule('.pivot-card__peek');
    expect(peek).not.toContain('background: #fff');
    expect(peek).not.toContain('background: white');
    const face = rule('.pivot-card__face');
    expect(face).not.toContain('background: #fff;');
    expect(face).not.toContain('background: white');
  });

  // Iteration 15, scope item 4 (set P finding 7): the front card's
  // border is strengthened so its edge reads without the shadow.
  // The border route is taken; the tone pin (background: var(--paper))
  // stands, no new hue family.
  it('the front face border is strengthened to 2.5px for separation from the field', () => {
    const face = rule('.pivot-card__face');
    expect(face).toContain('border: 2.5px solid var(--hairline-strong)');
  });
});

// --- Iteration 14 remainder ------------------------------------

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

function absorbedFixture(): Item[] {
  return [
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    item({
      id: 'train',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 750,
      endMin: 840,
      sortOrder: 2,
      booking: booking(),
    }),
  ];
}

function stayReviewAbsorbed() {
  const items = absorbedFixture();
  const stayed = items[0];
  const result = reflowDay(day, items, 30, 560, {
    ...opts,
    shiftFromMin: stayed.startMin ?? undefined,
  });
  const newEndMin = (stayed.endMin as number) + 30;
  return buildStayChangeReview({ item: stayed, extMin: 30, newEndMin, result, items });
}

// --- A. Sticky header wrap ---

describe('sticky header wrap (iteration 14, item A)', () => {
  it('the compact header uses flex-wrap: wrap, not overflow: hidden', () => {
    const compact = rule('.journey__dayhead.dayhead--compact,\n.day-list__dayhead.dayhead--compact');
    expect(compact).toContain('flex-wrap: wrap');
    expect(compact).not.toContain('overflow: hidden');
  });

  it('the compact title takes full width via flex-basis instead of clipping', () => {
    const main = rule(
      '.dayhead--compact .journey__dayhead-main,\n.dayhead--compact .day-list__dayhead-main',
    );
    expect(main).toContain('flex-basis: 100%');
    expect(main).not.toContain('white-space: nowrap');
    expect(main).not.toContain('overflow: hidden');
    expect(main).not.toContain('text-overflow: ellipsis');
  });
});

// --- B1. Strip deduplication ---
// Iteration 15, scope item 2d: the collapsed form is genuinely
// compact. The strip and seeRow move behind the disclosure; the
// collapsed receipt shows only status, one receipt line, the
// disclosure row, and the undo. The strip appears once, inside
// the disclosure's "What changed" step.

describe('strip deduplication (iteration 14, item B1; iteration 15 receipt tightening)', () => {
  it('the applied receipt shows the before/after strip exactly once, inside the disclosure', () => {
    installFakeDom();
    const review = stayReviewAbsorbed();
    expect(review.beforeAfter).toBeDefined();
    const el = renderChangeReview(review, {
      applied: true,
      onUndo: () => {},
    }) as unknown as FakeElement;
    // The strip appears once in the whole box.
    const strips = findAll(el, 'div').filter((d) =>
      d.className.includes('change-review__before-after'),
    );
    expect(strips).toHaveLength(1);
    // Iteration 15: the strip is inside the disclosure (behind the
    // fold), not above it. The collapsed form carries only the
    // status, one receipt line, the disclosure row, and the undo.
    const details = findAll(el, 'details');
    expect(details).toHaveLength(1);
    const stripsInDisclosure = findAll(details[0], 'div').filter((d) =>
      d.className.includes('change-review__before-after'),
    );
    expect(stripsInDisclosure).toHaveLength(1);
  });

  // Iteration 15, scope item 2b: the summary stands once. The
  // expanded "What changed" step carries only what the collapsed
  // form omits (strip, groups), never the summary verbatim.
  it('the summary text does not repeat inside the disclosure What changed step', () => {
    installFakeDom();
    const review = stayReviewAbsorbed();
    const el = renderChangeReview(review, {
      applied: true,
      onUndo: () => {},
    }) as unknown as FakeElement;
    const details = findAll(el, 'details')[0];
    // The summary element should not be inside the disclosure.
    const summariesInDetails = findAll(details, 'p').filter(
      (p) => p.className === 'change-review__summary',
    );
    expect(summariesInDetails).toHaveLength(0);
  });

  // Iteration 15, scope item 2d: the collapsed form is genuinely
  // compact — no strip, no seeRow above the fold.
  it('the collapsed form carries only status, receipt line, disclosure, and undo', () => {
    installFakeDom();
    const review = stayReviewAbsorbed();
    const el = renderChangeReview(review, {
      applied: true,
      onUndo: () => {},
      undoLabel: 'Undo stay longer',
      onSeeOnDay: () => {},
    }) as unknown as FakeElement;
    // The box's direct children (collapsed form) must not include
    // the strip or the seeRow.
    const directChildren = el.children as FakeElement[];
    const directStrips = directChildren.filter((c) =>
      c.className.includes('change-review__before-after'),
    );
    expect(directStrips).toHaveLength(0);
    const directSee = directChildren.filter((c) =>
      c.className.includes('change-review__see'),
    );
    expect(directSee).toHaveLength(0);
    // The seeRow lives inside the disclosure instead.
    const details = findAll(el, 'details')[0];
    const seeInDetails = findAll(details, 'p').filter((p) =>
      p.className.includes('change-review__see'),
    );
    expect(seeInDetails).toHaveLength(1);
  });

  // Iteration 15, scope item 2a: the ends row uses → not "to".
  it('every before/after row in the applied strip uses → as separator', () => {
    installFakeDom();
    const review = stayReviewAbsorbed();
    const el = renderChangeReview(review, {
      applied: true,
      onUndo: () => {},
    }) as unknown as FakeElement;
    const strips = findAll(el, 'div').filter((d) =>
      d.className.includes('change-review__before-after'),
    );
    expect(strips).toHaveLength(1);
    const rows = findAll(strips[0], 'li').map((li) => li.textContent);
    // Iteration 15 vocabulary: "Unscheduled time after it" replaces
    // "Open time after it"; all rows use →.
    expect(rows).toEqual([
      'Museum ends: 11:00 AM → 11:30 AM.',
      'Unscheduled time after it: 1 hour 30 minutes → 1 hour.',
    ]);
  });
});

// --- B2. Redundant undo wrapper ---

describe('undo wrapper removal (iteration 14, item B2)', () => {
  it('the undo button is the box direct child, no <p> wrapper', () => {
    installFakeDom();
    const onUndo = vi.fn();
    const el = renderChangeReview(stayReviewAbsorbed(), {
      applied: true,
      onUndo,
      undoLabel: 'Undo stay longer',
    }) as unknown as FakeElement;
    // No <p> wrapper with the old actions--sticky class.
    expect(
      findAll(el, 'p').filter((p) => p.className.includes('change-review__actions--sticky')),
    ).toHaveLength(0);
    // The button carries the sticky class directly.
    const buttons = findAll(el, 'button').filter((b) =>
      b.className.includes('change-review__undo--sticky'),
    );
    expect(buttons).toHaveLength(1);
    expect(buttons[0].className).toContain('btn-primary');
    expect(buttons[0].textContent).toBe('Undo stay longer');
    buttons[0].dispatch('click', {});
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('the CSS rule pins the button directly as sticky with the 44px floor', () => {
    const sticky = rule('.change-review__undo--sticky');
    expect(sticky).toContain('position: sticky');
    expect(sticky).toContain('bottom: calc(84px');
    expect(sticky).toContain('min-height: 44px');
  });
});

// --- B3. Chevron treatment ---

describe('chevron treatment (iteration 14, item B3)', () => {
  it('the chevron rule gives it larger size, spacing, and end alignment', () => {
    const chevron = rule('.change-review__chevron');
    expect(chevron).toContain('font-size');
    expect(chevron).toContain('margin-left: auto');
    expect(chevron).toContain('padding-left');
  });

  it('the renderer places the chevron span inside the disclosure summary', () => {
    installFakeDom();
    const review = stayReviewAbsorbed();
    const el = renderChangeReview(review, {
      applied: true,
      onUndo: () => {},
    }) as unknown as FakeElement;
    const summaryEls = findAll(el, 'summary');
    expect(summaryEls).toHaveLength(1);
    const chevrons = findAll(summaryEls[0], 'span').filter(
      (s) => s.className === 'change-review__chevron',
    );
    expect(chevrons).toHaveLength(1);
    expect(chevrons[0].textContent).toBe(CHANGE_REVIEW_CHEVRON_DOWN);
  });
});

// --- C. Sticky Undo clearance (iteration 15, scope item 3) ---

describe('sticky Undo clearance (iteration 15, set P finding 5)', () => {
  it('the applied review reserves bottom padding so the sticky undo never covers body text', () => {
    // Iteration 16 (set Q finding 4): the reserve belongs to the
    // expanded state only. The base rule is compact; the reserve
    // stands while the disclosure is open, which is the state
    // this clearance was judged in. The collapsed half of the
    // pin lives in tests/ui-iter16.test.ts.
    const reviewRule = rule('.change-review');
    expect(reviewRule).toContain('padding-bottom: 10px');
    const openRule = rule('.change-review:has(> .change-review__details[open])');
    expect(openRule).toContain('padding-bottom: 72px');
  });

  it('a proposal does not reserve the extra bottom padding', () => {
    const proposedRule = rule(".change-review[data-state='proposed']");
    expect(proposedRule).toContain('padding-bottom: 10px');
  });
});
