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

import type { DayStrip } from '../core/day-strip';

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

/** The strip under the card: a quiet baseline, the sun's arc over it, a dot per
 *  stop, a marker for now. The label says it in words; the drawing is for the eye. */
export function dayStripHtml(strip: DayStrip): string {
  const W = 300;
  const H = 56;
  const base = 44;
  const x = (p: number): string => (clamp01(p) * W).toFixed(1);
  let arc = '';
  if (strip.sun) {
    const a = clamp01(strip.sun.riseX) * W;
    const b = clamp01(strip.sun.setX) * W;
    if (b - a > 8) {
      const mid = (a + b) / 2;
      arc = '<path class="dstrip__arc" d="M' + a.toFixed(1) + ' ' + base + ' Q' + mid.toFixed(1) + ' ' + (base - 56) + ' ' + b.toFixed(1) + ' ' + base + '"/>';
      if (strip.nowX !== null && strip.sun.sunUp) {
        const t = clamp01((strip.nowX * W - a) / (b - a));
        const sx = a + (b - a) * t;
        const sy = (1 - t) * (1 - t) * base + 2 * (1 - t) * t * (base - 56) + t * t * base;
        arc += '<circle class="dstrip__sun" cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="5"/>';
      }
    }
  }
  const dots = strip.dots
    .map((d) => '<circle class="dstrip__dot' + (d.past ? ' dstrip__dot--past' : '') + '" cx="' + x(d.x) + '" cy="' + base + '" r="3.5"/>')
    .join('');
  const now = strip.nowX !== null ? '<line class="dstrip__now" x1="' + x(strip.nowX) + '" x2="' + x(strip.nowX) + '" y1="' + (base - 10) + '" y2="' + (base + 8) + '"/>' : '';
  return (
    '<svg class="dstrip" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(strip.label) + '" preserveAspectRatio="xMidYMid meet">' +
    arc + '<line class="dstrip__base" x1="0" x2="' + W + '" y1="' + base + '" y2="' + base + '"/>' + dots + now + '</svg>'
  );
}
