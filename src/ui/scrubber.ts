// Time scrubber: one slim slider above the day's journey. Drag a finger,
// mouse or arrow keys along it to see where the day stands at any minute.
// A native range input gives touch, mouse and keyboard for free.
import type { Item } from '../core/types';
import { scrubAt, scrubRange } from '../core/scrub';
import { minutesToLabel } from '../core/time';
import { selectionChangedHaptic } from '../services/haptics-capacitor';

const STEP = 15;

export function mountScrubber(host: HTMLElement, items: readonly Item[], nowMin: number): void {
  const range = scrubRange(items);
  const timedCount = items.filter((i) => i.status !== 'dropped' && i.startMin != null).length;
  if (!range || timedCount < 3 || range.max - range.min < 60) {
    host.replaceChildren();
    return;
  }
  const lo = Math.floor(range.min / STEP) * STEP;
  const hi = Math.ceil(range.max / STEP) * STEP;
  const start = nowMin >= lo && nowMin <= hi ? Math.round(nowMin / STEP) * STEP : lo;
  const wrap = document.createElement('div');
  wrap.className = 'scrub';
  const input = document.createElement('input');
  input.type = 'range';
  input.className = 'scrub__input';
  input.min = String(lo);
  input.max = String(hi);
  input.step = String(STEP);
  input.value = String(start);
  input.setAttribute('aria-label', 'Slide through the day');
  const out = document.createElement('p');
  out.className = 'scrub__label';
  out.setAttribute('aria-live', 'polite');
  const update = (): void => {
    const m = Number(input.value);
    out.textContent = scrubAt(items, m).label;
    input.setAttribute('aria-valuetext', minutesToLabel(m) + '. ' + out.textContent);
  };
  input.addEventListener('input', () => {
    update();
    void selectionChangedHaptic();
  });
  update();
  wrap.append(input, out);
  host.replaceChildren(wrap);
}
