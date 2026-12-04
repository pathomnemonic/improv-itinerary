// The changed mark (iteration 11, leg A): the change review's
// recap links back to the day's timeline. Following the link
// scrolls the changed item's card (the Journey form) or row
// (the plain list form) into view and marks it as the changed
// one, until the reader moves on: any later link replaces the
// mark, and the next render rebuilds the day's nodes without
// it, so the mark never outlives the reading of the recap.
//
// The mark is a class plus a data attribute, and nothing more:
// the accent color for change states is declared by the leg
// that owns it and styles `.changed-card` / `[data-changed]`
// from the stylesheet at landing. This module invents no color.

/** The class every marked card or row carries. */
export const CHANGED_CARD_CLASS = 'changed-card';

/** The attribute every marked card or row carries, value 'true'. */
export const CHANGED_DATA_ATTR = 'data-changed';

function hasClass(el: HTMLElement, name: string): boolean {
  return el.className.split(/\s+/).includes(name);
}

function addClass(el: HTMLElement, name: string): void {
  if (!hasClass(el, name)) {
    el.className = el.className === '' ? name : el.className + ' ' + name;
  }
}

function removeClass(el: HTMLElement, name: string): void {
  el.className = el.className
    .split(/\s+/)
    .filter((c) => c !== '' && c !== name)
    .join(' ');
}

function clearChangedMark(el: HTMLElement): void {
  removeClass(el, CHANGED_CARD_CLASS);
  if (typeof el.removeAttribute === 'function') {
    el.removeAttribute(CHANGED_DATA_ATTR);
  }
  delete el.dataset.changed;
}

/**
 * Mark the one card or row for `itemId` under `root`, clearing
 * any mark already standing under it, and scroll the marked
 * element into view. Returns the marked element, or null when
 * the day under `root` holds no card or row for the item (the
 * change removed it, or the other day form is on screen): a
 * missing target is a no-op, never an error.
 */
export function markChangedItem(root: HTMLElement, itemId: string): HTMLElement | null {
  let target: HTMLElement | null = null;
  root.querySelectorAll('[data-item-id]').forEach((node) => {
    const el = node as HTMLElement;
    if (el.dataset.itemId !== itemId) return;
    if (
      hasClass(el, 'journey__stop') ||
      hasClass(el, 'day-list__row') ||
      hasClass(el, 'day-list__option-member')
    ) {
      target = el;
    }
  });
  // A lookup that finds no target is a true no-op: the standing
  // mark survives it. Clearing happens only once a new target is
  // in hand, so a recap link at an item this form cannot show
  // never erases the highlight the traveler is still reading.
  if (target === null) return null;
  root.querySelectorAll('[data-changed]').forEach((node) => {
    clearChangedMark(node as HTMLElement);
  });
  const marked = target as HTMLElement;
  addClass(marked, CHANGED_CARD_CLASS);
  marked.setAttribute(CHANGED_DATA_ATTR, 'true');
  marked.dataset.changed = 'true';
  if (typeof marked.scrollIntoView === 'function') {
    marked.scrollIntoView({ block: 'center' });
  }
  return marked;
}
