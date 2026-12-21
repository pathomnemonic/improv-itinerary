// Draws the one glance card (core/glance-card.ts) as markup: a ring with the
// count inside it, the block, one quiet line. Every state also has its word,
// so colour is never the only signal. Surfaces size it with CSS; the markup is
// the same everywhere.
import type { GlanceCard } from '../core/glance-card';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const STATE_WORD: Record<GlanceCard['tone'], string> = { next: 'Up next', now: 'Now', leave: 'Time to leave', done: 'All done', idle: 'Resting' };
const R = 44;
const C = 2 * Math.PI * R;

export function glanceCardHtml(card: GlanceCard): string {
  const fill = card.progress === null ? 0 : Math.max(0, Math.min(1, card.progress));
  const ring =
    '<svg class="gcard__ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="gcard__track" cx="50" cy="50" r="' + R + '"/>' +
    '<circle class="gcard__fill" cx="50" cy="50" r="' + R + '" stroke-dasharray="' + (C * fill).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 50 50)"/></svg>';
  const count = card.count
    ? '<span class="gcard__num">' + card.count.value + '</span><span class="gcard__unit">' + card.count.unit + '</span>'
    : '<span class="gcard__word">' + esc(STATE_WORD[card.tone]) + '</span>';
  return (
    '<article class="gcard gcard--' + card.tone + '" aria-label="' + esc(card.oneLine) + '">' +
    '<div class="gcard__dial">' + ring + '<div class="gcard__count">' + count + '</div></div>' +
    '<div class="gcard__words">' +
    (card.kicker ? '<p class="gcard__kicker">' + esc(card.kicker) + '</p>' : '') +
    '<h2 class="gcard__head">' + esc(card.headline) + '</h2>' +
    (card.count ? '<p class="gcard__verb">' + card.count.value + ' ' + card.count.unit + ' ' + card.count.verb + '</p>' : '') +
    (card.detail ? '<p class="gcard__detail">' + esc(card.detail) + '</p>' : '') +
    '</div></article>'
  );
}
