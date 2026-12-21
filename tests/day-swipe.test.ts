// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { daySwipeDirection, DAY_SWIPE_PX } from '../src/ui/day-swipe';

describe('daySwipeDirection', () => {
  it('left past the threshold looks ahead, right comes back', () => {
    expect(daySwipeDirection(-DAY_SWIPE_PX)).toBe('next');
    expect(daySwipeDirection(DAY_SWIPE_PX + 10)).toBe('back');
  });
  it('short drags do nothing', () => {
    expect(daySwipeDirection(-20)).toBeNull();
    expect(daySwipeDirection(0)).toBeNull();
  });
});

describe('daySwipeStartsHere (audit A9)', () => {
  const dom = (html: string): HTMLElement => {
    const d = document.createElement('div');
    d.innerHTML = html;
    document.body.appendChild(d);
    return d;
  };
  it('lets touch start a swipe on the day body but not on a map, a rail or a swipe row', async () => {
    const { daySwipeStartsHere } = await import('../src/ui/day-swipe');
    const root = dom(
      '<button data-action="today-peek"></button><div class="today-header"><p id="h">x</p></div>' +
        '<p id="body">body</p><div class="day-map"><i id="map"></i></div><ul class="map-rail__cards map-rail"><li id="rail"></li></ul><div class="swipe-row"><span id="row"></span></div>',
    );
    const q = (id: string): Element => root.querySelector('#' + id) as Element;
    expect(daySwipeStartsHere(q('h'), 'mouse', root)).toBe(true);
    expect(daySwipeStartsHere(q('body'), 'touch', root)).toBe(true);
    expect(daySwipeStartsHere(q('body'), 'mouse', root)).toBe(false);
    expect(daySwipeStartsHere(q('map'), 'touch', root)).toBe(false);
    expect(daySwipeStartsHere(q('rail'), 'touch', root)).toBe(false);
    expect(daySwipeStartsHere(q('row'), 'touch', root)).toBe(false);
  });
  it('does nothing on a page without the day peek buttons', async () => {
    const { daySwipeStartsHere } = await import('../src/ui/day-swipe');
    const root = dom('<p id="x">no peek here</p>');
    expect(daySwipeStartsHere(root.querySelector('#x') as Element, 'touch', root)).toBe(false);
  });
});
