// Press and hold (or right-click) an optional card on Today to hide it. The
// "Things you've hidden" list in Settings brings each back. Hidden cards are
// marked with a class so nothing is removed from the page.
import { HIDEABLE, hiddenCards, hideCard, showAllCards, showCard } from '../core/hidden-cards';

const HOLD_MS = 600;

export function applyHiddenCards(root: ParentNode): void {
  const hidden = new Set(hiddenCards());
  for (const id of Object.keys(HIDEABLE)) {
    root.querySelector('#' + id)?.classList.toggle('is-hidden-card', hidden.has(id));
  }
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
  root.addEventListener('pointerdown', down as EventListener);
  root.addEventListener('pointermove', move as EventListener);
  root.addEventListener('pointerup', stop);
  root.addEventListener('pointercancel', stop);
  root.addEventListener('contextmenu', menu);
  return () => {
    root.removeEventListener('pointerdown', down as EventListener);
    root.removeEventListener('pointermove', move as EventListener);
    root.removeEventListener('pointerup', stop);
    root.removeEventListener('pointercancel', stop);
    root.removeEventListener('contextmenu', menu);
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
    '</section>'
  );
}

export function wireHiddenCards(root: ParentNode, rerender: () => void): void {
  root.querySelectorAll<HTMLElement>('[data-unhide]').forEach((b) =>
    b.addEventListener('click', () => {
      showCard(b.dataset.unhide ?? '');
      rerender();
    }),
  );
  root.querySelector('[data-unhide-all]')?.addEventListener('click', () => {
    showAllCards();
    rerender();
  });
}
