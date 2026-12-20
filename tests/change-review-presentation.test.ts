// Change review presentation (iteration 7 leg A): removals carry
// a badge in the row itself, and the applied review's undo lives
// in a sticky action row inside the box, so it stays reachable
// however tall the review grows. Presentation only: the review
// data and every line of copy come from the existing builders.
// All data fictional.
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { reflowDay } from '../src/core/reflow';
import { buildStayChangeReview } from '../src/core/change-review';
import {
  CHANGE_REVIEW_REMOVAL_BADGE,
  changeReviewSummaryLines,
  renderChangeReview,
} from '../src/ui/change-review';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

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

// The stay fixture from the change review tests: one stay longer
// candidate, two anchors that move, one bench idea that leaves,
// one fixed evening train. The bench idea runs five hours, longer
// than any free stretch the shifted day leaves, so it genuinely
// no longer fits and drops under the fit gate (landing fix,
// 2026-11-30: this fixture predated the gate and used 45 minutes,
// which now rightly stays on the plan).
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

describe('removal rows', () => {
  it('carry the badge in the row, with the line and reason intact', () => {
    installFakeDom();
    const el = renderChangeReview(stayReview()) as unknown as FakeElement;
    const badges = findAll(el, 'span').filter(
      (s) => s.className === 'change-review__badge change-review__badge--removal',
    );
    expect(badges).toHaveLength(1);
    expect(badges[0].textContent).toBe(CHANGE_REVIEW_REMOVAL_BADGE);
    const rows = findAll(el, 'li').filter((li) =>
      li.className.includes('change-review__entry--removal'),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Cafe Alba leaves today\'s plan.');
    expect(rows[0].textContent).toContain('Why: No free stretch of the day is long enough for it any more.');
    // The badge sits inside the removal row, before its text.
    expect(rows[0].children[0]).toBe(badges[0]);
  });

  it('leave move rows unbadged and plainly listed', () => {
    installFakeDom();
    const el = renderChangeReview(stayReview()) as unknown as FakeElement;
    const moveRows = findAll(el, 'li').filter((li) => li.textContent.includes('moves from'));
    expect(moveRows).toHaveLength(2);
    for (const row of moveRows) {
      expect(row.className).not.toContain('change-review__entry--removal');
      expect(findAll(row, 'span')).toHaveLength(0);
    }
    const lists = findAll(el, 'ul');
    const removalList = lists.find((ul) => ul.className.includes('change-review__list--removals'));
    expect(removalList).toBeDefined();
    const moveList = lists.find(
      (ul) => !ul.className.includes('change-review__list--removals') && ul.className.includes('change-review__list'),
    );
    expect(moveList).toBeDefined();
  });

  it('renders no removals group when nothing leaves, and no badge', () => {
    installFakeDom();
    const items = [item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 })];
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
    const el = renderChangeReview(review) as unknown as FakeElement;
    // Iteration 9, leg A: the empty group is gone entirely, and
    // the summary alone states the outcome, exactly once.
    expect(findAll(el, 'h5').map((h) => h.textContent)).toEqual([]);
    expect(el.textContent).toContain('Nothing else moves and nothing leaves the plan.');
    expect((el.textContent.match(/leaves the plan/g) ?? []).length).toBe(1);
    expect(findAll(el, 'span').filter((s) => s.className.includes('change-review__badge'))).toHaveLength(0);
  });
});

describe('the applied undo row', () => {
  // Iteration 14: the undo button stands directly as the box's
  // last child, without a <p> wrapper. It is itself the sticky
  // element, carrying change-review__undo--sticky.
  it('renders the undo button directly in the box as a sticky element and fires the caller undo', () => {
    installFakeDom();
    const onUndo = vi.fn();
    const el = renderChangeReview(stayReview(), {
      applied: true,
      onUndo,
      undoLabel: 'Undo stay longer',
    }) as unknown as FakeElement;
    // No <p> wrapper with the old --sticky class.
    const wrapperRows = findAll(el, 'p').filter((p) => p.className.includes('change-review__actions--sticky'));
    expect(wrapperRows).toHaveLength(0);
    // The button is a direct child of the box.
    const buttons = findAll(el, 'button').filter((b) => b.className.includes('change-review__undo'));
    expect(buttons).toHaveLength(1);
    expect(buttons[0].className).toContain('change-review__undo--sticky');
    // Primary weight since iteration 8: the pinned undo is the
    // one action the applied box exists to make safe.
    expect(buttons[0].className).toContain('btn-primary');
    expect(buttons[0].textContent).toBe('Undo stay longer');
    buttons[0].dispatch('click', {});
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('defaults the undo label when the caller passes none', () => {
    installFakeDom();
    const el = renderChangeReview(stayReview(), {
      applied: true,
      onUndo: () => {},
    }) as unknown as FakeElement;
    // One affordance, one action (iteration 10, leg A): the
    // pinned primary undo, carrying the caller's label. The quiet
    // inline duplicate beside the confirmation line from
    // iterations 7 and 8 is retired.
    const buttons = findAll(el, 'button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Undo']);
  });

  it('renders no undo row for an applied review without a handler', () => {
    installFakeDom();
    const el = renderChangeReview(stayReview(), { applied: true }) as unknown as FakeElement;
    expect(findAll(el, 'button')).toHaveLength(0);
    expect(
      findAll(el, 'p').filter((p) => p.className.includes('change-review__actions--sticky')),
    ).toHaveLength(0);
  });

  it('keeps the proposal actions in their plain row, never sticky', () => {
    installFakeDom();
    const el = renderChangeReview(stayReview(), {
      onApply: () => {},
      onCancel: () => {},
    }) as unknown as FakeElement;
    const rows = findAll(el, 'p').filter((p) => p.className.includes('change-review__actions'));
    expect(rows).toHaveLength(1);
    expect(rows[0].className).not.toContain('change-review__actions--sticky');
    expect(findAll(el, 'button').map((b) => b.textContent)).toEqual(['Apply', 'Cancel']);
  });
});

describe('the recap lines (iteration 8)', () => {
  it('splits the summary into single fact lines and loses no word of it', () => {
    const review = stayReview();
    const lines = changeReviewSummaryLines(review.summaryLine);
    expect(lines.length).toBeGreaterThan(1);
    // Joined by single spaces, the lines are the summary exactly.
    expect(lines.join(' ')).toBe(review.summaryLine);
    // The head states the change; the moves and the leaves each
    // stand on their own line.
    expect(lines[0]).toContain('Stay longer at Museum');
    expect(lines.some((l) => l.includes('stops move later') || l.includes('stop moves later'))).toBe(true);
    expect(lines.some((l) => l.includes('leaves the plan'))).toBe(true);
  });

  it('renders each fact as its own line span inside the one summary paragraph', () => {
    installFakeDom();
    const review = stayReview();
    const el = renderChangeReview(review) as unknown as FakeElement;
    const summary = findAll(el, 'p').find((p) => p.className === 'change-review__summary');
    expect(summary).toBeDefined();
    expect(summary?.textContent).toBe(review.summaryLine);
    const spans = findAll(summary as unknown as FakeElement, 'span').filter(
      (s) => s.className === 'change-review__summary-line',
    );
    expect(spans.map((s) => s.textContent)).toEqual(changeReviewSummaryLines(review.summaryLine));
  });
});

describe('one undo only (iteration 10, leg A)', () => {
  it('renders no inline undo and no state row: the sticky button holds the only undo', () => {
    installFakeDom();
    const onUndo = vi.fn();
    const el = renderChangeReview(stayReview(), {
      applied: true,
      onUndo,
      undoLabel: 'Undo stay longer',
    }) as unknown as FakeElement;
    // The state row that carried the quiet duplicate is gone,
    // and no element wears the retired inline treatment.
    expect(
      findAll(el, 'div').filter((d) => d.className === 'change-review__state-row'),
    ).toHaveLength(0);
    expect(
      findAll(el, 'button').filter((b) => b.className.includes('change-review__undo-inline')),
    ).toHaveLength(0);
    // The whole box holds exactly one button: the pinned undo.
    const buttons = findAll(el, 'button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].className).toContain('change-review__undo');
    expect(buttons[0].textContent).toBe('Undo stay longer');
    buttons[0].dispatch('click', {});
    expect(onUndo).toHaveBeenCalledTimes(1);
    // The confirmation line itself stands alone above it.
    const state = findAll(el, 'p').find((p) => p.className === 'change-review__state');
    expect(state?.textContent).toBe('Applied. Undo takes it back exactly.');
  });

  it('renders no undo anywhere for a proposal or an applied review without a handler', () => {
    installFakeDom();
    const proposed = renderChangeReview(stayReview(), {
      onApply: () => {},
      onCancel: () => {},
    }) as unknown as FakeElement;
    expect(
      findAll(proposed, 'button').filter((b) => b.className.includes('change-review__undo')),
    ).toHaveLength(0);
    const applied = renderChangeReview(stayReview(), { applied: true }) as unknown as FakeElement;
    expect(findAll(applied, 'button')).toHaveLength(0);
  });
});

describe('the button system and home hierarchy in the sources (iteration 8)', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');

  it('defines the quiet treatment once, shared by its retired alias', () => {
    const quiet = css.match(/\.btn-quiet,\s*\.btn-tertiary \{([^}]*)\}/);
    expect(quiet).not.toBeNull();
    expect(quiet?.[1]).toContain('background: none');
    expect(quiet?.[1]).toContain('border: 1px solid transparent');
    expect(quiet?.[1]).toContain('min-height: 44px');
  });

  it('gives the startup pair real air between its halves', () => {
    const pair = css.match(/\.startup__btn \+ \.startup__btn-quiet \{([^}]*)\}/);
    expect(pair).not.toBeNull();
    expect(pair?.[1]).toContain('margin-top: var(--space-4)');
  });

  it('puts the primary treatment on the AI path and the secondary on the guided and blank ones', () => {
    expect(app).toContain('<button class="btn-secondary" data-action="new-trip-open">');
    expect(app).toContain('<button class="btn-primary" data-action="doc-import-open">Plan or import with your AI</button>');
    expect(app).toContain('<a class="button btn-secondary" href="#/build">Build step by step</a>');
    expect(app).toContain('Just a title and dates.');
    expect(app).toContain('Pick cities and places.');
  });

  it('gives an anchor wearing the primary the role fill, not the surface fill', () => {
    // The a.button base outranks the bare role class, so the
    // system carries an anchor specific rule; without it the
    // guided path rendered as a white pill with a teal glow.
    const anchor = css.match(/(?:^|\n)a\.btn-primary \{([^}]*)\}/);
    expect(anchor).not.toBeNull();
    expect(anchor?.[1]).toContain('background: var(--btn-primary-bg)');
    expect(anchor?.[1]).toContain('color: var(--on-deep)');
  });

  it('renders the recap lines as blocks with air between them', () => {
    const line = css.match(/\.change-review__summary-line \{([^}]*)\}/);
    expect(line?.[1]).toContain('display: block');
    const gap = css.match(/\.change-review__summary-line \+ \.change-review__summary-line \{([^}]*)\}/);
    expect(gap).not.toBeNull();
    expect(gap?.[1]).toContain('margin-top');
  });
});

describe('iteration 20 change-review emphasis and disclosure motion', () => {
  const ui = readFileSync(new URL('../src/ui/change-review.ts', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

  it('preserves each strip row byte for byte in both shared placements', () => {
    installFakeDom();
    // Local repair (iteration 20 apply): the stay fixture's case is
    // not simple (a stop stays put), so the core rightly withholds
    // the strip rows; supply the rows directly, in the core's own
    // shape, so the shared renderer path is what is exercised.
    const review = {
      ...stayReview(),
      beforeAfter: [
        { label: 'Museum ends', before: '11:00 AM', after: '11:30 AM' },
        { label: 'Unscheduled time after it', before: '30 minutes', after: 'no time', isDuration: true },
      ],
    };
    const expected = (review.beforeAfter ?? []).map(
      (row) => row.label + ': ' + row.before + ' → ' + row.after + '.',
    );
    expect(expected.length).toBeGreaterThan(0);

    const proposed = renderChangeReview(review) as unknown as FakeElement;
    const proposedStrip = findAll(proposed, 'div').find(
      (el) => el.className === 'change-review__group change-review__before-after',
    );
    expect(
      findAll(proposedStrip as unknown as FakeElement, 'li').map((row) => row.textContent),
    ).toEqual(expected);

    const applied = renderChangeReview(review, { applied: true }) as unknown as FakeElement;
    const appliedStrip = findAll(applied, 'div').find(
      (el) => el.className === 'change-review__group change-review__before-after',
    );
    expect(
      findAll(appliedStrip as unknown as FakeElement, 'li').map((row) => row.textContent),
    ).toEqual(expected);
    const deltas = findAll(proposedStrip as unknown as FakeElement, 'span');
    expect(
      deltas.filter((span) => span.className === 'change-review__delta-before'),
    ).toHaveLength(expected.length);
    expect(
      deltas.filter((span) => span.className === 'change-review__delta-after'),
    ).toHaveLength(expected.length);

    for (const renderedStrip of [proposedStrip, appliedStrip]) {
      const rows = findAll(renderedStrip as unknown as FakeElement, 'li');
      expect(rows).toHaveLength(expected.length);
      rows.forEach((row, index) => {
        const rowSpans = findAll(row, 'span');
        expect(rowSpans).toHaveLength(2);
        expect(rowSpans[0].className).toBe('change-review__delta-before');
        expect(rowSpans[1].className).toBe('change-review__delta-after');
        expect(rowSpans[1].textContent).toBe((review.beforeAfter ?? [])[index].after + '.');
        expect(row.textContent).toBe(expected[index]);
      });
    }
  });

  it('builds highlighted before and after values from the structured row fields', () => {
    const strip = ui.match(/function buildStripElement\([\s\S]*?\n\}/);
    expect(strip).not.toBeNull();
    expect(strip?.[0]).toContain("row.label + ': '");
    expect(strip?.[0]).toContain('row.before');
    expect(strip?.[0]).toContain('row.after');
    expect(strip?.[0]).toContain('change-review__delta-before');
    expect(strip?.[0]).toContain('change-review__delta-after');
    expect(strip?.[0]).not.toContain('beforeAfterRowText');
    const before = css.match(/\.change-review__delta-before \{([^}]*)\}/);
    const after = css.match(/\.change-review__delta-after \{([^}]*)\}/);
    expect(before?.[1]).toContain('var(--ink-soft)');
    expect(after?.[1]).toContain('var(--change-accent)');
  });

  it('anchors the after value as a filled change-accent chip', () => {
    const after = css.match(/\.change-review__delta-after \{([^}]*)\}/);
    expect(after).not.toBeNull();
    expect(after?.[1]).toContain('background-color: var(--change-accent-tint)');
    expect(after?.[1]).toContain('color: var(--change-accent)');
    expect(after?.[1]).toContain('font-weight: 800');
    expect(after?.[1]).toContain('padding: 0 6px');
    expect(after?.[1]).toContain('border-radius: 999px');
  });

  it('styles disclosure step titles and separates successive steps with a hairline', () => {
    expect(ui).toContain("step.className = 'change-review__step'");
    expect(ui).toContain("h.className = 'change-review__step-title'");
    const title = css.match(/\.change-review__step-title \{([^}]*)\}/);
    expect(title).not.toBeNull();
    expect(title?.[1]).toContain('font-size: var(--type-label)');
    expect(title?.[1]).toContain('font-weight: 800');
    expect(title?.[1]).toContain('letter-spacing: 1.2px');
    expect(title?.[1]).toContain('text-transform: uppercase');
    expect(title?.[1]).toContain('color: var(--ink-soft)');

    const divider = css.match(/\.change-review__step \+ \.change-review__step \{([^}]*)\}/);
    expect(divider).not.toBeNull();
    expect(divider?.[1]).toContain('border-top: 1px solid var(--hairline-strong)');
    expect(divider?.[1]).toContain('margin-top: 8px');
    expect(divider?.[1]).toContain('padding-top: 4px');
  });

  it('animates the details height in the UI renderer and bypasses animation for reduced motion', () => {
    expect(ui).toContain("disclosure.addEventListener('click'");
    expect(ui).toContain("window.matchMedia?.('(prefers-reduced-motion: reduce)')");
    expect(ui).toContain('details.getBoundingClientRect().height');
    expect(ui).toContain('details.scrollHeight');
    expect(ui).toContain('window.requestAnimationFrame');
    expect(ui).toContain("details.style.height = ''");
    expect(css).toContain('transition: height 220ms ease');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('transition: none;');
  });

  it('keeps the after chip and period unbroken and colors the receipt chevron in soft ink', () => {
    const after = css.match(/\.change-review__delta-after \{([^}]*)\}/);
    expect(after).not.toBeNull();
    expect(after?.[1]).toContain('white-space: nowrap');

    const chevron = css.match(/\.change-review__chevron \{([^}]*)\}/);
    expect(chevron).not.toBeNull();
    expect(chevron?.[1]).toContain('color: var(--ink-soft)');
  });

  it('keeps the general expanded reserve and scopes the reduced reserve to stay longer Today', () => {
    const general = css.match(/\.change-review:has\(> \.change-review__details\[open\]\) \{([^}]*)\}/);
    expect(general).not.toBeNull();
    expect(general?.[1]).toContain('padding-bottom: 72px');

    const scoped = css.match(/\.stay-longer__applied \.change-review:has\(> \.change-review__details\[open\]\) \{([^}]*)\}/);
    expect(scoped).not.toBeNull();
    expect(scoped?.[1]).toContain('padding-bottom: 24px');
  });
});

describe('the sticky and badge rules in style.css', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

  // Iteration 14: the undo button is itself the sticky element,
  // carrying change-review__undo--sticky. The old wrapper rule
  // (change-review__actions--sticky) is replaced.
  it('pins the undo button to the bottom edge and keeps the 44px floor', () => {
    const sticky = css.match(/\.change-review__undo--sticky \{([^}]*)\}/);
    expect(sticky).not.toBeNull();
    expect(sticky?.[1]).toContain('position: sticky');
    // The offset clears the fixed tab bar's reserved 76px, so the
    // pinned button never slides underneath it.
    expect(sticky?.[1]).toContain('bottom: calc(84px');
    expect(sticky?.[1]).toContain('min-height: 44px');
  });

  it('gives the removal badge its own filled treatment', () => {
    const badge = css.match(/\.change-review__badge--removal \{([^}]*)\}/);
    expect(badge).not.toBeNull();
    expect(badge?.[1]).toContain('background: var(--danger)');
    expect(badge?.[1]).toContain('color: #fdf5ec');
    const list = css.match(/\.change-review__list--removals \{([^}]*)\}/);
    expect(list?.[1]).toContain('list-style: none');
  });
});
