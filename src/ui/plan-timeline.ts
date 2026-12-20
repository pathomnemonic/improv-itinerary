// The itinerary as time that passes: a stop's collapsed height follows how
// long it lasts, and the empty stretches between stops show as quiet gaps,
// the way a calendar shows them. Gaps can carry a cue for the idea the AI
// ranked best for that time.
import type { Item } from '../core/types';
import type { DayIdea } from '../core/idea-suggest';
import { durationWords, minutesToLabel } from '../core/time';

export const PX_PER_MIN = 0.7;
const MIN_BLOCK_PX = 56;
const MAX_BLOCK_PX = 168;

/** Collapsed height for a stop: its duration, clamped so a 20 minute walk
 *  still has a tap-sized row and an all-day tour does not swallow the page. */
export function blockHeightPx(item: Item): number {
  const dur =
    item.startMin !== null && item.endMin !== null && item.endMin > item.startMin
      ? item.endMin - item.startMin
      : item.durationMin;
  if (dur === null || dur === undefined) return MIN_BLOCK_PX;
  return Math.max(MIN_BLOCK_PX, Math.min(MAX_BLOCK_PX, Math.round(dur * PX_PER_MIN)));
}

export interface Gap {
  startMin: number;
  endMin: number;
}

export const MIN_GAP_MIN = 40;

/** Free stretches between timed stops (sorted by start), ignoring ones shorter
 *  than MIN_GAP_MIN. Stops without an end are taken to last their duration or
 *  an hour. */
export function gapsBetween(timed: readonly Item[]): Map<string, Gap> {
  const out = new Map<string, Gap>();
  const placed = timed.filter((i) => i.startMin !== null).sort((a, b) => (a.startMin as number) - (b.startMin as number));
  let end = -1;
  let prev: Item | null = null;
  for (const it of placed) {
    const start = it.startMin as number;
    if (prev && start - end >= MIN_GAP_MIN) out.set(it.id, { startMin: end, endMin: start });
    const e = it.endMin ?? start + (it.durationMin ?? 60);
    if (e > end) end = e;
    prev = it;
  }
  return out;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The idea to cue in a gap: the best ranked one that fits its length and, if
 *  it carries a suggested start, starts inside the gap. */
export function cueForGap(gap: Gap, ideas: readonly DayIdea[]): DayIdea | null {
  const length = gap.endMin - gap.startMin;
  for (const d of ideas) {
    const dur = d.item.durationMin ?? 60;
    if (dur > length) continue;
    if (d.startMin !== null && (d.startMin < gap.startMin || d.startMin + dur > gap.endMin)) continue;
    return d;
  }
  return null;
}

export function gapHtml(gap: Gap, cue: DayIdea | null, dayId: string, distance?: string | null): string {
  const length = gap.endMin - gap.startMin;
  const px = Math.max(28, Math.min(120, Math.round(length * PX_PER_MIN * 0.6)));
  const at = cue ? (cue.startMin ?? gap.startMin) : gap.startMin;
  if (cue) {
    // A gap with a cue renders as a details fold: the summary carries
    // only the duration label and a chevron; the cue button sits inside
    // the body, so the resting state is compact.
    return (
      '<li class="plan-gap" style="--gap-px:' +
      px +
      'px"><details class="plan-gap__details"><summary class="plan-gap__summary"><span class="plan-gap__label">' +
      esc(durationWords(length)) +
      ' free' + (distance ? ' · ' + esc(distance) : '') +
      '</span><span class="plan-gap__chev" aria-hidden="true"></span></summary><div class="plan-gap__body">' +
      '<button type="button" class="plan-gap__cue" data-action="gap-add" data-item="' +
      esc(cue.item.id) +
      '" data-trip="' +
      esc(cue.item.tripId) +
      '" data-day="' +
      esc(dayId) +
      '" data-start="' +
      at +
      '"><span aria-hidden="true">+</span> ' +
      (cue.rank !== Infinity ? '#' + cue.rank + ' idea: ' : 'Idea: ') +
      esc(cue.item.title) +
      ' at ' +
      esc(minutesToLabel(at)) +
      '</button>' +
      '</div></details></li>'
    );
  }
  // No cue: the label alone, no fold, no chevron.
  return (
    '<li class="plan-gap" style="--gap-px:' +
    px +
    'px"><span class="plan-gap__label">' +
    esc(durationWords(length)) +
    ' free' + (distance ? ' · ' + esc(distance) : '') +
    '</span></li>'
  );
}
