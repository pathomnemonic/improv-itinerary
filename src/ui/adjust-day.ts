// Adjust my day: the hero of Today. One prominent button opens one panel
// that asks what happened, proposes a revised day, shows what changes, what
// stays and why, and lets the person undo it. Presentation only: the
// proposal comes from core/adjust-day.ts, and app.ts applies it.

import type { Day, Item } from '../core/types';
import { voiceNoteHtml } from './mascot';
import {
  IMPORTANCE_LABEL,
  TIME_FLEX_LABEL,
  importanceOf,
  importanceIsOwn,
  skipOrder,
  timeFlexOf,
  type AdjustProposal,
} from '../core/adjust-day';
import { hasCutOrderSignal } from '../core/cut-order';
import { minutesToLabel } from '../core/time';

export type AdjustStep = 'choose' | 'review';

export interface AdjustState {
  tripId: string;
  dayId: string;
  step: AdjustStep;
  /** Chosen situation kind while reviewing. */
  kind?: 'late' | 'short' | 'skip' | 'ease' | 'add';
  addTitle?: string;
  addStartMin?: number;
  addDurationMin?: number;
  easeReason?: 'rain' | 'tired' | 'heavy';
  lateMin?: number;
  untilMin?: number;
  skipId?: string;
}

export interface AdjustApplied {
  tripId: string;
  dayId: string;
  headline: string;
  historyId: string | null;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The hero: the biggest, plainest control on Today. */
export function adjustHeroHtml(tripId: string, dayId: string): string {
  return (
    '<section class="adjust-hero" aria-label="Adjust my day">' +
    '<button type="button" class="adjust-hero__btn" data-action="adjust-open" data-trip="' + esc(tripId) + '" data-day="' + esc(dayId) + '">' +
    '<span class="adjust-hero__title">Plans changed?</span>' +
    '<span class="adjust-hero__sub">Adjust my day</span>' +
    '</button></section>'
  );
}

function chip(action: string, attrs: string, label: string): string {
  return '<button type="button" class="adjust-chip" data-action="' + action + '" ' + attrs + '>' + esc(label) + '</button>';
}

function timeValue(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}

/** Wraps adjust content in the bottom sheet host markup. */
export function adjustSheetHtml(innerHtml: string): string {
  return (
    '<div class="sheet adjust-sheet" id="adjust-sheet" role="dialog" aria-modal="true" aria-label="Adjust my day">' +
    '<div class="sheet__scrim"></div>' +
    '<div class="sheet__panel"><div class="sheet__handle"></div>' +
    innerHtml +
    '</div></div>'
  );
}

/** Step one: what happened. */
export function adjustChooseHtml(day: Day, items: Item[], nowMin: number, behindMin: number): string {
  const lates = [15, 30, 45, 60, 90];
  const defaultUntil = Math.min(1380, Math.max(nowMin + 120, nowMin + 30));
  const dayItems = items.filter((i) => i.dayId === day.id);
  const order = skipOrder(day, dayItems);
  const hasSignal = hasCutOrderSignal(day, dayItems);
  const skipRows = order
    .slice(0, 6)
    .map(
      (i) =>
        '<li><button type="button" class="adjust-skip" data-action="adjust-pick" data-kind="skip" data-item="' + esc(i.id) + '">' +
        '<span class="adjust-skip__title">' + esc(i.title) + '</span>' +
        (hasSignal || importanceIsOwn(i)
          ? '<span class="adjust-skip__meta">' + esc(IMPORTANCE_LABEL[importanceOf(i, day.date)]) + '</span>'
          : '') +
        '</button></li>',
    )
    .join('');
  return (
    '<section class="adjust-panel card" aria-label="Adjust my day">' +
    '<div class="adjust-panel__head"><h2>What happened?</h2>' +
    '<button type="button" class="btn-tertiary" data-action="adjust-close">Close</button></div>' +
    '<p class="muted">Pick one. You will see exactly what changes before anything does, and you can undo it.</p>' +
    '<div class="adjust-block"><h3>I am running late</h3>' +
    (behindMin > 0 ? '<p class="muted">You look about ' + behindMin + ' minutes behind the plan.</p>' : '') +
    '<div class="adjust-chips">' +
    (behindMin > 0 && !lates.includes(behindMin) ? chip('adjust-pick', 'data-kind="late" data-min="' + behindMin + '"', behindMin + ' min (as I am)') : '') +
    lates.map((m) => chip('adjust-pick', 'data-kind="late" data-min="' + m + '"', m + ' min')).join('') +
    '</div></div>' +
    '<div class="adjust-block"><h3>The day does not suit me</h3>' +
    '<div class="adjust-chips">' +
    chip('adjust-pick', 'data-kind="ease" data-reason="rain"', 'It is raining') +
    chip('adjust-pick', 'data-kind="ease" data-reason="tired"', 'I am tired') +
    chip('adjust-pick', 'data-kind="ease" data-reason="heavy"', 'Make this day lighter') +
    '</div></div>' +
    '<div class="adjust-block"><h3>I found something to do</h3>' +
    '<div class="adjust-add"><label class="sr-only" for="adjust-add-title">What is it</label>' +
    '<input id="adjust-add-title" type="text" maxlength="80" placeholder="What is it?" autocomplete="off" />' +
    '<label class="sr-only" for="adjust-add-time">Start</label>' +
    '<input id="adjust-add-time" type="time" autocomplete="off" value="' + timeValue(Math.min(1320, nowMin + 60)) + '" />' +
    '<label class="sr-only" for="adjust-add-dur">How long</label>' +
    '<select id="adjust-add-dur" autocomplete="off"><option value="30">30 min</option><option value="60" selected>1 hour</option><option value="90">1.5 hours</option><option value="120">2 hours</option></select>' +
    '<button type="button" class="btn-secondary" data-action="adjust-pick" data-kind="add">See the plan</button></div></div>' +
    '<div class="adjust-block"><h3>I need to be done by</h3>' +
    '<div class="adjust-until"><label class="sr-only" for="adjust-until-time">Done by</label>' +
    '<input id="adjust-until-time" type="time" autocomplete="off" value="' + timeValue(defaultUntil) + '" />' +
    '<button type="button" class="btn-secondary" data-action="adjust-pick" data-kind="short">See the plan</button></div></div>' +
    '<div class="adjust-block"><h3>Skip something</h3>' +
    (skipRows
      ? (hasSignal
          ? '<p class="muted">Most skippable first.</p>'
          : '') +
        '<ul class="plain adjust-skip-list">' + skipRows + '</ul>'
      : '<p class="muted">Everything left today is booked or marked must do.</p>') +
    '</div>' +
    '<p class="adjust-ai"><button type="button" class="btn-tertiary" data-action="adjust-ask-ai" data-day="' + esc(day.id) + '">Ask my AI instead</button> <span class="muted">Copies today\u2019s plan to paste into your own AI chat.</span></p></section>'
  );
}

/** Step two: the proposed day. What changes, what stays, and why. */
export function adjustReviewHtml(p: AdjustProposal): string {
  const moves = p.moves
    .map(
      (m) =>
        '<li class="adjust-row adjust-row--move"><b>' + esc(m.title) + '</b>' +
        '<span class="adjust-row__what">' + esc(minutesToLabel(m.fromStartMin)) + ' to ' + esc(minutesToLabel(m.toStartMin)) + '</span>' +
        '<span class="adjust-row__why">' + esc(m.why) + '</span></li>',
    )
    .join('');
  const skips = p.skips
    .map(
      (s) =>
        '<li class="adjust-row adjust-row--skip"><b>' + esc(s.title) + '</b>' +
        '<span class="adjust-row__what">Skipped, kept in Backup plans</span>' +
        '<span class="adjust-row__why">' + esc(s.why) + '</span></li>',
    )
    .join('');
  const stays = p.stays
    .map(
      (s) =>
        '<li class="adjust-row"><b>' + esc(s.title) + '</b><span class="adjust-row__why">' + esc(s.why) + '</span></li>',
    )
    .join('');
  const skipped = new Set(p.skips.map((x) => x.itemId));
  const moved = new Map(p.moves.map((m) => [m.itemId, m] as const));
  const dayAfter = p.items
    .filter((i) => i.dayId === p.dayId && (i.status === 'planned' || skipped.has(i.id)) && !i.branchId)
    .sort((a, b) => (a.startMin ?? 1e6) - (b.startMin ?? 1e6) || a.sortOrder - b.sortOrder)
    .map((i) => {
      const mv = moved.get(i.id);
      const gone = skipped.has(i.id);
      const when = i.startMin === null ? 'Anytime' : minutesToLabel(i.startMin);
      return (
        '<li class="adjust-after__row' + (gone ? ' is-skipped' : '') + (mv ? ' is-moved' : '') + '">' +
        '<span class="adjust-after__time">' + esc(gone ? 'Skipped' : when) + '</span>' +
        '<span class="adjust-after__title">' + esc(i.title) + '</span>' +
        (mv ? '<span class="adjust-after__was">was ' + esc(minutesToLabel(mv.fromStartMin)) + '</span>' : '') +
        '</li>'
      );
    })
    .join('');
  return (
    '<section class="adjust-panel card" aria-label="Your revised day">' +
    '<div class="adjust-panel__head"><h2>Your revised day</h2>' +
    '<button type="button" class="btn-tertiary" data-action="adjust-close">Close</button></div>' +
    '<p class="adjust-headline" role="status">' + esc(p.headline) + '</p>' +
    (p.load.before.stops > 0 ? '<p class="muted adjust-energy">Energy ' + p.load.before.score + (p.load.after.score !== p.load.before.score ? ' to ' + p.load.after.score : '') + ' of ' + p.load.after.budget + '.</p>' : '') +
    (p.situation.type === 'late'
      ? '<p class="adjust-step" role="group" aria-label="Minutes late">' +
        '<button type="button" class="btn-tertiary" data-action="adjust-late-step" data-step="-15" aria-label="15 minutes less">\u2212 15</button>' +
        '<span class="adjust-step__now">' + p.situation.minutes + ' min late</span>' +
        '<button type="button" class="btn-tertiary" data-action="adjust-late-step" data-step="15" aria-label="15 minutes more">+ 15</button></p>'
      : '') +
    (p.notes.length ? '<ul class="plain adjust-notes">' + p.notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') +
    (moves ? '<h3>Moves</h3><ul class="plain adjust-list">' + moves + '</ul>' : '') +
    (skips ? '<h3>Skipped</h3><ul class="plain adjust-list">' + skips + '</ul>' : '') +
    (stays ? '<details class="adjust-stays"' + (moves || skips ? '' : ' open') + '><summary>What stays (' + p.stays.length + ')</summary><ul class="plain adjust-list">' + stays + '</ul></details>' : '') +
    (dayAfter ? '<details class="adjust-after"><summary>The whole day after this</summary><ol class="plain adjust-after__list">' + dayAfter + '</ol></details>' : '') +
    (p.routed ? '<p class="muted adjust-source">Walking time between stops comes from map routing.</p>' : '') +
    '<p class="adjust-actions">' +
    (p.changed
      ? '<button type="button" class="btn-primary" data-action="adjust-apply">Use this day</button>'
      : '') +
    '<button type="button" class="btn-secondary" data-action="adjust-back">Change what happened</button></p>' +
    '</section>'
  );
}

/** After applying: the confirmation, with the undo. */
export function adjustAppliedHtml(a: AdjustApplied): string {
  return voiceNoteHtml(
    'ready',
    '<p class="adjust-headline">Done. ' + esc(a.headline) + '</p>' +
      '<p class="adjust-actions"><button type="button" class="btn-secondary" data-action="adjust-undo">Undo this change</button>' +
      '<button type="button" class="btn-tertiary" data-action="adjust-close">Dismiss</button></p>',
    'adjust-panel adjust-panel--done card',
  );
}

/** A small read of how an item counts, for item editors and rows. */
export function howItCountsLine(item: Item, date?: string): string {
  return TIME_FLEX_LABEL[timeFlexOf(item)] + ' · ' + IMPORTANCE_LABEL[importanceOf(item, date)];
}
