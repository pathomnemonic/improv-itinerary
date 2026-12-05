// Drag to reorder: grab a row's handle and move it up or down the list.
// The buttons ("Earlier", "Later") stay as the keyboard and screen reader
// path; the drag is the touch and mouse shortcut. This module only works out
// how many places the row moved; the host applies that through its own
// ordinary move (one undoable change), so no rule is duplicated here.

export interface RowBox {
  top: number;
  bottom: number;
}

/**
 * Pure: how many places to move a row. `index` is its start position, `y`
 * the pointer's vertical position, `rows` every row's box at drag start.
 * Negative is up, positive is down, zero means it stays.
 */
export function reorderSteps(index: number, y: number, rows: readonly RowBox[]): number {
  if (rows.length === 0 || index < 0 || index >= rows.length) return 0;
  let target = index;
  for (let i = 0; i < rows.length; i++) {
    const mid = (rows[i].top + rows[i].bottom) / 2;
    if (i < index && y < mid) {
      target = Math.min(target, i);
    } else if (i > index && y > mid) {
      target = Math.max(target, i);
    }
  }
  return target - index;
}

export interface ReorderOptions {
  /** Called once on release with the row and the places moved (not zero). */
  onMove: (row: HTMLElement, steps: number) => void;
}

/** Wire one list: pointerdown on `handleSelector` inside `rowSelector`. */
export function attachReorder(
  list: HTMLElement,
  rowSelector: string,
  handleSelector: string,
  options: ReorderOptions,
): () => void {
  let row: HTMLElement | null = null;
  let boxes: RowBox[] = [];
  let index = -1;
  let startY = 0;
  let id = -1;

  const down = (e: PointerEvent): void => {
    const handle = (e.target as HTMLElement | null)?.closest?.(handleSelector);
    if (!handle) return;
    const r = (handle as HTMLElement).closest(rowSelector) as HTMLElement | null;
    if (!r) return;
    const rows = Array.from(list.querySelectorAll<HTMLElement>(rowSelector));
    boxes = rows.map((el) => {
      const b = el.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom };
    });
    index = rows.indexOf(r);
    if (index < 0) return;
    row = r;
    id = e.pointerId;
    startY = e.clientY;
    r.classList.add('reorder--dragging');
    try {
      (handle as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety */
    }
    e.preventDefault();
  };
  const move = (e: PointerEvent): void => {
    if (!row || e.pointerId !== id) return;
    row.style.transform = 'translateY(' + (e.clientY - startY) + 'px)';
  };
  const finish = (e: PointerEvent, commit: boolean): void => {
    if (!row || e.pointerId !== id) return;
    const r = row;
    row = null;
    r.classList.remove('reorder--dragging');
    r.style.transform = '';
    if (!commit) return;
    const steps = reorderSteps(index, e.clientY, boxes);
    if (steps !== 0) options.onMove(r, steps);
  };
  const up = (e: PointerEvent): void => finish(e, true);
  const cancel = (e: PointerEvent): void => finish(e, false);

  list.addEventListener('pointerdown', down);
  list.addEventListener('pointermove', move);
  list.addEventListener('pointerup', up);
  list.addEventListener('pointercancel', cancel);
  return () => {
    list.removeEventListener('pointerdown', down);
    list.removeEventListener('pointermove', move);
    list.removeEventListener('pointerup', up);
    list.removeEventListener('pointercancel', cancel);
  };
}
