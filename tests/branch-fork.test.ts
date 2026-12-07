import { describe, expect, it, vi } from 'vitest';
import { mount, optionSummary } from '../src/ui/branch-fork';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { Item } from '../src/core/types';

const item = (id: string, title: string, startMin: number | null, endMin: number | null, durationMin: number | null): Item =>
  ({ id, title, startMin, endMin, durationMin }) as unknown as Item;

function byClass(root: FakeElement, cls: string): FakeElement[] {
  const out: FakeElement[] = [];
  const walk = (e: FakeElement): void => {
    if (e.className.split(' ').includes(cls)) out.push(e);
    e.children.forEach(walk);
  };
  walk(root);
  return out;
}

describe('branch fork', () => {
  const a = item('a', 'Castle', 600, 720, 120);
  const b = item('b', 'Museum', null, null, 90);
  it('shows every option at once with time words, and marks the chosen one', () => {
    installFakeDocument();
    const el = new FakeElement('div');
    mount(el as unknown as HTMLElement, { label: 'Afternoon', options: [a, b], chosenId: 'a', onChoose: () => {} });
    expect(byClass(el, 'fork__option')).toHaveLength(2);
    const chosen = byClass(el, 'is-chosen')[0];
    expect(byClass(chosen, 'fork__name')[0].textContent).toBe('Castle');
    expect(byClass(chosen, 'fork__badge')[0].textContent).toBe('Chosen');
    expect(byClass(chosen, 'fork__choose')).toHaveLength(0);
    expect(optionSummary(b)).toBe('No set time · 1 hour 30 minutes');
  });
  it('choosing another option reports its id; looking commits nothing', () => {
    installFakeDocument();
    const el = new FakeElement('div');
    const onChoose = vi.fn();
    mount(el as unknown as HTMLElement, { label: 'Afternoon', options: [a, b], chosenId: 'a', onChoose });
    expect(onChoose).not.toHaveBeenCalled();
    findAll(el, 'button')[0].dispatch('click', {});
    expect(onChoose).toHaveBeenCalledWith('b');
  });
  it('writes titles as text, never markup', () => {
    installFakeDocument();
    const el = new FakeElement('div');
    mount(el as unknown as HTMLElement, { label: 'x', options: [item('c', '<img src=x onerror=1>', null, null, null)], chosenId: null, onChoose: () => {} });
    expect(findAll(el, 'img')).toHaveLength(0);
    expect(byClass(el, 'fork__name')[0].textContent).toBe('<img src=x onerror=1>');
  });
});
