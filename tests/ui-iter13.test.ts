// UI iteration 13 (set N judging): one button language in the
// swap deck with Place this one as the single filled primary and
// every target at the 44px floor, the card naming the stop it
// replaces in plain words, and the applied receipt's disclosure
// carrying a visible chevron and its explanation grouped into
// four headed steps with no word deleted. All data fictional.
import { describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import { reflowDay } from '../src/core/reflow';
import { buildStayChangeReview } from '../src/core/change-review';
import {
  CHANGE_REVIEW_CHEVRON_DOWN,
  CHANGE_REVIEW_STEP_WHAT_CHANGED,
  CHANGE_REVIEW_STEP_WHAT_DID_NOT_CHANGE,
  CHANGE_REVIEW_STEP_WHAT_STAYS,
  CHANGE_REVIEW_STEP_WHAT_YOU_ASKED,
  renderChangeReview,
} from '../src/ui/change-review';
import { mount, SWAP_DECK_MIN_TOUCH_PX } from '../src/ui/swap-deck';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

function installFakeDom(): void {
  installFakeDocument();
  const g = globalThis as {
    Element?: unknown;
    HTMLButtonElement?: unknown;
    HTMLAnchorElement?: unknown;
  };
  g.Element = FakeElement;
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

let seq = 0;
function bench(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'bench',
    title: 'Idea ' + seq,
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
    sortOrder: seq * 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-11-28T00:00:00.000Z',
    ...patch,
  } as Item;
}

function allByClass(root: FakeElement, cls: string): FakeElement[] {
  const out: FakeElement[] = [];
  if (root.className.split(' ').includes(cls)) out.push(root);
  for (const child of root.children as FakeElement[]) out.push(...allByClass(child, cls));
  return out;
}

describe('the swap deck button system (item 1)', () => {
  it('gives every button the 44px floor and one filled primary', () => {
    installFakeDom();
    const placedItem = bench({ title: 'Harbor Market' });
    const other = bench({ title: 'Hill Garden' });
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      slotLabel: 'Afternoon slot',
      placed: placedItem,
      candidates: [other, placedItem],
      gapMinutes: 120,
      onPlace: () => {},
      onVote: () => {},
    } as never);
    const buttons = findAll(container as unknown as FakeElement, 'button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      expect((b as unknown as FakeElement).style.minHeight).toBe(SWAP_DECK_MIN_TOUCH_PX + 'px');
    }
    const primaries = buttons.filter((b) =>
      (b as unknown as FakeElement).className.split(' ').includes('btn-primary'),
    );
    expect(primaries).toHaveLength(1);
    expect(primaries[0].dataset.action).toBe('place');
    const secondaries = buttons.filter((b) =>
      (b as unknown as FakeElement).className.split(' ').includes('btn-secondary'),
    );
    expect(secondaries.length).toBe(buttons.length - 1);
  });

  it('names the replaced stop on the card and in the place aria label (item 2)', () => {
    installFakeDom();
    const placedItem = bench({ title: 'Harbor Market' });
    const other = bench({ title: 'Hill Garden' });
    const third = bench({ title: 'Old Town Walk' });
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      slotLabel: 'Afternoon slot',
      placed: placedItem,
      candidates: [other, third],
      gapMinutes: 120,
      onPlace: () => {},
    } as never);
    const root = container as unknown as FakeElement;
    // The placed card tops the deck; flip once to the preview card.
    const body = root.children[0].children[1] as FakeElement;
    const next = findAll(root, 'button').find((b) => b.dataset.action === 'next');
    expect(next).toBeDefined();
    body.dispatch('click', { target: next });
    const replacing = allByClass(root, 'swap-deck__replacing');
    expect(replacing).toHaveLength(1);
    expect(replacing[0].textContent).toBe('Replaces "Harbor Market"');
    const place = findAll(root, 'button').find((b) => b.dataset.action === 'place');
    expect(place?.getAttribute('aria-label')).toBe(
      'Place "Hill Garden" in this slot, replacing "Harbor Market"',
    );
  });
});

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

function stayReview() {
  const items: Item[] = [
    item({ id: 'museum', kind: 'anchor', title: 'Museum', startMin: 600, endMin: 660, sortOrder: 1 }),
    item({ id: 'market', kind: 'anchor', title: 'Harbor Market', startMin: 690, endMin: 750, sortOrder: 2 }),
    item({ id: 'garden', kind: 'anchor', title: 'Hill Garden', startMin: 780, endMin: 840, sortOrder: 3 }),
    item({
      id: 'train',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 1140,
      endMin: 1230,
      sortOrder: 5,
      booking: { subtype: 'transport', provider: 'Sample Rail', reference: 'SAMPLE-1', address: '', cutoffs: [] },
    }),
  ];
  const result = reflowDay(day, items, 30, 600, opts);
  return buildStayChangeReview({ item: items[0], extMin: 30, newEndMin: 690, result, items });
}

describe('the receipt disclosure (item 2 of the set N record)', () => {
  it('carries a visible chevron beside the label', () => {
    installFakeDom();
    const el = renderChangeReview(stayReview(), {
      applied: true,
      onUndo: () => {},
      undoLabel: 'Undo stay longer',
    }) as unknown as FakeElement;
    const chevrons = allByClass(el, 'change-review__chevron');
    expect(chevrons).toHaveLength(1);
    expect(chevrons[0].textContent).toBe(CHANGE_REVIEW_CHEVRON_DOWN);
    expect(chevrons[0].getAttribute('aria-hidden')).toBe('true');
  });

  it('groups the explanation into headed steps in order, none empty', () => {
    installFakeDom();
    const review = stayReview();
    const el = renderChangeReview(review, { applied: true, onUndo: () => {} }) as unknown as FakeElement;
    const titles = allByClass(el, 'change-review__step-title').map((h) => h.textContent);
    const expected = [
      CHANGE_REVIEW_STEP_WHAT_YOU_ASKED,
      CHANGE_REVIEW_STEP_WHAT_CHANGED,
      CHANGE_REVIEW_STEP_WHAT_DID_NOT_CHANGE,
      CHANGE_REVIEW_STEP_WHAT_STAYS,
    ].filter((t) => titles.includes(t));
    expect(titles).toEqual(expected);
    expect(titles.length).toBeGreaterThanOrEqual(2);
    expect(titles).toContain(CHANGE_REVIEW_STEP_WHAT_CHANGED);
    // Iteration 15: the summary element no longer stands inside
    // the disclosure; its head statement is the receipt line
    // above the fold, and the summary stands nowhere verbatim.
    const summary = findAll(el, 'p').find((p) => p.className === 'change-review__summary');
    expect(summary).toBeUndefined();
  });
});
