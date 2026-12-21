import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '../src/core/types';
import { mount, IDEA_LIST_STRINGS } from '../src/ui/idea-list';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

let seq = 0;
function btns(c: FakeElement, action: string): FakeElement[] {
  return findAll(c, 'button').filter((b) => b.dataset.action === action);
}
function idea(over: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'idea_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'bench',
    title: 'Idea ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: 30,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00.000Z',
    ...over,
  } as Item;
}

describe('idea list', () => {
  beforeEach(() => {
    installFakeDocument();
  });

  it('shows a plain Add to <day> button per row and reports the pick', () => {
    const container = new FakeElement('div');
    const picked: string[] = [];
    const a = idea({ title: 'Castle', durationMin: 60 });
    mount(container as unknown as HTMLElement, {
      candidates: [a],
      gapMinutes: 120,
      dayLabel: 'today',
      onAdd: (id) => picked.push(id),
    });
    expect(container.textContent).toContain('Castle');
    expect(container.textContent).toContain('Add to today');
    expect(container.textContent).not.toContain('Place this one');
    const btn = btns(container, 'add')[0];
    btn.dispatch('click', {});
    expect(picked).toEqual([a.id]);
  });

  it('shows three rows and a Show more toggle', () => {
    const container = new FakeElement('div');
    const items = [1, 2, 3, 4, 5].map((n) => idea({ title: 'Stop ' + n }));
    mount(container as unknown as HTMLElement, {
      candidates: items,
      gapMinutes: 120,
      dayLabel: 'Sat, May 15',
      onAdd: () => {},
    });
    expect(btns(container, 'add')).toHaveLength(3);
    expect(container.textContent).toContain(IDEA_LIST_STRINGS.showMore(2));
    btns(container, 'more')[0].dispatch('click', {});
    expect(btns(container, 'add')).toHaveLength(5);
  });

  it('says plainly when there is nothing saved', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, { candidates: [], gapMinutes: 60, dayLabel: 'today', onAdd: () => {} });
    expect(container.textContent).toContain(IDEA_LIST_STRINGS.empty);
  });
});

// ---------------------------------------------------------------------------
// Gates W5 and W6, idea list (leg 40: teaching empty state demos,
// renderer wiring). The no ideas demo is mounted by the idea list's own
// production render path. Negative control: at head 8afda049 no
// .empty-state--no-ideas element and no .empty-demo rendered, so these
// gates fail there.
// ---------------------------------------------------------------------------

function stubMatchMediaGate(reduced: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

function mountEmptyIdeaListGate(): FakeElement {
  installFakeDocument();
  const container = new FakeElement('div');
  mount(container as unknown as HTMLElement, {
    candidates: [],
    gapMinutes: 60,
    dayLabel: 'today',
    onAdd: () => undefined,
  });
  return container;
}

describe('W5: idea list no ideas demo mounts (leg 40)', () => {
  it('renders the wrapper, the body sentence, and the demo', () => {
    const container = mountEmptyIdeaListGate();
    const wrapper = container.querySelector('.empty-state--no-ideas');
    expect(wrapper).not.toBeNull();
    expect(wrapper!.classList.contains('empty-state')).toBe(true);
    const p = wrapper!.querySelector('.idea-list__empty');
    expect(p).not.toBeNull();
    expect(p!.classList.contains('empty-state__body')).toBe(true);
    expect(p!.classList.contains('muted')).toBe(true);
    expect(p!.textContent).toBe(IDEA_LIST_STRINGS.empty);
    expect(wrapper!.querySelector('.empty-demo')).not.toBeNull();
  });

  it('clicking the first ghost idea card ends the demo in its final state', () => {
    const container = mountEmptyIdeaListGate();
    const card = container.querySelector('.empty-demo-ideas__card');
    expect(card).not.toBeNull();
    card!.click();
    expect(card!.classList.contains('empty-demo-ideas__card--swiped')).toBe(true);
  });
});

describe('W6: idea list reduced motion (leg 40)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the final frame at once and no Show me control', () => {
    stubMatchMediaGate(true);
    const container = mountEmptyIdeaListGate();
    expect(container.querySelector('.empty-demo')).not.toBeNull();
    expect(container.querySelector('.empty-demo__show-me')).toBeNull();
    const card = container.querySelector('.empty-demo-ideas__card');
    expect(card).not.toBeNull();
    expect(card!.classList.contains('empty-demo-ideas__card--swiped')).toBe(true);
  });

  it('negative control: with reduced motion off, a Show me control renders', () => {
    stubMatchMediaGate(false);
    const container = mountEmptyIdeaListGate();
    expect(container.querySelector('.empty-demo__show-me')).not.toBeNull();
  });
});
