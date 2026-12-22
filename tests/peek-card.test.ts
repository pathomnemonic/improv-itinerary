// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { peekCardFor } from '../src/core/peek-card';
import { attachPeek } from '../src/ui/peek';

describe('peekCardFor', () => {
  it('is null with no title and trims long ones', () => {
    expect(peekCardFor({ title: '   ', meta: '', buttons: [] })).toBeNull();
    expect(peekCardFor({ title: 'x'.repeat(200), meta: '', buttons: [] })!.title.length).toBeLessThanOrEqual(80);
  });
  it('keeps at most three distinct actions in order', () => {
    const c = peekCardFor({ title: 'Museum', meta: 'about 2 h', buttons: [
      { label: 'Add', index: 0 }, { label: 'add', index: 1 }, { label: 'Edit', index: 2 }, { label: 'Remove', index: 3 }, { label: 'More', index: 4 },
    ] })!;
    expect(c.actions.map((a) => a.label)).toEqual(['Add', 'Edit', 'Remove']);
    expect(c.actions[1].index).toBe(2);
  });
});

describe('attachPeek', () => {
  it('right click on an idea row opens a card whose action clicks the row button', () => {
    const root = document.createElement('div');
    root.innerHTML = '<ul><li class="idea-list__row"><div><span class="idea-list__title">Tile museum</span><span class="idea-list__meta">about 2 h</span></div><button type="button" class="idea-list__add">Add to Friday</button></li></ul>';
    document.body.appendChild(root);
    const detach = attachPeek(root);
    let clicked = 0;
    root.querySelector('button')!.addEventListener('click', () => clicked++);
    root.querySelector('li')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const card = document.querySelector('.peek-card')!;
    expect(card.textContent).toContain('Tile museum');
    expect(card.textContent).toContain('about 2 h');
    (card.querySelector('.stop-peek__action') as HTMLElement).click();
    expect(clicked).toBe(1);
    expect(document.querySelector('.peek-card')).toBeNull();
    detach();
  });
  it('Escape closes the card', () => {
    const root = document.createElement('div');
    root.innerHTML = '<ul><li class="packing__item"><label>Adapter</label><button type="button">Done</button></li></ul>';
    document.body.appendChild(root);
    const detach = attachPeek(root);
    root.querySelector('li')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(document.querySelector('.peek-card')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.peek-card')).toBeNull();
    detach();
  });
});
