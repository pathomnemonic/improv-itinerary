import { beforeEach, describe, expect, it } from 'vitest';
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
