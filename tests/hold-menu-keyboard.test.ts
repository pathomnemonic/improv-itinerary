// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { attachLongPressMenu, moreActionsButton } from '../src/ui/long-press-menu';

function setup() {
  document.body.innerHTML = '<div id="r"><article class="row" data-item-id="a" tabindex="0"><button data-more>x</button></article></div>';
  const root = document.getElementById('r') as HTMLElement;
  const hit: string[] = [];
  const off = attachLongPressMenu(root, {
    rowSelector: 'article.row',
    affordanceSelector: '[data-more]',
    actionsFor: () => [{ label: 'Open', action: () => hit.push('open') }, { label: 'Remove', danger: true, action: () => hit.push('remove') }],
  });
  return { root, hit, off, row: root.querySelector('article') as HTMLElement };
}
const key = (el: Element, k: string, shift = false) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true }));

describe('the hold menu has a keyboard and a visible route (R69-2, R70-1)', () => {
  it('the ContextMenu key on a focused row opens it, Escape closes it', () => {
    const { row, off } = setup();
    key(row, 'ContextMenu');
    expect(document.querySelector('.stop-peek')).not.toBeNull();
    key(document.body, 'Escape');
    expect(document.querySelector('.stop-peek')).toBeNull();
    off();
  });
  it('Shift+F10 opens it, arrows move through the items, Enter-click runs one', () => {
    const { row, off, hit } = setup();
    key(row, 'F10', true);
    const items = Array.from(document.querySelectorAll<HTMLElement>('.stop-peek__action'));
    expect(items.length).toBe(2);
    expect(document.activeElement).toBe(items[0]);
    key(items[0], 'ArrowDown');
    expect(document.activeElement).toBe(items[1]);
    key(items[1], 'ArrowDown');
    expect(document.activeElement).toBe(items[0]);
    items[1].click();
    expect(hit).toEqual(['remove']);
    off();
  });
  it('the visible More button opens the same menu', () => {
    const { root, off } = setup();
    (root.querySelector('[data-more]') as HTMLElement).click();
    expect(document.querySelector('.stop-peek')).not.toBeNull();
    off();
  });
  it('the More button is a labelled menu button', () => {
    const b = moreActionsButton('Tram to Belém', 'data-stop-more');
    expect(b.getAttribute('aria-label')).toBe('More actions for Tram to Belém');
    expect(b.getAttribute('aria-haspopup')).toBe('menu');
    expect(b.type).toBe('button');
    expect(moreActionsButton('  ', 'data-x').getAttribute('aria-label')).toBe('More actions for this stop');
  });
});
