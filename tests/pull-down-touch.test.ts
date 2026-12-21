// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { attachPullDown } from '../src/ui/pull-down';

function touch(el: Element, type: string, y: number, x = 100): void {
  const t = { clientX: x, clientY: y, identifier: 1, target: el } as unknown as Touch;
  const ev = new Event(type, { bubbles: true, cancelable: true }) as unknown as TouchEvent;
  Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [t] });
  Object.defineProperty(ev, 'changedTouches', { value: [t] });
  el.dispatchEvent(ev);
}

function setup() {
  document.body.innerHTML = '<div id="r"><div id="today-header"><p id="blank">x</p></div><button data-action="adjust-open">Adjust my day</button></div>';
  const root = document.getElementById('r') as HTMLElement;
  const btn = root.querySelector('button') as HTMLElement;
  const click = vi.fn();
  btn.addEventListener('click', click);
  attachPullDown(root, '[data-action="adjust-open"]');
  return { target: document.getElementById('blank') as HTMLElement, click };
}

describe('pull down gesture', () => {
  it('shows the label while pulling and opens only on release past the threshold', () => {
    const { target, click } = setup();
    touch(target, 'touchstart', 100);
    touch(target, 'touchmove', 160);
    const el = document.querySelector('.pull-down-indicator') as HTMLElement;
    expect(el.textContent).toContain('Adjust my day');
    expect(el.dataset.armed).toBe('false');
    expect(el.querySelector('[data-hint]')?.getAttribute('data-hint')).toBe('Keep pulling');
    touch(target, 'touchmove', 230);
    expect(el.dataset.armed).toBe('true');
    expect(el.querySelector('[data-hint]')?.getAttribute('data-hint')).toBe('Release to open');
    expect(click).not.toHaveBeenCalled();
    touch(target, 'touchend', 230);
    expect(click).toHaveBeenCalledTimes(1);
    expect(el.style.opacity).toBe('0');
  });
  it('releasing short of the threshold cancels cleanly', () => {
    const { target, click } = setup();
    touch(target, 'touchstart', 100);
    touch(target, 'touchmove', 160);
    touch(target, 'touchend', 160);
    expect(click).not.toHaveBeenCalled();
    expect((document.querySelector('.pull-down-indicator') as HTMLElement).style.opacity).toBe('0');
  });
  it('pulling back up before release cancels', () => {
    const { target, click } = setup();
    touch(target, 'touchstart', 100);
    touch(target, 'touchmove', 230);
    touch(target, 'touchmove', 130);
    touch(target, 'touchend', 130);
    expect(click).not.toHaveBeenCalled();
  });
  it('does nothing away from Today', () => {
    document.body.innerHTML = '<div id="r"><p id="blank">x</p><button data-action="adjust-open"></button></div>';
    const root = document.getElementById('r') as HTMLElement;
    attachPullDown(root, '[data-action="adjust-open"]');
    touch(root.querySelector('#blank') as Element, 'touchstart', 100);
    touch(root.querySelector('#blank') as Element, 'touchmove', 230);
    expect(document.querySelector('.pull-down-indicator')).toBeNull();
  });
});
