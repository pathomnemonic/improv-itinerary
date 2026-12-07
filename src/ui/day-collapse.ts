import { dayCollapseDirection } from '../core/day-collapse';
import { swipeAxis } from './swipe-row';

const collapsed = new Set<string>();

export function isDayCollapsed(dayId: string): boolean {
  return collapsed.has(dayId);
}

/** The header button: one control, with the state spoken. */
export function dayCollapseButtonHtml(dayId: string): string {
  const shut = collapsed.has(dayId);
  return (
    '<button type="button" class="day-collapse" data-action="day-collapse" data-day="' + dayId + '" aria-expanded="' + (shut ? 'false' : 'true') +
    '" aria-label="' + (shut ? 'Open this day' : 'Fold this day') + '">' + (shut ? '▾' : '▴') + '</button>'
  );
}

function apply(section: HTMLElement, dayId: string, shut: boolean): void {
  if (shut) collapsed.add(dayId);
  else collapsed.delete(dayId);
  section.classList.toggle('day--collapsed', shut);
  const btn = section.querySelector<HTMLElement>('[data-action="day-collapse"]');
  if (btn) {
    btn.setAttribute('aria-expanded', shut ? 'false' : 'true');
    btn.setAttribute('aria-label', shut ? 'Open this day' : 'Fold this day');
    btn.textContent = shut ? '▾' : '▴';
  }
}

export function attachDayCollapse(root: HTMLElement): () => void {
  let active = false;
  let id = -1;
  let startX = 0;
  let startY = 0;
  let section: HTMLElement | null = null;
  const down = (e: PointerEvent): void => {
    const t = e.target as HTMLElement | null;
    const head = t?.closest?.('.day > .title-edit') as HTMLElement | null;
    if (!head || t?.closest('button, a, input')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    section = head.parentElement;
    active = true;
    id = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
  };
  const up = (e: PointerEvent): void => {
    if (!active || e.pointerId !== id || !section) return;
    active = false;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (swipeAxis(dx, dy) !== 'y') return;
    const dir = dayCollapseDirection(dy);
    const dayId = section.id.replace(/^day-/, '');
    if (dir && dayId) apply(section, dayId, dir === 'collapse');
  };
  const click = (e: MouseEvent): void => {
    const btn = (e.target as HTMLElement | null)?.closest?.('[data-action="day-collapse"]') as HTMLElement | null;
    const sec = btn?.closest('.day') as HTMLElement | null;
    if (!btn || !sec) return;
    apply(sec, sec.id.replace(/^day-/, ''), !sec.classList.contains('day--collapsed'));
  };
  const cancel = (): void => { active = false; };
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', cancel);
  root.addEventListener('click', click);
  return () => {
    root.removeEventListener('pointerdown', down);
    root.removeEventListener('pointerup', up);
    root.removeEventListener('pointercancel', cancel);
    root.removeEventListener('click', click);
  };
}
