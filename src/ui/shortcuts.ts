// Keyboard shortcuts for computers and tablets with a keyboard. Touch has
// gestures; the keyboard gets the same reach: 1 to 5 switch tabs, / jumps to
// search, j and k step through rows. Nothing here is required, every action
// is also a visible button or link.
//
// `shortcutFor` is pure so it can be tested; `attachShortcuts` is the thin
// document wiring.

export type ShortcutAction =
  | { kind: 'tab'; index: number }
  | { kind: 'search' }
  | { kind: 'capture' }
  | { kind: 'row'; delta: 1 | -1 }
  | { kind: 'day'; delta: 1 | -1 };

export interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  /** True when the event came from a text field, select or editable region. */
  typing: boolean;
}

/** What a key press means, or null to leave it alone. */
export function shortcutFor(e: KeyLike): ShortcutAction | null {
  // The command bar: Ctrl or Cmd and K opens the one add-or-ask box, even from a text field.
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') return { kind: 'capture' };
  if (e.typing || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key >= '1' && e.key <= '5') return { kind: 'tab', index: Number(e.key) - 1 };
  if (e.key === '/') return { kind: 'search' };
  if (e.key === 'n') return { kind: 'capture' };
  if (e.key === 'j') return { kind: 'row', delta: 1 };
  if (e.key === 'k') return { kind: 'row', delta: -1 };
  if (e.key === 'ArrowRight') return { kind: 'day', delta: 1 };
  if (e.key === 'ArrowLeft') return { kind: 'day', delta: -1 };
  return null;
}

function isTyping(target: EventTarget | null): boolean {
  const t = target as HTMLElement | null;
  if (!t || typeof t.tagName !== 'string') return false;
  const tag = t.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable === true;
}

/** Pure: index of the row to focus next, clamped. -1 current means none yet. */
export function nextRowIndex(current: number, count: number, delta: 1 | -1): number {
  if (count <= 0) return -1;
  if (current < 0) return delta === 1 ? 0 : count - 1;
  return Math.max(0, Math.min(count - 1, current + delta));
}

const ROW_SELECTOR = [
  'li.today-checks__item',
  'li.packing__item',
  'li.idea-list__row',
  'li.checks-row',
  '.plan-days > *',
].join(', ');

function focusTarget(row: HTMLElement): HTMLElement {
  const inner = row.querySelector<HTMLElement>('button, a[href]');
  return inner ?? row;
}

/** Attach to a document. Returns a detach function. */
export function attachShortcuts(doc: Document, root: HTMLElement, onCapture?: () => void): () => void {
  const onKey = (e: KeyboardEvent): void => {
    const action = shortcutFor({
      key: e.key,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      typing: isTyping(e.target),
    });
    if (!action) return;
    if (action.kind === 'tab') {
      const links = root.querySelectorAll<HTMLAnchorElement>('.tab-bar__link');
      const link = links[action.index];
      if (link) {
        e.preventDefault();
        link.click();
      }
      return;
    }
    if (action.kind === 'capture') {
      if (onCapture) {
        e.preventDefault();
        onCapture();
      }
      return;
    }
    if (action.kind === 'search') {
      const input = root.querySelector<HTMLInputElement>('.search__input');
      if (input) {
        e.preventDefault();
        input.focus();
      }
      return;
    }
    if (action.kind === 'day') {
      // Today only: step to the next day, or back to today.
      const sel = action.delta === 1 ? '[data-action="today-peek"]' : '[data-action="today-peek-back"]';
      const btn = root.querySelector<HTMLElement>(sel);
      if (btn) {
        e.preventDefault();
        btn.click();
      }
      return;
    }
    const rows = Array.from(root.querySelectorAll<HTMLElement>(ROW_SELECTOR));
    const active = doc.activeElement as HTMLElement | null;
    const current = rows.findIndex((r) => r === active || (active ? r.contains(active) : false));
    const next = nextRowIndex(current, rows.length, action.delta);
    if (next < 0) return;
    e.preventDefault();
    const target = focusTarget(rows[next]);
    target.focus();
    target.scrollIntoView?.({ block: 'nearest' });
  };
  doc.addEventListener('keydown', onKey);
  return () => doc.removeEventListener('keydown', onKey);
}
