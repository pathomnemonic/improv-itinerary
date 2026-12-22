// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { dryTheInk } from '../src/ui/fresh-ink';

const draw = (rows: Array<[string, string]>): HTMLElement => {
  const el = document.createElement('div');
  el.innerHTML = rows.map(([id, t]) => '<details data-item="' + id + '"><summary class="plan-row__summary"><span class="title">' + t + '</span></summary></details>').join('');
  return el;
};

describe('fresh ink', () => {
  it('draws the first showing of a screen dry', () => {
    expect(dryTheInk(draw([['a', 'Museum']]), '#/one')).toBe(0);
  });
  it('wets a new or changed title on a later draw, and only that one', () => {
    dryTheInk(draw([['a', 'Museum']]), '#/two');
    const root = draw([['a', 'Museum'], ['b', 'Ferry'], ['c', 'Lunch']]);
    expect(dryTheInk(root, '#/two')).toBe(2);
    expect(root.querySelectorAll('.ink-wet').length).toBe(2);
    expect(root.querySelector('[data-item="a"] .ink-wet')).toBeNull();
    expect(dryTheInk(draw([['a', 'Museum'], ['b', 'Ferry'], ['c', 'Lunch']]), '#/two')).toBe(0);
  });
});
