import { beforeEach, describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { ideasForFreeTime, mount, FREE_TIME_STRINGS } from '../src/ui/free-time';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

let seq = 0;
function idea(over: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'i_' + seq, tripId: 't', dayId: 'd', kind: 'bench', title: 'Idea ' + seq, notes: '',
    startMin: null, endMin: null, durationMin: 60, leaveByBufferMin: null, conditions: null,
    booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: seq,
    costAmount: null, costCurrency: null, createdBy: 'u', visibility: 'shared',
    createdAtISO: '2026-11-01T00:00:00.000Z', ...over,
  } as Item;
}
const btns = (c: FakeElement, action: string) => findAll(c, 'button').filter((b) => b.dataset.action === action);

describe('free time', () => {
  beforeEach(() => installFakeDocument());

  it('keeps only ideas that fit the time', () => {
    const short = idea({ title: 'Short', durationMin: 45 });
    const long = idea({ title: 'Long', durationMin: 240 });
    const picks = ideasForFreeTime([short, long], 60);
    expect(picks.map((p) => p.title)).toEqual(['Short']);
  });

  it('asks how long, then offers one idea with Add and Another', () => {
    const container = new FakeElement('div');
    const added: string[] = [];
    const a = idea({ title: 'Castle', durationMin: 60 });
    const b = idea({ title: 'Museum', durationMin: 90 });
    mount(container as unknown as HTMLElement, { candidates: [a, b], dayLabel: 'today', onAdd: (id) => added.push(id) });
    expect(container.textContent).toContain(FREE_TIME_STRINGS.prompt);
    expect(btns(container, 'free-time-add')).toHaveLength(0);
    btns(container, 'free-time')[1].dispatch('click', {});
    expect(btns(container, 'free-time-add')).toHaveLength(1);
    expect(container.textContent).toContain('Add to today');
    btns(container, 'free-time-another')[0].dispatch('click', {});
    btns(container, 'free-time-add')[0].dispatch('click', {});
    expect(added).toHaveLength(1);
  });

  it('says so plainly when nothing fits', () => {
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, { candidates: [idea({ durationMin: 300 })], dayLabel: 'today', onAdd: () => {} });
    btns(container, 'free-time')[0].dispatch('click', {});
    expect(container.textContent).toContain(FREE_TIME_STRINGS.nothing);
  });
});
