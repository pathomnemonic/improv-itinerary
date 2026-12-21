// Today header (iteration 11, leg B): one compact block at the top
// of Today, shared by the Journey and List forms, stating the day's
// three operative facts in the order the traveler asks them:
//
//   Now      the current stop and the time left in it.
//   Leave by the departure fact for the next fixed start.
//   Next     the next item's name and start.
//
// ONE pure builder (buildTodayHeader) computes the three facts, and
// every surface that states them reads this builder, so they cannot
// disagree: the header mount below renders it on Today, and the
// host (app.ts) reads its plan leave by minute for the plain list's
// Prepare card (the Now screen's "When must I leave?" answer), the
// card that used to be the only place the day stated a leave by.
//
// The builder is a ui module, not core, for one reason: the Now
// fact must come from the same placement and clock the Journey's
// Now marker uses, and that placement (layoutTrack plus
// nowPlacementFor in ui/journey.ts) lives here. The builder rebuilds
// the very layout the Journey mount builds, from the same stops,
// branches, protected spans, and leave by map, and reads the
// marker's placement off it; the marker itself does not move.
//
// The departure facts come from the departure horizon's own core
// computation (core/departure-horizon.ts): the horizon warning no
// longer stands as a separate banner above the header. Its settled
// content is preserved inside the header, carried in the Next and
// Leave by lines: in the unknown travel time state the Next line IS
// the warning's reason line verbatim (the fixed start named beside
// the unverified travel time, the open span and the buffer named as
// the two intervals they are), the Leave by line is the warning's
// status ("Travel time unknown"), and the warning's one action,
// checking the travel time, is the header's action in that state.
// Where the travel time is known, the Leave by line states the
// computed minute (the horizon's own leave by arithmetic: the fixed
// start minus the travel time minus the cushion), and past it the
// horizon's overdue words, verbatim.
//
// Degradation: the header renders nothing it cannot support. Before
// the day's first stop and after its last one there is no Now
// (the marker's placement is outside every stop segment, or the
// minute falls in a gap, a fork, or a loose band, where no single
// stop holds it). With no next fixed start there is no Leave by
// and no Next. Where the travel time is unknown and the start is
// still beyond the horizon's awareness window, there is no Leave
// by line at all: the warning never stood that far out, and the
// header does not invent one closer in.

import {
  departureHorizon,
  openMinutesBeforeStop,
  type HorizonAction,
  type HorizonPhase,
  type HorizonResult,
} from '../core/departure-horizon';
import {
  leaveByMin as planLeaveByMinFor,
  nextAnchor,
  protectedSpansOf,
  timedItems,
} from '../core/derive';
import { authoredDayOrder } from '../core/day-order';
import { allInLeaveByBreakdown, type Pacing } from '../core/leaveby';
import { durationWords, minutesToLabelRelative } from '../core/time';
import { timeLeftDisplay } from '../core/time-left';
import type { Branch, Day, Item } from '../core/types';
import { fillTargetFor, layoutTrack, nowPlacementFor } from './journey';
import { shouldAnnouncePhase } from './departure-horizon';

export interface TodayHeaderInput {
  /** The day the header heads. */
  day: Day;
  /**
   * All of the day's items, exactly as the host hands them to the
   * Journey mount: the track layout (and so the Now placement) is
   * built from these, so the header's Now is the marker's Now.
   */
  items: readonly Item[];
  /**
   * The branch visible items, exactly as the day renders: the next
   * item, the open span, and the horizon all read these, as the
   * horizon mount they replace did.
   */
  visibleItems: readonly Item[];
  branches?: readonly Branch[];
  /** Now, minutes after local midnight on the day. */
  nowMin: number;
  /**
   * Whether this day IS the traveler's today. Mirrors the Journey's
   * own gating: on a fallback day (before the trip, after it) wall
   * clock minutes say nothing, so no Now fact is stated, while the
   * Next and Leave by facts keep the horizon's existing behavior.
   * Absent means today.
   */
  isToday?: boolean;
  /**
   * Travel minutes to the next item, from the travel time seam, or
   * null when unknown. Null is a first class input: it selects the
   * horizon's unknown state, and no leave by time is derived.
   */
  travelMin: number | null;
  /** The default all in lead, for items carrying none of their own. */
  defaultBufferMin: number;
  /** Traveler pacing; scales the cushion and the plan lead. */
  pacing: Pacing;
}

export interface TodayHeaderNow {
  item: Item;
  /**
   * Minutes left in the stop, against a span somebody measured
   * (an end, a leave by, or a duration). Null when the stop has
   * none of those: its drawn end is display only geometry, and
   * no remainder is stated for it.
   */
  remainingMin: number | null;
  /**
   * How far through the stop the clock is, 0 to 1, against the same
   * measured span the remainder uses. Null exactly when remainingMin
   * is null: no measured span, no fill. Drives the hero's progress
   * track; never a countdown the traveler is asked to act on.
   */
  progress: number | null;
  /** The row's text: "<title> · <duration> left", or the title
   *  alone when no remainder can honestly be stated. */
  text: string;
}

export interface TodayHeaderNext {
  item: Item;
  startMin: number;
  /**
   * The row's text. Ordinarily "<title> · starts <time>"; in the
   * unknown travel time state it is the horizon warning's reason
   * line verbatim, which leads with the same name and start and
   * carries the open span and the buffer beside them.
   */
  text: string;
}

export type TodayHeaderLeaveBy =
  | {
      kind: 'known';
      leaveByMin: number;
      overdueMin: number;
      /** The row's text: the leave by time, or the horizon's overdue words. */
      text: string;
    }
  | {
      kind: 'unknown';
      /** The row's text: the horizon warning's status, verbatim. */
      text: string;
    };

export interface TodayHeaderRow {
  key: 'now' | 'leaveBy' | 'next';
  label: 'Now' | 'Leave by' | 'Next';
  text: string;
}

export interface TodayHeaderFacts {
  now: TodayHeaderNow | null;
  next: TodayHeaderNext | null;
  leaveBy: TodayHeaderLeaveBy | null;
  /** The rows to render, in the order Now, Leave by, Next. */
  rows: TodayHeaderRow[];
  /** The departure horizon's own result, for its phase and action. */
  horizon: HorizonResult;
  /** The action the header offers, if any (the horizon's). */
  action: HorizonAction;
  /**
   * The plan's own leave by for the next anchor (the all in lead
   * derivation every surface shares, core/derive leaveByMin over
   * core/leaveby's all in lead): the minute the plain list's
   * Prepare card states, read from this builder so the card and
   * the header share one source. Null when there is no next anchor
   * or it carries no start.
   */
  leaveByPlan: { itemId: string; leaveByMin: number } | null;
  /** The screen reader's sentence for the whole header. */
  ariaLabel: string;
}

/**
 * The Journey's own stop order (its visibleStops uses
 * authoredDayOrder): dropped items are off the day, and the shared
 * day order rule applies to the rest. Rebuilt here so the layout
 * the builder reads is the layout the Journey draws.
 */
function trackStops(items: readonly Item[]): Item[] {
  return authoredDayOrder(
    items.filter((i) => i.status !== 'dropped'),
  );
}

export function buildTodayHeader(input: TodayHeaderInput): TodayHeaderFacts {
  const { day, nowMin } = input;
  const visible = input.visibleItems;

  // The plan leave by belongs to the next anchor exactly as the
  // host has always picked it (derive.nextAnchor over the visible
  // items): the Prepare card's minute, from this builder now.
  const anchorPick = nextAnchor([...visible], nowMin);
  const planMinute =
    anchorPick !== null
      ? planLeaveByMinFor(anchorPick, input.defaultBufferMin, input.pacing)
      : null;
  const leaveByPlan =
    anchorPick !== null && planMinute !== null
      ? { itemId: anchorPick.id, leaveByMin: planMinute }
      : null;

  // Next: the next item whose fixed start is still ahead. The
  // anchor pick is ordinarily that item (it is the fact Up Next
  // leads with); when the pick has already started it is the
  // current stop's business, not the next fact, and the next fact
  // advances to the first timed item starting after now.
  let nextItem: Item | null = anchorPick;
  if (nextItem !== null && nextItem.startMin !== null && nextItem.startMin <= nowMin) {
    nextItem =
      timedItems([...visible]).find((i) => (i.startMin ?? 0) > nowMin) ?? null;
  }
  if (nextItem !== null && nextItem.startMin === null) nextItem = null;

  // The buffer is the shared breakdown figure (the one all in lead
  // derivation), exactly the figure the horizon mount received, so
  // the header and the leg card's leave by breakdown state the same
  // buffer for the same stop.
  const bufferMin =
    nextItem !== null
      ? allInLeaveByBreakdown(nextItem, input.defaultBufferMin, input.pacing).bufferMin
      : input.defaultBufferMin;
  const openBeforeMin =
    nextItem !== null ? openMinutesBeforeStop([...visible], nextItem) : null;
  const horizon = departureHorizon({
    targetTitle: nextItem !== null ? nextItem.title : null,
    startMin: nextItem !== null ? nextItem.startMin : null,
    travelMin: input.travelMin,
    bufferMin,
    openBeforeMin,
    nowMin,
  });

  let leaveBy: TodayHeaderLeaveBy | null = null;
  let next: TodayHeaderNext | null = null;
  if (nextItem !== null && nextItem.startMin !== null) {
    const startMin = nextItem.startMin;
    if (horizon.phase === 'unknown') {
      // The warning, folded in: the Leave by line is its status and
      // the Next line is its reason, both verbatim, so the fixed
      // start stands beside the unverified travel time and both
      // intervals are named, exactly as settled.
      // Unknown travel time is not shown at all: no "Leave by" line, no
      // warning label, no action. The Next line alone says what is coming.
      next = {
        item: nextItem,
        startMin,
        text: nextItem.title + ' · starts ' + minutesToLabelRelative(startMin),
      };
    } else {
      next = {
        item: nextItem,
        startMin,
        text: nextItem.title + ' · starts ' + minutesToLabelRelative(startMin),
      };
      if (input.travelMin !== null) {
        // The horizon's own arithmetic: the fixed start minus the
        // travel time minus the cushion. Stated at any distance:
        // the header answers the question the bar only warms up
        // for, and the minute is a fact the plan holds either way.
        const leaveByMin = startMin - input.travelMin - bufferMin;
        leaveBy =
          horizon.phase === 'overdue'
            ? {
                kind: 'known',
                leaveByMin,
                overdueMin: horizon.overdueMin,
                text: horizon.label,
              }
            : {
                kind: 'known',
                leaveByMin,
                overdueMin: 0,
                text: minutesToLabelRelative(leaveByMin),
              };
      }
      // Travel unknown and the start beyond the awareness window:
      // the horizon is dormant and the header states no Leave by,
      // rather than inventing one the warning itself would not.
    }
  }

  // Now: the marker's placement over the marker's layout. Only a
  // stop segment holds a current stop; a gap, a fork, a loose band,
  // and the before / after placements state no Now.
  let now: TodayHeaderNow | null = null;
  if (input.isToday !== false) {
    const stops = trackStops(input.items);
    const leaveByByItemId: Record<string, number> = {};
    for (const item of input.items) {
      const lb = planLeaveByMinFor(item, input.defaultBufferMin, input.pacing);
      if (lb !== null) leaveByByItemId[item.id] = lb;
    }
    const layout = layoutTrack({
      stops,
      branches: input.branches,
      protectedSpans: protectedSpansOf(day),
      leaveByByItemId,
    });
    const placement = nowPlacementFor(layout, nowMin);
    if (placement.type === 'segment') {
      const seg = layout.segments[placement.index];
      if (seg.type === 'stop') {
        const item = stops[seg.stopIndex];
        const remainingMin = seg.endMin - nowMin;
        if (item && remainingMin > 0) {
          // A remainder is stated only against a measured span:
          // when the stop has no end, no leave by, and no duration,
          // fillTargetFor is null and the segment's end is the
          // layout's display only fallback (start plus 30), so the
          // Now fact names the stop and states no time left.
          const measured = fillTargetFor(item, leaveByByItemId[item.id]);
          now =
            measured === null
              ? { item, remainingMin: null, progress: null, text: item.title }
              : {
                  item,
                  remainingMin,
                  progress:
                    seg.endMin > seg.startMin
                      ? Math.min(1, Math.max(0, (nowMin - seg.startMin) / (seg.endMin - seg.startMin)))
                      : null,
                  text: item.title + ' · ' + durationWords(remainingMin) + ' left',
                };
        }
      }
    }
  }

  const rows: TodayHeaderRow[] = [];
  if (now !== null) rows.push({ key: 'now', label: 'Now', text: now.text });
  if (leaveBy !== null) rows.push({ key: 'leaveBy', label: 'Leave by', text: leaveBy.text });
  if (next !== null) rows.push({ key: 'next', label: 'Next', text: next.text });

  return {
    now,
    next,
    leaveBy,
    rows,
    horizon,
    action: horizon.action === 'check-travel-time' ? null : horizon.action,
    leaveByPlan,
    ariaLabel:
      rows.map((r) => r.label + ': ' + r.text).join('. ') +
      '',
  };
}

// --- The mount ---------------------------------------------------------------
// Framework free, all text through textContent (titles are user
// content). One compact block: a row per fact the builder could
// support, the row's label in the settled words (Now, Leave by,
// Next), and the horizon's action where the horizon offers one.
// Announcements follow the horizon mount's discipline: a visually
// hidden live region speaks only when the departure phase itself
// changes (into hot, overdue, or unknown), never a per minute
// countdown, and the first render seeds silently.

export interface TodayHeaderOptions {
  /** Prebuilt facts (the host builds them; it needs the plan leave
   *  by for the Prepare card besides). Wins over input. */
  facts?: TodayHeaderFacts;
  /** Raw builder input; buildTodayHeader runs here when no facts
   *  are supplied. */
  input?: TodayHeaderInput;
  /** Called when the traveler taps the header's offered action. */
  onAction?: (action: Exclude<HorizonAction, null>) => void;
}

export interface TodayHeaderHandle {
  update: (next: TodayHeaderOptions) => void;
  destroy: () => void;
}

// The tag swings once when the app first shows it, not on every redraw.
let tagHasSwung = false;

export function mount(container: HTMLElement, options: TodayHeaderOptions): TodayHeaderHandle {
  let state: TodayHeaderOptions = { ...options };
  let destroyed = false;
  const root = document.createElement('section');
  root.className = 'today-header';
  if (!tagHasSwung) root.setAttribute('data-swing', 'true');
  tagHasSwung = true;
  root.setAttribute('aria-label', 'Now, leave by, and next');
  const announcer = document.createElement('span');
  announcer.className = 'today-header__announcer';
  announcer.setAttribute('role', 'status');
  announcer.setAttribute('aria-live', 'polite');
  announcer.style.position = 'absolute';
  announcer.style.width = '1px';
  announcer.style.height = '1px';
  announcer.style.overflow = 'hidden';
  announcer.style.clipPath = 'inset(50%)';
  announcer.style.whiteSpace = 'nowrap';
  container.appendChild(root);
  let lastPhase: HorizonPhase | null = null;
  let announcedOnce = false;

  const facts = (): TodayHeaderFacts =>
    state.facts ?? buildTodayHeader(state.input as TodayHeaderInput);

  function actionButton(
    text: string,
    action: Exclude<HorizonAction, null>,
    primary?: boolean,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'today-header__action' + (primary ? ' btn-primary' : '');
    // The action names the button across renders, so focus can be
    // restored to the same action after a rebuild (below).
    btn.dataset.action = action;
    btn.textContent = text;
    btn.addEventListener('click', () => {
      state.onAction?.(action);
    });
    return btn;
  }

  function render(): void {
    if (destroyed) return;
    const data = facts();
    // A render rebuilds every node; if the traveler's focus sits
    // on one of the header's action buttons (the only focusable
    // elements this mount renders), remember which action so
    // focus lands back on its replacement instead of being
    // dropped to the page top, the Journey's discipline.
    const active = document.activeElement as HTMLElement | null;
    const focusAction =
      active && root.contains(active) ? (active.dataset?.action ?? null) : null;
    root.replaceChildren();
    root.hidden = data.rows.length === 0;
    root.setAttribute('aria-label', data.ariaLabel || 'Now, leave by, and next');
    for (const row of data.rows) {
      const line = document.createElement('p');
      line.className =
        'today-header__row today-header__row--' +
        row.key +
        (row.key === 'leaveBy' && data.action === 'check-travel-time' ? ' today-header__row--unknown' : '');
      const label = document.createElement('span');
      label.className = 'today-header__label';
      label.textContent = row.label;
      const text = document.createElement('span');
      text.className = 'today-header__text';
      const sepAt = row.key === 'now' ? row.text.indexOf(' \u00b7 ') : -1;
      if (sepAt > 0) {
        // Name first, time left on its own line. The separator stays in the
        // text for screen readers and copy, and is hidden by the stylesheet.
        const sub = document.createElement('span');
        sub.className = 'today-header__sub';
        const sep = document.createElement('span');
        sep.className = 'today-header__sep';
        sep.textContent = ' \u00b7 ';
        const rest = document.createElement('span');
        rest.textContent = row.text.slice(sepAt + 3);
        // The time left is the one giant answer: a numeral drawn at display scale, with the plain
        // sentence kept for screen readers and copy (the stylesheet hides it from the eye).
        const big = row.key === 'now' && data.now !== null ? timeLeftDisplay(data.now.remainingMin) : null;
        if (big) {
          // Drawn by the stylesheet from these two attributes, so the row's text stays the plain sentence.
          rest.className = 'sr-only';
          sub.classList.add('today-header__sub--big');
          sub.dataset.big = big.big;
          sub.dataset.unit = big.unit;
          sub.append(sep, rest);
        } else {
          sub.append(sep, rest);
        }
        const name = document.createElement('span');
        name.textContent = row.text.slice(0, sepAt);
        text.append(name, sub);
      } else {
        text.textContent = row.text;
      }
      line.append(label, text);
      if (row.key === 'now' && data.now !== null && data.now.progress !== null) {
        // The stop's progress as a thin fill under its title: a quiet
        // picture of how much of the stop has gone, announced to
        // assistive tech as a plain percentage.
        const pct = Math.round(data.now.progress * 100);
        const track = document.createElement('span');
        track.className = 'today-header__progress';
        track.setAttribute('role', 'progressbar');
        track.setAttribute('aria-label', 'Time gone in this stop');
        track.setAttribute('aria-valuemin', '0');
        track.setAttribute('aria-valuemax', '100');
        track.setAttribute('aria-valuenow', String(pct));
        const fill = document.createElement('span');
        fill.className = 'today-header__progress-fill';
        fill.style.width = pct + '%';
        track.appendChild(fill);
        // The path: a marker where the stop has got to, and the next stop waiting at the far end.
        const dot = document.createElement('span');
        dot.className = 'today-header__progress-dot';
        dot.setAttribute('aria-hidden', 'true');
        dot.style.left = pct + '%';
        const end = document.createElement('span');
        end.className = 'today-header__progress-end';
        end.setAttribute('aria-hidden', 'true');
        track.append(dot, end);
        line.appendChild(track);
      }
      if (row.key === 'leaveBy' && data.action === 'check-travel-time') {
        line.appendChild(actionButton('Check the travel time', 'check-travel-time', true));
      }
      if (row.key === 'leaveBy' && data.action === 'skip') {
        line.appendChild(actionButton('Skip this stop', 'skip'));
        line.appendChild(actionButton('Work it out again', 'recalculate'));
      }
      root.appendChild(line);
    }
    root.appendChild(announcer);
    // The first render seeds the announcer's memory silently, the
    // horizon mount's rule: the traveler just opened the view and
    // is reading the header itself.
    if (!announcedOnce) {
      announcedOnce = true;
      lastPhase = data.horizon.phase;
    } else if (shouldAnnouncePhase(lastPhase, data.horizon.phase)) {
      announcer.textContent = data.horizon.ariaLabel;
      lastPhase = data.horizon.phase;
    } else {
      lastPhase = data.horizon.phase;
    }
    if (focusAction !== null) {
      const buttons = root.querySelectorAll<HTMLButtonElement>('button[data-action]');
      const match = Array.from(buttons).find((b) => b.dataset.action === focusAction);
      if (match) match.focus();
    }
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = { ...next };
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}
