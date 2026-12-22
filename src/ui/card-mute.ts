// Press and hold, right-click, or focus inside the card and press H, to hide
// an optional card on Today. The "Things you've hidden" list in Settings
// brings each back. Hidden cards are marked with a class so nothing is
// removed from the page.
import { HIDEABLE, cardOrder, hasCustomOrder, hiddenCards, hideCard, moveCard, resetCardOrder, showAllCards, showCard } from '../core/hidden-cards';

const HOLD_MS = 600;

export function applyHiddenCards(root: ParentNode): void {
  const hidden = new Set(hiddenCards());
  for (const id of Object.keys(HIDEABLE)) {
    root.querySelector('#' + id)?.classList.toggle('is-hidden-card', hidden.has(id));
  }
  if (!hasCustomOrder()) return;
  // Put the cards in the traveler's order by trading places: the cards that are on the page keep the
  // slots they already occupy, so nothing else on Today moves.
  const present = Object.keys(HIDEABLE).map((id) => root.querySelector('#' + id) as HTMLElement | null).filter((el): el is HTMLElement => !!el);
  const slots = present.sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1));
  const wanted = cardOrder().map((id) => slots.find((el) => el.id === id)).filter((el): el is HTMLElement => !!el);
  if (wanted.every((el, i) => el === slots[i])) return;
  const marks = slots.map((el) => {
    const m = document.createComment('');
    el.parentNode?.insertBefore(m, el);
    return m;
  });
  wanted.forEach((el, i) => marks[i].parentNode?.insertBefore(el, marks[i]));
  marks.forEach((m) => m.remove());
}

export function attachCardMute(root: HTMLElement, rerender: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sx = 0;
  let sy = 0;
  const hostOf = (t: EventTarget | null): HTMLElement | null => {
    const el = (t as HTMLElement | null)?.closest?.(Object.keys(HIDEABLE).map((id) => '#' + id).join(',')) as HTMLElement | null;
    return el && el.childElementCount > 0 ? el : null;
  };
  const ask = (host: HTMLElement): void => {
    document.querySelector('.card-mute')?.remove();
    const bar = document.createElement('div');
    bar.className = 'card-mute';
    bar.setAttribute('role', 'alertdialog');
    const label = document.createElement('p');
    label.textContent = 'Hide "' + HIDEABLE[host.id] + '"? You can bring it back in Settings.';
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'btn-secondary';
    yes.textContent = 'Hide it';
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'btn-tertiary';
    no.textContent = 'Keep it';
    yes.addEventListener('click', () => {
      hideCard(host.id);
      bar.remove();
      rerender();
    });
    no.addEventListener('click', () => bar.remove());
    bar.append(label, yes, no);
    document.body.appendChild(bar);
    yes.focus();
  };
  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') return;
    const host = hostOf(e.target);
    if (!host || (e.target as HTMLElement).closest('button,a,input,select,textarea')) return;
    sx = e.clientX;
    sy = e.clientY;
    clearTimeout(timer);
    timer = setTimeout(() => ask(host), HOLD_MS);
  };
  const move = (e: PointerEvent): void => {
    if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) {
      clearTimeout(timer);
      timer = undefined;
    }
  };
  const stop = (): void => {
    clearTimeout(timer);
    timer = undefined;
  };
  const menu = (e: Event): void => {
    const host = hostOf(e.target);
    if (!host || (e.target as HTMLElement).closest('input,textarea,select,li.plan-row')) return;
    e.preventDefault();
    ask(host);
  };
  const keys = (e: KeyboardEvent): void => {
    // The keyboard equivalent of the hold and the right click, so
    // every gesture that hides a card has a keyboard path: with
    // focus anywhere inside a hideable card, H opens the same hide
    // confirmation, and hideCard is still reached only through its
    // Hide it button. Typing in a field inside a card is text
    // entry, not a gesture, and a modified H keeps the browser's
    // and the system's own shortcut meaning.
    if (e.key !== 'h' && e.key !== 'H') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (!target || target.closest('input,textarea,select') || target.isContentEditable) return;
    const host = hostOf(target);
    if (!host) return;
    ask(host);
  };
  root.addEventListener('pointerdown', down as EventListener);
  root.addEventListener('pointermove', move as EventListener);
  root.addEventListener('pointerup', stop);
  root.addEventListener('pointercancel', stop);
  root.addEventListener('contextmenu', menu);
  root.addEventListener('keydown', keys as EventListener);
  return () => {
    root.removeEventListener('pointerdown', down as EventListener);
    root.removeEventListener('pointermove', move as EventListener);
    root.removeEventListener('pointerup', stop);
    root.removeEventListener('pointercancel', stop);
    root.removeEventListener('contextmenu', menu);
    root.removeEventListener('keydown', keys as EventListener);
  };
}

export function hiddenCardsHtml(): string {
  const list = hiddenCards();
  return (
    '<section class="card hidden-cards"><h2>Things you have hidden</h2>' +
    (list.length
      ? '<ul class="plain">' +
        list.map((id) => '<li>' + HIDEABLE[id] + ' <button type="button" class="btn-tertiary" data-unhide="' + id + '">Show again</button></li>').join('') +
        '</ul><p><button type="button" class="btn-tertiary" data-unhide-all>Show everything again</button></p>'
      : '<p class="muted">Nothing hidden. Press and hold a card on Today, or right-click it, to hide it.</p>') +
    '</section>' + cardOrderHtml()
  );
}

export function wireHiddenCards(root: ParentNode, rerender: () => void): void {
  root.querySelectorAll<HTMLElement>('[data-unhide]').forEach((b) =>
    b.addEventListener('click', () => {
      showCard(b.dataset.unhide ?? '');
      rerender();
    }),
  );
  root.querySelectorAll<HTMLElement>('[data-card-move]').forEach((b) =>
    b.addEventListener('click', () => {
      moveCard(b.dataset.cardMove ?? '', b.dataset.dir === '-1' ? -1 : 1);
      rerender();
    }),
  );
  root.querySelector('[data-card-order-reset]')?.addEventListener('click', () => {
    resetCardOrder();
    rerender();
  });
  root.querySelector('[data-unhide-all]')?.addEventListener('click', () => {
    showAllCards();
    rerender();
  });
}

function cardOrderHtml(): string {
  const order = cardOrder();
  return (
    '<section class="card card-order"><h2>Order of the cards on Today</h2>' +
    '<p class="muted">Optional cards appear in this order. Your plan always stays first.</p><ol class="plain card-order__list">' +
    order
      .map(
        (id, i) =>
          '<li>' + HIDEABLE[id] +
          ' <button type="button" class="btn-tertiary" data-card-move="' + id + '" data-dir="-1" aria-label="Move ' + HIDEABLE[id] + ' up"' + (i === 0 ? ' disabled' : '') + '>Up</button>' +
          '<button type="button" class="btn-tertiary" data-card-move="' + id + '" data-dir="1" aria-label="Move ' + HIDEABLE[id] + ' down"' + (i === order.length - 1 ? ' disabled' : '') + '>Down</button></li>',
      )
      .join('') +
    '</ol>' + (hasCustomOrder() ? '<p><button type="button" class="btn-tertiary" data-card-order-reset>Put them back</button></p>' : '') + '</section>'
  );
}
