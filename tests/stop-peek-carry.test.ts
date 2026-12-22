// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { attachStopPeek } from '../src/ui/stop-peek';

function ev(type: string, target: Element, x = 5, y = 5): Event {
  const e = new Event(type, { bubbles: true });
  Object.assign(e, { pointerType: 'touch', clientX: x, clientY: y });
  target.dispatchEvent(e);
  return e;
}

describe('long press then carry onto a day chip', () => {
  let at: Element | null = null;
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML =
      '<div id="r"><ul><li class="plan-row" id="item-a"><span class="grip" id="g">x</span><button data-action="item-edit">e</button></li></ul></div>' +
      '';
    (document as unknown as { elementFromPoint: () => Element | null }).elementFromPoint = () => at;
  });
  afterEach(() => vi.useRealTimers());

  const item = { id: 'a', title: 'Walk', kind: 'activity', status: 'planned', dayId: 'd1' } as never;

  it('moves the stop to the chip it is released on', () => {
    const move = vi.fn();
    const stop = attachStopPeek(document.getElementById('r')!, () => item, { days: () => [{ id: 'd1', label: 'Mon' }, { id: 'd2', label: 'Tue' }], move });
    ev('pointerdown', document.getElementById('g')!);
    vi.advanceTimersByTime(500);
    expect(document.querySelector('.stop-peek')).toBeTruthy();
    expect(document.querySelectorAll('.carry-days__day').length).toBe(1);
    const chip = document.querySelector('[data-day="d2"]')!;
    at = chip;
    ev('pointermove', document.getElementById('g')!, 50, 400);
    expect(chip.classList.contains('carry-days__day--over')).toBe(true);
    ev('pointerup', document.getElementById('g')!, 50, 400);
    expect(move).toHaveBeenCalledWith('a', 'd2');
    expect(chip.classList.contains('carry-days__day--over')).toBe(false);
    stop();
  });

  it('never offers the own day of the stop and drops nothing off a chip', () => {
    const move = vi.fn();
    const stop = attachStopPeek(document.getElementById('r')!, () => item, { days: () => [{ id: 'd1', label: 'Mon' }, { id: 'd2', label: 'Tue' }], move });
    ev('pointerdown', document.getElementById('g')!);
    vi.advanceTimersByTime(500);
    at = document.getElementById('g');
    ev('pointermove', document.getElementById('g')!);
    ev('pointerup', document.getElementById('g')!);
    expect(move).not.toHaveBeenCalled();
    expect(document.querySelector('.carry-days')).toBeNull();
    stop();
  });
});
