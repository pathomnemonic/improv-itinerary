// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { attachDayDrop } from '../src/ui/day-drop';

function ev(type: string, target: Element, data: Record<string, string> = {}): Event {
  const e = new Event(type, { bubbles: true, cancelable: true });
  (e as unknown as { dataTransfer: unknown }).dataTransfer = {
    types: Object.keys(data), setData: (k: string, v: string) => (data[k] = v), getData: (k: string) => data[k], effectAllowed: '',
  };
  target.dispatchEvent(e);
  return e;
}

describe('drop tray', () => {
  it('appears while a stop is dragged and presses the row\'s own button on drop', () => {
    document.body.innerHTML = '<div id="r"><ul><li class="plan-row" id="item-a1" draggable="true"><div class="plan-row__summary">Stop</div><button data-action="item-demote">Back</button><button data-action="item-drop">Remove</button></li></ul></div>';
    const root = document.getElementById('r')!;
    const demote = vi.fn();
    root.querySelector('[data-action="item-demote"]')!.addEventListener('click', demote);
    const off = attachDayDrop(root, () => undefined);
    const data: Record<string, string> = {};
    ev('dragstart', root.querySelector('.plan-row__summary')!, data);
    const bench = document.querySelector('.drop-tray__target--demote')!;
    expect(bench).not.toBeNull();
    expect(document.querySelector('.drop-tray__target--drop')).not.toBeNull();
    ev('drop', bench, data);
    expect(demote).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.drop-tray')).toBeNull();
    off();
  });
  it('goes away when the drag ends without a drop', () => {
    document.body.innerHTML = '<div id="r"><li class="plan-row" id="item-b" draggable="true"><div class="plan-row__summary">S</div></li></div>';
    const root = document.getElementById('r')!;
    const off = attachDayDrop(root, () => undefined);
    ev('dragstart', root.querySelector('.plan-row__summary')!, {});
    expect(document.querySelector('.drop-tray')).not.toBeNull();
    ev('dragend', root.querySelector('li')!);
    expect(document.querySelector('.drop-tray')).toBeNull();
    off();
  });
});
