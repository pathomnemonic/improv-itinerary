// Arrival mode screens: the banner on Today, and the full card stack. The
// stack is a row of cards you swipe or step through with buttons or the arrow
// keys; every card works with no connection. Presentation only.
import type { Arrival, ArrivalCard } from '../core/arrival';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function arrivalBannerHtml(a: Arrival): string {
  return (
    '<section class="arrival-banner" aria-label="Arrival">' +
    '<a class="arrival-banner__open" href="#/trip/' + esc(a.tripId) + '/arrive"><span class="arrival-banner__kicker">You have arrived</span>' +
    '<span class="arrival-banner__title">Welcome to ' + esc(a.city) + '</span>' +
    '<span class="arrival-banner__sub">Pay, ride, data, a first meal, safety</span></a>' +
    '<a class="arrival-banner__postcard" href="#/trip/' + esc(a.tripId) + '/postcards">A postcard from ' + esc(a.city) + ' is waiting</a>' +
    '<button type="button" class="btn-tertiary" data-action="arrival-dismiss" data-key="' + esc(a.key) + '" aria-label="Dismiss the arrival guide">Dismiss</button>' +
    '</section>'
  );
}

const SOURCE_TAG: Record<string, string> = { ai: 'AI written, check before relying on it', guide: 'From your guide' };

function cardHtml(c: ArrivalCard, index: number, total: number): string {
  return (
    '<article class="arrival-card" id="arrival-card-' + index + '" aria-label="' + esc(c.title) + ', card ' + (index + 1) + ' of ' + total + '">' +
    '<h2>' + esc(c.title) + '</h2><p class="arrival-card__lead">' + esc(c.lead) + '</p>' +
    '<ul class="plain arrival-card__lines">' +
    c.lines
      .map((l) => '<li>' + esc(l.text) + (SOURCE_TAG[l.source] ? ' <em class="arrival-card__tag">' + esc(SOURCE_TAG[l.source]) + '</em>' : '') + '</li>')
      .join('') +
    '</ul>' +
    (c.actions.length
      ? '<p class="arrival-card__actions">' +
        c.actions.map((a) => '<a class="btn-secondary" href="' + esc(a.href ?? '#') + '"' + (a.href && /^https?:/.test(a.href) ? ' rel="noopener" target="_blank"' : '') + '>' + esc(a.label) + '</a>').join(' ') +
        '</p>'
      : '') +
    '</article>'
  );
}

export function arrivalStackHtml(city: string, tripId: string, cards: readonly ArrivalCard[]): string {
  return (
    '<header><a class="back-link" href="#/trip/' + esc(tripId) + '/today">‹ Today</a><h1>Welcome to ' + esc(city) + '</h1></header>' +
    '<main class="arrival">' +
    '<p class="muted arrival__note">Everything here is saved on your phone. No connection needed.</p>' +
    '<div class="arrival-stack" role="region" aria-label="Arrival cards" tabindex="0">' +
    cards.map((c, i) => cardHtml(c, i, cards.length)).join('') +
    '</div>' +
    '<nav class="arrival-nav" aria-label="Cards">' +
    '<button type="button" class="btn-secondary" data-arrival-step="-1">Back</button>' +
    '<span class="arrival-nav__dots" aria-hidden="true">' + cards.map((_, i) => '<i data-dot="' + i + '"></i>').join('') + '</span>' +
    '<button type="button" class="btn-primary" data-arrival-step="1">Next</button></nav></main>'
  );
}

/** Buttons, arrow keys and swipe all move the same stack; the dots follow it. */
export function mountArrivalStack(root: HTMLElement): { destroy(): void } {
  const stack = root.querySelector<HTMLElement>('.arrival-stack');
  if (!stack) return { destroy() {} };
  const cards = Array.from(stack.querySelectorAll<HTMLElement>('.arrival-card'));
  const dots = Array.from(root.querySelectorAll<HTMLElement>('[data-dot]'));
  const index = (): number => Math.max(0, Math.min(cards.length - 1, Math.round(stack.scrollLeft / Math.max(1, stack.clientWidth))));
  const go = (i: number): void => {
    const t = Math.max(0, Math.min(cards.length - 1, i));
    stack.scrollTo({ left: t * stack.clientWidth, behavior: 'smooth' });
  };
  const paint = (): void => {
    const i = index();
    dots.forEach((d, k) => d.classList.toggle('is-on', k === i));
    const back = root.querySelector<HTMLButtonElement>('[data-arrival-step="-1"]');
    const next = root.querySelector<HTMLButtonElement>('[data-arrival-step="1"]');
    if (back) back.disabled = i === 0;
    if (next) next.disabled = i === cards.length - 1;
  };
  const onClick = (e: Event): void => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-arrival-step]');
    if (b) go(index() + Number(b.dataset.arrivalStep));
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowRight') go(index() + 1);
    else if (e.key === 'ArrowLeft') go(index() - 1);
  };
  root.addEventListener('click', onClick);
  stack.addEventListener('keydown', onKey);
  stack.addEventListener('scroll', paint, { passive: true });
  paint();
  return {
    destroy() {
      root.removeEventListener('click', onClick);
      stack.removeEventListener('keydown', onKey);
      stack.removeEventListener('scroll', paint);
    },
  };
}
