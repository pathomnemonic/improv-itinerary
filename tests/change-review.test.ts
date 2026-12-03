// Change review (UI phase 2, panel finding 1): the stay longer,
// disruption, and went wrong recovery presentations rebuilt as one
// legible review shape. All data fictional.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { reflowDay } from '../src/core/reflow';
import { planDisruption } from '../src/core/disruption';
import { buildPlanB } from '../src/core/plan-b';
import { assembleRecovery } from '../src/core/recovery';
import { buildRecoverySequence } from '../src/core/recovery-sequence';
import {
  buildDisruptionChangeReview,
  buildRecoveryChangeReview,
  buildStayChangeReview,
  CHANGE_REVIEW_APPLIED_LINE,
  CHANGE_REVIEW_PROPOSED_LINE,
  RECOVERY_REVIEW_PROPOSED_LINE,
} from '../src/core/change-review';
import { renderChangeReview } from '../src/ui/change-review';
import { mount } from '../src/ui/expansion';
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

// A day with a stay longer candidate, two later anchors, a bench
// idea, and a fixed evening train. The bench idea runs five hours,
// longer than any free stretch the shifted day leaves, so it
// genuinely no longer fits and drops (fit gate, 2026-11-30: drops
// are need based, so a shorter idea would now stay on the plan).
function stayFixture(): Item[] {
  return [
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
}

describe('buildStayChangeReview', () => {
  it('opens as an unapplied proposal with a one line summary', () => {
    const items = stayFixture();
    const museum = items[0];
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({ item: museum, extMin: 30, newEndMin: 690, result, items });
    expect(review.proposedStateLine).toBe(CHANGE_REVIEW_PROPOSED_LINE);
    expect(review.proposedStateLine).toContain('nothing has changed yet');
    expect(review.appliedStateLine).toBe(CHANGE_REVIEW_APPLIED_LINE);
    expect(review.appliedStateLine).toContain('Undo');
    expect(review.summaryLine).not.toContain('\n');
    expect(review.summaryLine).toContain('Stay longer at Museum: +30 minutes, now ends 11:30 AM instead of 11:00 AM.');
    expect(review.summaryLine).toContain('2 stops move later: Harbor Market, Hill Garden');
    expect(review.summaryLine).toContain('1 leaves the plan: Cafe Alba');
  });

  it('separates moves from removals and explains each removal', () => {
    const items = stayFixture();
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
    expect(review.moves.map((m) => m.title)).toEqual(['Harbor Market', 'Hill Garden']);
    expect(review.moves[0].line).toBe('Harbor Market moves from 11:30 AM to 12:00 PM.');
    expect(review.removals).toHaveLength(1);
    expect(review.removals[0].title).toBe('Cafe Alba');
    // The reason is the one the engine recorded at drop time, from
    // the fit test that actually judged the item. The old wording
    // claimed a fit judgment ("No longer fits before the next fixed
    // point") that no code had made; it is gone.
    expect(review.removals[0].reason).toBe('No free stretch of the day is long enough for it any more.');
  });

  it('reports squeezes as stays put, with the squeeze explanation', () => {
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'tour', kind: 'anchor', title: 'Old Town Tour', startMin: 800, endMin: 860, sortOrder: 2 }),
      item({
        id: 'ferry',
        kind: 'booking',
        title: 'Ferry to Almada',
        startMin: 845,
        endMin: 905,
        sortOrder: 3,
        booking: booking({ subtype: 'transport' }),
      }),
    ];
    const result = reflowDay(day, items, 60, 600, opts);
    expect(result.squeezes).toHaveLength(1);
    const review = buildStayChangeReview({ item: items[0], extMin: 60, newEndMin: 720, result, items });
    expect(review.staysPut).toHaveLength(1);
    expect(review.staysPut[0].title).toBe('Old Town Tour');
    expect(review.staysPut[0].line).toContain('cannot shift');
    expect(review.summaryLine).toContain('1 stop stays put');
  });

  it('says plainly when nothing else moves and nothing leaves', () => {
    const items = [item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 })];
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
    expect(review.moves).toEqual([]);
    expect(review.removals).toEqual([]);
    expect(review.summaryLine).toContain('Nothing else moves and nothing leaves the plan.');
  });
});

describe('buildDisruptionChangeReview', () => {
  function disruptionFixture(): Item[] {
    return [
      item({
        id: 'train',
        kind: 'booking',
        title: 'Train to Porto',
        startMin: 870,
        endMin: 960,
        sortOrder: 1,
        booking: booking(),
      }),
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 1020, endMin: 1080, sortOrder: 2 }),
      item({ id: 'dinner', kind: 'anchor', title: 'Dinner', startMin: 1140, endMin: 1200, sortOrder: 3 }),
      // 100 minutes: longer than either free stretch the delayed
      // day leaves (90 and 60), so the drop below is a genuine one.
      item({ id: 'cafe', kind: 'bench', title: 'Cafe Alba', durationMin: 100, sortOrder: 4 }),
    ];
  }

  it('delay: proposal state, summary counts, grouped moves and explained removals', () => {
    const items = disruptionFixture();
    const plan = planDisruption(day, items, { kind: 'delay', itemId: 'train', delayMin: 30 }, { ...opts, nowMinutes: 800 });
    const review = buildDisruptionChangeReview({ plan, target: items[0], items });
    expect(review.kind).toBe('disruption-delay');
    expect(review.proposedStateLine).toContain('Proposal only');
    expect(review.summaryLine).not.toContain('\n');
    expect(review.summaryLine).toContain('Train to Porto is running 30 minutes late.');
    expect(review.summaryLine).toContain('2 stops move later: Museum, Dinner');
    expect(review.summaryLine).toContain('1 leaves the plan: Cafe Alba');
    expect(review.moves.map((m) => m.title)).toEqual(['Museum', 'Dinner']);
    expect(review.removals[0].reason).toBe('No free stretch of the day is long enough for it any more.');
  });

  it('cancel: the cancelled booking is the removal, with its reason and freed window', () => {
    const items = disruptionFixture();
    const plan = planDisruption(day, items, { kind: 'cancel', itemId: 'train' }, opts);
    const review = buildDisruptionChangeReview({ plan, target: items[0], items });
    expect(review.kind).toBe('disruption-cancel');
    expect(review.moves).toEqual([]);
    expect(review.removals).toHaveLength(1);
    expect(review.removals[0].title).toBe('Train to Porto');
    expect(review.removals[0].reason).toContain('You cancelled this booking');
    expect(review.removals[0].reason).toContain('2:30 PM to 4:00 PM, is open again');
    expect(review.summaryLine).toContain('Train to Porto is cancelled.');
    // The moves group is empty, and the summary says so itself,
    // once, ahead of the populated removals clause.
    expect(review.summaryLine).toContain('No other stop changes its time; 1 leaves the plan: Train to Porto');
  });

  it('missed: the booking stays put for the record, and impossible anchors are notes', () => {
    const items = [
      ...disruptionFixture(),
      item({ id: 'gallery', kind: 'anchor', title: 'Gallery', startMin: 878, endMin: 900, sortOrder: 5 }),
    ];
    const plan = planDisruption(day, items, { kind: 'missed', itemId: 'train', delayMin: 30 }, opts);
    const review = buildDisruptionChangeReview({ plan, target: items[0], items });
    expect(review.kind).toBe('disruption-missed');
    expect(review.summaryLine).toContain('You missed Train to Porto.');
    const record = review.staysPut.find((s) => s.itemId === 'train');
    expect(record?.line).toBe('Train to Porto stays on the plan at 2:30 PM for the record.');
    expect(review.notes.some((n) => n.includes('Gallery') && n.includes('looks impossible now'))).toBe(true);
    // The missed booking is never a removal.
    expect(review.removals.map((r) => r.title)).not.toContain('Train to Porto');
  });
});

describe('buildRecoveryChangeReview', () => {
  function makeRecoveryReview() {
    const train = item({
      id: 'train_1',
      kind: 'booking',
      title: 'Train to Porto',
      notes: 'Contact: +351 210 111 222',
      startMin: 600,
      endMin: 780,
      booking: booking({ reference: 'SAMPLE-RAIL-001', address: 'Lisbon Central Station' }),
    });
    const laterTrain = item({
      id: 'train_2',
      kind: 'booking',
      title: 'Later train to Porto',
      startMin: 840,
      endMin: 1020,
      sortOrder: 2,
      booking: booking({ reference: 'SAMPLE-RAIL-002' }),
    });
    const items = [train, laterTrain];
    const planB = buildPlanB({ booking: train, days: [day], items, checks: [] })!;
    const recovery = assembleRecovery({ booking: train, day, dayItems: items, checks: [], planB });
    const sequence = buildRecoverySequence({
      booking: train,
      planB,
      recovery,
      entry: 'missed',
      items,
    });
    expect(sequence).not.toBeNull();
    return buildRecoveryChangeReview({ sequence: sequence!, bookingTitle: train.title });
  }

  it('opens as an unapplied recovery plan and states nothing leaves the plan', () => {
    const review = makeRecoveryReview();
    expect(review.proposedStateLine).toBe(RECOVERY_REVIEW_PROPOSED_LINE);
    expect(review.proposedStateLine).toContain('nothing has been changed, moved, or booked yet');
    expect(review.summaryLine).not.toContain('\n');
    expect(review.summaryLine).toContain('recovery steps for Train to Porto');
    expect(review.summaryLine).toContain('State: ');
    expect(review.summaryLine).toContain('Nothing moves and nothing leaves the plan');
    expect(review.removals).toEqual([]);
    expect(review.staysPut[0].line).toContain('stays on the plan for the record');
    // The go and fallback steps are instructions, not moves: they
    // render once, as the numbered step list below the review, so
    // the review itself carries no moves and its summary does not
    // lead with the first step either.
    expect(review.moves).toEqual([]);
    expect(review.summaryLine).not.toContain('Starts with:');
  });

  it('renders with no Moves later heading and no contradiction with its summary', () => {
    installFakeDom();
    const review = makeRecoveryReview();
    const el = renderChangeReview(review) as unknown as FakeElement;
    const headings = findAll(el, 'h5').map((h) => h.textContent);
    expect(headings).not.toContain('Moves later');
    // Iteration 9, leg A: the removals group is empty, so it does
    // not render at all; only the populated stays put group does.
    expect(headings).toEqual(['Stays put']);
    // The summary's own statement stands uncontradicted, and no
    // step instruction is duplicated into the review.
    expect(el.textContent).toContain('Nothing moves and nothing leaves the plan');
    expect(el.textContent).not.toContain('Starts with:');
    expect(el.textContent).not.toContain('Later train to Porto');
    // The leaves fact is stated exactly once in the whole box:
    // in the summary, and nowhere else.
    expect((el.textContent.match(/leaves the plan/g) ?? []).length).toBe(1);
    expect(el.textContent).toContain('stays on the plan for the record');
  });
});

describe('renderChangeReview', () => {
  it('renders state, summary, separated groups, and removal reasons', () => {
    installFakeDom();
    const items = stayFixture();
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
    const el = renderChangeReview(review, { onApply: () => {}, onCancel: () => {} }) as unknown as FakeElement;
    expect(el.className).toBe('change-review');
    expect(el.dataset.state).toBe('proposed');
    const state = findAll(el, 'p').find((p) => p.className === 'change-review__state');
    expect(state?.textContent).toContain('Proposal only: nothing has changed yet');
    const summary = findAll(el, 'p').find((p) => p.className === 'change-review__summary');
    expect(summary?.textContent).toBe(review.summaryLine);
    const headings = findAll(el, 'h5').map((h) => h.textContent);
    expect(headings).toEqual(['Moves later', 'Leaves the plan']);
    const removalItems = findAll(el, 'li').filter((li) => li.textContent.includes('Cafe Alba'));
    expect(removalItems).toHaveLength(1);
    expect(removalItems[0].textContent).toContain('Why: No free stretch of the day is long enough for it any more.');
    const buttons = findAll(el, 'button').map((b) => b.textContent);
    expect(buttons).toEqual(['Apply', 'Cancel']);
  });

  it('renders the applied state with the same summary language', () => {
    installFakeDom();
    const items = stayFixture();
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
    const el = renderChangeReview(review, { applied: true }) as unknown as FakeElement;
    expect(el.dataset.state).toBe('applied');
    const state = findAll(el, 'p').find((p) => p.className === 'change-review__state');
    // The shortened banner, pinned word for word (iteration 9,
    // leg A): the confirmation and the undo sentence, nothing more.
    expect(state?.textContent).toBe('Applied. Undo takes it back exactly.');
    expect(state?.textContent).toBe(CHANGE_REVIEW_APPLIED_LINE);
    // Iteration 15 (receipt tightening): in the applied state the
    // summary element is not rendered. The summary's head statement
    // stands once as the receipt line above the fold; the rest of
    // the explanation lives inside the disclosure, never verbatim.
    const receipt = findAll(el, 'p').find((p) => p.className === 'change-review__receipt');
    expect(receipt?.textContent).toBe(
      'Stay longer at Museum: +30 minutes, now ends 11:30 AM instead of 11:00 AM.',
    );
    const summary = findAll(el, 'p').find((p) => p.className === 'change-review__summary');
    expect(summary).toBeUndefined();
  });

  // Iteration 9, leg A: a group section renders only when it
  // holds entries. The summary line, whose wording the core
  // derives from which groups are empty, carries each empty
  // outcome exactly once; the three cases are pinned here.
  it('both groups empty: no group sections, the summary alone carries the outcome', () => {
    installFakeDom();
    const items = [item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 })];
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
    expect(review.moves).toEqual([]);
    expect(review.removals).toEqual([]);
    const el = renderChangeReview(review) as unknown as FakeElement;
    expect(findAll(el, 'h5').map((h) => h.textContent)).toEqual([]);
    expect(
      findAll(el, 'p').filter((p) => p.className === 'change-review__empty'),
    ).toEqual([]);
    const summary = findAll(el, 'p').find((p) => p.className === 'change-review__summary');
    expect(summary?.textContent).toBe(review.summaryLine);
    expect(summary?.textContent).toContain('Nothing else moves and nothing leaves the plan.');
    // Each empty fact appears exactly once in the whole box.
    expect((el.textContent.match(/leaves the plan/g) ?? []).length).toBe(1);
    expect(el.textContent).not.toContain('Nothing moves.');
  });

  it('moves only: only the moves group renders, and the summary states the empty removals once', () => {
    installFakeDom();
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      item({ id: 'market', kind: 'anchor', title: 'Harbor Market', startMin: 690, endMin: 750, sortOrder: 2 }),
    ];
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
    expect(review.moves.map((m) => m.title)).toEqual(['Harbor Market']);
    expect(review.removals).toEqual([]);
    expect(review.summaryLine).toContain('1 stop moves later: Harbor Market');
    expect(review.summaryLine).toContain('nothing leaves the plan');
    const el = renderChangeReview(review) as unknown as FakeElement;
    expect(findAll(el, 'h5').map((h) => h.textContent)).toEqual(['Moves later']);
    expect((el.textContent.match(/leaves the plan/g) ?? []).length).toBe(1);
    expect(el.textContent).not.toContain('Nothing leaves the plan.');
  });

  it('removals only: only the removals group renders, and the summary states the empty moves once', () => {
    installFakeDom();
    const items = [
      item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
      // Five hundred minutes: longer than any free stretch the
      // extended day leaves, so the fit gate drops it, and with
      // only a fixed booking after it, nothing shifts.
      item({ id: 'cafe', kind: 'bench', title: 'Cafe Alba', durationMin: 500, sortOrder: 2 }),
      item({
        id: 'train',
        kind: 'booking',
        title: 'Train to Porto',
        startMin: 1140,
        endMin: 1230,
        sortOrder: 3,
        booking: booking(),
      }),
    ];
    const result = reflowDay(day, items, 30, 600, opts);
    const review = buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
    expect(review.moves).toEqual([]);
    expect(review.removals.map((r) => r.title)).toEqual(['Cafe Alba']);
    expect(review.summaryLine).toContain('No other stop changes its time');
    expect(review.summaryLine).toContain('1 leaves the plan: Cafe Alba');
    const el = renderChangeReview(review) as unknown as FakeElement;
    expect(findAll(el, 'h5').map((h) => h.textContent)).toEqual(['Leaves the plan']);
    expect((el.textContent.match(/changes its time/g) ?? []).length).toBe(1);
    expect(el.textContent).not.toContain('Nothing moves.');
  });
});

describe('expansion recovery review presentation', () => {
  it('the went wrong recovery block opens with the review state and summary', () => {
    installFakeDom();
    const train = item({
      id: 'train_1',
      kind: 'booking',
      title: 'Train to Porto',
      notes: 'Contact: +351 210 111 222',
      startMin: 600,
      endMin: 780,
      booking: booking({ reference: 'SAMPLE-RAIL-001', address: 'Lisbon Central Station' }),
    });
    const laterTrain = item({
      id: 'train_2',
      kind: 'booking',
      title: 'Later train to Porto',
      startMin: 840,
      endMin: 1020,
      sortOrder: 2,
      booking: booking({ reference: 'SAMPLE-RAIL-002' }),
    });
    const items = [train, laterTrain];
    const planB = buildPlanB({ booking: train, days: [day], items, checks: [] })!;
    const recovery = assembleRecovery({ booking: train, day, dayItems: items, checks: [], planB });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: train,
      planB,
      recovery,
      items,
    });
    const reviews = findAll(container, 'div').filter((d) => d.className === 'change-review');
    expect(reviews).toHaveLength(1);
    expect(reviews[0].dataset.state).toBe('proposed');
    expect(reviews[0].textContent).toContain('Recovery plan: nothing has been changed, moved, or booked yet');
    expect(reviews[0].textContent).toContain('Nothing moves and nothing leaves the plan');
    // Stated once, in the summary; the empty removals group no
    // longer restates it underneath (iteration 9, leg A).
    expect((reviews[0].textContent.match(/leaves the plan/g) ?? []).length).toBe(1);
    handle.destroy();
  });
});

describe('readable styling hooks', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

  it('the change review carries its own ink on its own surface', () => {
    const block = css.match(/\.change-review \{([^}]*)\}/);
    expect(block).not.toBeNull();
    expect(block![1]).toContain('background: var(--surface)');
    expect(block![1]).toContain('color: var(--ink)');
  });

  it('the stay longer and disruption previews set their own text color', () => {
    for (const selector of ['.stay-longer__preview', '.disruption__preview']) {
      const block = css.match(new RegExp('\\' + selector + ' \\{([^}]*)\\}'));
      expect(block).not.toBeNull();
      expect(block![1]).toContain('color: var(--ink)');
    }
  });

  it('the Today shell no longer leaks its cream text into the stay longer card', () => {
    // The leak list rule: .today-shell .stay-longer sets the ink.
    expect(css).toMatch(/\.today-shell \.stay-longer \{\s*color: var\(--ink\);/);
  });
});
