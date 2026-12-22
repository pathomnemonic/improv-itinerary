// Adjust my day: the one way to answer "the day went sideways".
//
// The traveler says what happened (running late, only have until a time,
// want to skip one thing) and this module proposes a revised day BEFORE
// anything is written: what moves, what is skipped, what stays and why,
// with travel time and buffers counted inside the day. Applying records
// one undo (the same ReflowUndo the other disruption flows use), so the
// whole change can be taken back.
//
// Two item fields drive it (core/types.ts, a deliberate Dec 6 2026
// change): timeFlex (how fixed the time is) and importance (how much it
// matters). Absent fields fall back to the item's kind, so a trip written
// before they existed behaves sensibly:
//   booking  fixed   must
//   anchor   movable want
//   bench    loose   nice   (want when the AI ranked it first for the day)
//
// Rules, in order of strength:
//   1. Fixed items never move and are never skipped for the traveler.
//   2. Must items are never skipped by the proposal; if they cannot fit it
//      says so plainly instead of dropping them.
//   3. Everything else is skipped lowest importance first, then the
//      loosest time first, then the traveler's cut order and the AI's
//      rank, so the skip order follows what matters, not just what is
//      booked.
//   4. Skipped items are never deleted: they go to Backup plans (status
//      'dropped') and the undo puts them back.
//
// Purity: inputs are never mutated.

import { dayLoad, LEVEL_LABEL, type DayLoad } from './energy';
import type { Day, Importance, Item, ItemEvent, TimeFlex } from './types';
import { newId } from './types';
import { isTimed, visibleUnderBranch } from './derive';
import { reflowDay, type ReflowUndo, type ReflowUndoEntry } from './reflow';
import { effectiveCutOrder, hasCutOrderSignal } from './cut-order';
import { scaleBufferMinutes, type Pacing } from './leaveby';
import { minutesToLabel } from './time';
import { closedOnDate } from './closed-days';
import { habitScore, type SkipHabits } from './skip-habits';

export const TIME_FLEX_LABEL: Record<TimeFlex, string> = {
  fixed: 'Set time',
  movable: 'Can slide',
  loose: 'Anytime',
};
export const TIME_FLEX_HELP: Record<TimeFlex, string> = {
  fixed: 'Someone else set this time (a booking or ticket). It never moves.',
  movable: 'The time is your own plan. It can slide later if the day runs behind.',
  loose: 'No real time. It fits wherever there is room.',
};
export const IMPORTANCE_LABEL: Record<Importance, string> = {
  must: 'Must do',
  want: 'Want to',
  nice: 'If there is time',
};
export const IMPORTANCE_HELP: Record<Importance, string> = {
  must: 'The day is not the same without it. Never skipped for you.',
  want: 'You want it. Skipped only after the nice to haves.',
  nice: 'A bonus. Skipped first when time runs short.',
};

/** How fixed the item's time is: its own field, else the kind's default. */
export function timeFlexOf(item: Item): TimeFlex {
  if (item.timeFlex) return item.timeFlex;
  if (item.kind === 'booking') return 'fixed';
  if (item.kind === 'anchor') return 'movable';
  return 'loose';
}

/** How much the item matters: its own field, else the kind's default. */
export function importanceOf(item: Item, date?: string): Importance {
  if (item.importance) return item.importance;
  if (item.kind === 'booking') return 'must';
  if (item.kind === 'anchor') return 'want';
  const rank = date ? item.suggest?.find((s) => s.date === date)?.rank : undefined;
  return rank === 1 ? 'want' : 'nice';
}

/** True when the item's importance comes from its own stored field, not a kind default. */
export function importanceIsOwn(item: Item): boolean {
  return item.importance !== null && item.importance !== undefined;
}

const IMPORTANCE_ORDER: Record<Importance, number> = { nice: 0, want: 1, must: 2 };
const FLEX_ORDER: Record<TimeFlex, number> = { loose: 0, movable: 1, fixed: 2 };

/** An item the proposal may skip: planned, not fixed, not a must. */
export function isSkippable(item: Item): boolean {
  return item.status === 'planned' && timeFlexOf(item) !== 'fixed' && importanceOf(item) !== 'must';
}

/**
 * The day's skippable items in the order they would go: lowest importance
 * first, then loosest time, then the traveler's cut order, then the AI's
 * rank (worst first), then the order they sit on the day.
 */
export function skipOrder(day: Day, items: Item[], habits?: SkipHabits): Item[] {
  const cut = effectiveCutOrder(day, items);
  const cutIndex = new Map(cut.map((i, idx) => [i.id, idx] as const));
  return items
    .filter((i) => i.dayId === day.id && isSkippable(i))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      // Likely shut today goes first: there is no point walking there.
      const sa = closedOnDate(a.item, day.date)?.closed ? 0 : 1;
      const sb = closedOnDate(b.item, day.date)?.closed ? 0 : 1;
      if (sa !== sb) return sa - sb;
      const ia = IMPORTANCE_ORDER[importanceOf(a.item, day.date)];
      const ib = IMPORTANCE_ORDER[importanceOf(b.item, day.date)];
      if (ia !== ib) return ia - ib;
      const fa = FLEX_ORDER[timeFlexOf(a.item)];
      const fb = FLEX_ORDER[timeFlexOf(b.item)];
      if (fa !== fb) return fa - fb;
      // Habits sit before the automatic cut order but never override one the
      // traveler set themselves.
      if (habits && !(day.cutOrder && day.cutOrder.length > 0)) {
        const ha = habitScore(habits, a.item.title);
        const hb = habitScore(habits, b.item.title);
        if (ha !== hb) return hb - ha;
      }
      const ca = cutIndex.get(a.item.id) ?? Infinity;
      const cb = cutIndex.get(b.item.id) ?? Infinity;
      if (ca !== cb) return ca - cb;
      return (b.item.startMin ?? 0) - (a.item.startMin ?? 0) || a.index - b.index;
    })
    .map(({ item }) => item);
}

// --- travel and buffers ----------------------------------------------------

/** Minutes to allow between two stops: from their coordinates when both
 *  are known (about 4 minutes a kilometre by foot or transit, plus 5 to
 *  get out the door), else a flat 10. Never guessed finer than that. */
export function travelBetweenMin(a: Item, b: Item, pacing: Pacing = 'balanced'): number {
  return scaleBufferMinutes(rawTravelMin(a, b), pacing);
}

function rawTravelMin(a: Item, b: Item): number {
  if (!a.coords || !b.coords) return 10;
  const R = 6371;
  const toRad = (d: number): number => (d * Math.PI) / 180;
  const dLat = toRad(b.coords.lat - a.coords.lat);
  const dLng = toRad(b.coords.lng - a.coords.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.coords.lat)) * Math.cos(toRad(b.coords.lat)) * Math.sin(dLng / 2) ** 2;
  const km = 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  return Math.max(5, Math.min(60, Math.round(km * 4 + 5)));
}

// --- the proposal -----------------------------------------------------------

export type Situation =
  | { type: 'late'; minutes: number }
  | { type: 'short'; untilMin: number }
  | { type: 'skip'; itemId: string }
  /** The day is wrong for the conditions: rain, or low energy. Skips what the
   *  traveler marked as not suiting them and offers what does. */
  | { type: 'ease'; reason: EaseReason }
  /** The traveler found something to do: fit it in at this time. */
  | { type: 'add'; title: string; startMin: number; durationMin: number };

/** heavy: the day's energy load is over budget, so lighten it. */
export type EaseReason = 'rain' | 'tired' | 'heavy';

export interface AdjustMove {
  itemId: string;
  title: string;
  fromStartMin: number;
  toStartMin: number;
  why: string;
}
export interface AdjustSkip {
  itemId: string;
  title: string;
  why: string;
}
export interface AdjustStay {
  itemId: string;
  title: string;
  why: string;
}

export interface AdjustProposal {
  dayId: string;
  situation: Situation;
  /** The one line that says what this does. */
  headline: string;
  moves: AdjustMove[];
  skips: AdjustSkip[];
  stays: AdjustStay[];
  /** Plain warnings: a must that cannot fit, travel counted, and so on. */
  notes: string[];
  /** The day's full item list with the proposal applied. */
  items: Item[];
  undo: ReflowUndo;
  events: ItemEvent[];
  changed: boolean;
  /** True when at least one travel allowance came from real routing. */
  routed: boolean;
  /** The day's energy load before and after this change. */
  load: { before: DayLoad; after: DayLoad };
}

export interface AdjustInput {
  day: Day;
  items: Item[];
  nowMin: number;
  situation: Situation;
  branchSelections?: Map<string, string | null>;
  /** The traveler's pacing setting: scales the time allowed between stops. */
  pacing?: Pacing;
  /** What this traveler tends to skip (device local), a gentle tie break. */
  habits?: SkipHabits;
  /** Routed minutes between two stops when a routing source knows them
   *  (null when it does not). Preferred over the straight line estimate. */
  legMinutes?: (a: Item, b: Item) => number | null;
  atISO?: string;
  makeId?: (prefix: string) => string;
}

function endOf(item: Item): number {
  if (item.endMin != null) return item.endMin;
  if (item.startMin != null && item.durationMin != null) return item.startMin + item.durationMin;
  return item.startMin ?? 0;
}
function lengthOf(item: Item): number {
  if (item.startMin != null && item.endMin != null) return Math.max(0, item.endMin - item.startMin);
  return item.durationMin ?? 60;
}

function stayWhy(item: Item): string {
  if (item.branchId) return 'One of the choices for this slot. You decide later.';
  if (item.kind === 'booking') return 'Booked. Bookings never move.';
  if (timeFlexOf(item) === 'fixed') return 'Its time is set, so it holds.';
  if (importanceOf(item) === 'must') return 'You marked it must do, so it holds.';
  return 'Still fits.';
}

function buildEntries(before: Item[], after: Item[]): ReflowUndoEntry[] {
  const byId = new Map(before.map((i) => [i.id, i] as const));
  const entries: ReflowUndoEntry[] = [];
  for (const a of after) {
    const o = byId.get(a.id);
    if (o && (o.startMin !== a.startMin || o.endMin !== a.endMin || o.status !== a.status)) {
      entries.push({
        itemId: o.id,
        startMin: o.startMin,
        endMin: o.endMin,
        status: o.status,
        after: { startMin: a.startMin, endMin: a.endMin, status: a.status },
      });
    }
  }
  return entries;
}

export function proposeAdjustment(input: AdjustInput): AdjustProposal {
  const { day, nowMin, situation } = input;
  const atISO = input.atISO ?? new Date().toISOString();
  const makeId = input.makeId ?? newId;
  let all = input.items;
  if (situation.type === 'add') {
    // The new stop starts as dropped so the undo record can put it back to
    // exactly that (it lands in Backup plans), then it is planned below.
    const created: Item = {
      id: makeId('item'),
      tripId: day.tripId,
      dayId: day.id,
      kind: 'anchor',
      title: situation.title.trim() || 'Something new',
      notes: '',
      startMin: situation.startMin,
      endMin: situation.startMin + Math.max(15, situation.durationMin),
      durationMin: Math.max(15, situation.durationMin),
      leaveByBufferMin: null,
      conditions: null,
      booking: null,
      branchId: null,
      branchOptionId: null,
      status: 'dropped',
      sortOrder: all.filter((i) => i.dayId === day.id).reduce((m, i) => Math.max(m, i.sortOrder), 0) + 10,
      costAmount: null,
      costCurrency: null,
      createdBy: 'adjust-my-day',
      visibility: 'private',
      createdAtISO: atISO,
      timeFlex: 'fixed',
    };
    all = [...all, created];
  }
  const dayItems = all.filter((i) => i.dayId === day.id);
  const visible = input.branchSelections
    ? visibleUnderBranch(dayItems, input.branchSelections)
    : dayItems;
  const live = visible.filter((i) => i.status === 'planned');
  const skips = new Map<string, string>();
  const notes: string[] = [];
  let working: Item[] = all.slice();
  let delay = 0;

  let routed = false;
  const hop = (a: Item, b: Item): number => {
    const r = input.legMinutes?.(a, b);
    if (r != null && Number.isFinite(r)) {
      routed = true;
      // Routed time plus a few minutes to get out the door and find the way.
      return scaleBufferMinutes(Math.max(1, Math.round(r)) + 3, input.pacing);
    }
    return travelBetweenMin(a, b, input.pacing);
  };

  const dropItem = (id: string): void => {
    working = working.map((i) => (i.id === id ? { ...i, status: 'dropped' as const } : i));
  };

  if (situation.type === 'late') {
    delay = Math.max(0, Math.round(situation.minutes));
    // A fixed time on a non booking (a timed ticket) is hard, exactly like a
    // booking: present it to the reflow as one, then put the kind back.
    const hardened = new Set(
      live.filter((i) => i.kind === 'anchor' && timeFlexOf(i) === 'fixed').map((i) => i.id),
    );
    const prepared = all.map((i) => (hardened.has(i.id) ? { ...i, kind: 'booking' as const } : i));
    const result = reflowDay(day, prepared, delay, nowMin, {
      atISO,
      makeId,
      branchSelections: input.branchSelections,
      benchDrop: 'as-needed',
    });
    working = result.items.map((i) => (hardened.has(i.id) ? { ...i, kind: 'anchor' as const } : i));
    for (const d of result.drops) skips.set(d.itemId, d.reason ?? 'No longer fits the shifted day.');
    // A stop that cannot slide without landing on something fixed: skip it
    // when it may be skipped, otherwise say so.
    for (const sq of result.squeezes) {
      const item = visible.find((i) => i.id === sq.itemId);
      if (!item) continue;
      if (isSkippable(item)) {
        skips.set(item.id, 'It cannot slide later without landing on ' + sq.collision.title + '.');
        dropItem(item.id);
      } else {
        notes.push(sq.title + ' cannot slide past ' + sq.collision.title + ' and it matters, so it stays put. You may arrive after it starts.');
      }
    }
  } else if (situation.type === 'short') {
    const until = situation.untilMin;
    const remaining = live.filter((i) => i.endMin == null || endOf(i) > nowMin || !isTimed(i));
    const fixedKept = remaining.filter((i) => !isSkippable(i));
    // Timed stops that sit wholly after the deadline go first, in skip order.
    const order = skipOrder(day, remaining, input.habits);
    for (const item of order) {
      if (isTimed(item) && (item.startMin as number) >= until) {
        skips.set(item.id, 'It starts after ' + minutesToLabel(until) + '.');
      } else if (isTimed(item) && endOf(item) > until) {
        skips.set(item.id, 'It would run past ' + minutesToLabel(until) + '.');
      }
    }
    // Then the room left for everything else: time to get between stops
    // and each stop's own length must fit between now and the deadline.
    const kept = (): Item[] => remaining.filter((i) => !skips.has(i.id));
    const need = (): number => {
      const ks = kept()
        .slice()
        .sort((a, b) => (a.startMin ?? 1e6) - (b.startMin ?? 1e6) || a.sortOrder - b.sortOrder);
      let total = 0;
      for (let i = 0; i < ks.length; i++) {
        total += lengthOf(ks[i]);
        if (i > 0) total += hop(ks[i - 1], ks[i]);
      }
      return total;
    };
    const room = Math.max(0, until - nowMin);
    for (const item of order) {
      if (need() <= room) break;
      if (skips.has(item.id)) continue;
      skips.set(item.id, 'To finish by ' + minutesToLabel(until) + ', this is next in your skip order.');
    }
    if (need() > room) {
      const over = need() - room;
      notes.push('Even with the rest skipped, what is fixed or must do still needs about ' + over + ' more minutes than you have.');
    }
    void fixedKept;
    for (const id of skips.keys()) dropItem(id);
  } else if (situation.type === 'add') {
    const created = all[all.length - 1];
    const s0 = created.startMin as number;
    const e0 = created.endMin as number;
    working = working.map((i) => (i.id === created.id ? { ...i, status: 'planned' as const } : i));
    for (const i of live) {
      if (!isTimed(i) || i.branchId) continue;
      if ((i.startMin as number) < e0 && endOf(i) > s0) {
        if (isSkippable(i)) skips.set(i.id, 'It clashes with ' + created.title + '.');
        else notes.push(created.title + ' overlaps ' + i.title + ', which holds. Pick another time.');
      }
    }
    for (const id of skips.keys()) dropItem(id);
  } else if (situation.type === 'ease' && situation.reason === 'heavy') {
    // Lighten a day that is over its energy budget: let the least important
    // stops go, one at a time, until the day is comfortably inside it.
    const remaining = live.filter((i) => i.kind !== 'booking' && isSkippable(i) && (!isTimed(i) || endOf(i) > nowMin));
    let current = live;
    let load = dayLoad(current, { pacing: input.pacing });
    const startScore = load.score;
    for (const i of skipOrder(day, remaining, input.habits)) {
      if (load.ratio <= 0.9) break;
      const next = current.filter((x) => x.id !== i.id);
      const nl = dayLoad(next, { pacing: input.pacing });
      if (nl.score >= load.score) continue;
      skips.set(i.id, 'Takes about ' + (load.score - nl.score) + ' points of energy off the day.');
      current = next;
      load = nl;
    }
    if (skips.size === 0) {
      notes.push(startScore === 0 ? 'Nothing here asks much of you.' : 'Everything left holds (bookings, fixed times, must dos). The plan stays as it is.');
    } else if (load.ratio > 0.9) {
      notes.push('Still ' + LEVEL_LABEL[load.level].toLowerCase() + ' after this. What is left is booked or marked must do.');
    }
    const fitLow = all.filter((i) => i.kind === 'bench' && i.status === 'planned' && !i.branchId && !skips.has(i.id) && i.conditions?.energy === 'low');
    if (fitLow.length && skips.size > 0) notes.push('Nothing is added for you. Easy ideas on your bench if you want to fill the time: ' + fitLow.slice(0, 3).map((i) => i.title).join(', ') + '.');
    for (const id of skips.keys()) dropItem(id);
  } else if (situation.type === 'ease') {
    const rain = situation.reason === 'rain';
    const remaining = live.filter((i) => i.kind !== 'booking' && isSkippable(i) && (!isTimed(i) || endOf(i) > nowMin));
    for (const i of remaining) {
      const c = i.conditions;
      if (rain && c?.weather === 'dry') skips.set(i.id, 'Marked as needing dry weather.');
      else if (!rain && c?.energy === 'high') skips.set(i.id, 'Marked as high energy.');
    }
    if (!rain && skips.size === 0) {
      // Nothing is marked: ease off by letting the nice to haves go.
      for (const i of skipOrder(day, remaining, input.habits)) {
        if (importanceOf(i, day.date) === 'nice') skips.set(i.id, 'A nice to have, so it goes first when you are tired.');
      }
    }
    if (skips.size === 0) {
      notes.push(rain ? 'Nothing left today is marked as needing dry weather.' : 'Nothing left today is a nice to have or marked high energy.');
    }
    const fit = all.filter(
      (i) =>
        i.kind === 'bench' && i.status === 'planned' && !i.branchId && !skips.has(i.id) &&
        (rain ? i.conditions?.weather === 'rain' : i.conditions?.energy === 'low'),
    );
    if (fit.length) {
      notes.push(
        (rain ? 'Nothing is added for you. Ideas on your bench that suit rain: ' : 'Nothing is added for you. Ideas on your bench that are easy on energy: ') +
          fit.slice(0, 3).map((i) => i.title).join(', ') + '.',
      );
    }
    for (const id of skips.keys()) dropItem(id);
  } else {
    const item = visible.find((i) => i.id === situation.itemId);
    if (item && item.status === 'planned') {
      skips.set(item.id, 'You chose to skip it.');
      if (item.kind === 'booking') {
        notes.push('This is a booking. Skipping it here does not cancel it: contact the provider if you need to.');
      } else if (importanceOf(item, day.date) === 'must') {
        notes.push('You marked this must do. It goes to Backup plans and can come back with Undo.');
      }
      dropItem(item.id);
    }
  }

  // A stop that is likely shut on this weekday is flagged and skipped first,
  // whatever the situation: there is no point walking there, and no drop has
  // to be forced for it to go. Bookings and must dos are never touched here.
  if (situation.type !== 'skip') {
    for (const i of live) {
      if (skips.has(i.id) || i.kind === 'booking' || !isSkippable(i)) continue;
      if (isTimed(i) && endOf(i) <= nowMin) continue;
      const closed = closedOnDate(i, day.date);
      if (!closed?.closed) continue;
      skips.set(i.id, 'Likely closed today (' + closed.label + '). Skipped first.');
      dropItem(i.id);
    }
  }

  // What was left unchanged, and why it holds.
  const beforeById = new Map(all.map((i) => [i.id, i] as const));
  const moves: AdjustMove[] = [];
  for (const i of working) {
    const o = beforeById.get(i.id);
    if (!o || o.dayId !== day.id) continue;
    if (o.startMin !== null && i.startMin !== null && o.startMin !== i.startMin && i.status === 'planned') {
      moves.push({
        itemId: i.id,
        title: i.title,
        fromStartMin: o.startMin,
        toStartMin: i.startMin,
        why:
          delay > 0
            ? 'Slides ' + (i.startMin - o.startMin) + ' minutes later with the day.'
            : 'Moves to fit.',
      });
    }
  }
  const skipList: AdjustSkip[] = [...skips.entries()].map(([id, why]) => ({
    id,
    why,
    title: beforeById.get(id)?.title ?? 'A stop',
  })).map((s) => ({ itemId: s.id, title: s.title, why: s.why }));
  const movedIds = new Set(moves.map((m) => m.itemId));
  const stays: AdjustStay[] = live
    .filter((i) => !movedIds.has(i.id) && !skips.has(i.id))
    .sort((a, b) => (a.startMin ?? 1e6) - (b.startMin ?? 1e6))
    .map((i) => {
      const closed = closedOnDate(i, day.date);
      return {
        itemId: i.id,
        title: i.title,
        why: closed?.closed ? 'May be closed today (' + closed.label + '). Check before you go.' : stayWhy(i),
      };
    });
  for (const s of stays) {
    if (s.why.startsWith('May be closed')) notes.push(s.title + ' may be closed today (' + s.why.slice(s.why.indexOf('(') + 1, s.why.indexOf(')')) + '). Check before you go.');
  }

  // Travel and buffers, inside the day: say what was counted.
  const timedKept = working
    .filter((i) => i.dayId === day.id && i.status === 'planned' && isTimed(i) && !i.branchId)
    .sort((a, b) => (a.startMin as number) - (b.startMin as number));
  let tightest: { a: Item; b: Item; gap: number; need: number } | null = null;
  for (let i = 1; i < timedKept.length; i++) {
    const gap = (timedKept[i].startMin as number) - endOf(timedKept[i - 1]);
    const needMin = hop(timedKept[i - 1], timedKept[i]);
    if (gap < needMin && (!tightest || gap - needMin < tightest.gap - tightest.need)) {
      tightest = { a: timedKept[i - 1], b: timedKept[i], gap, need: needMin };
    }
  }
  if (tightest) {
    notes.push(
      'Tight: only ' + Math.max(0, tightest.gap) + ' minutes between ' + tightest.a.title + ' and ' + tightest.b.title +
        ', and getting there takes about ' + tightest.need + '. Leave straight away.',
    );
  }

  const entries = buildEntries(all, working);
  const events: ItemEvent[] = [];
  for (const m of moves) {
    const item = beforeById.get(m.itemId) as Item;
    events.push({ id: makeId('evt'), tripId: item.tripId, itemId: item.id, type: 'moved', atISO, detail: 'Adjust my day: ' + minutesToLabel(m.fromStartMin) + ' to ' + minutesToLabel(m.toStartMin) });
  }
  if (situation.type === 'add') {
    const c = all[all.length - 1];
    events.push({ id: makeId('evt'), tripId: c.tripId, itemId: c.id, type: 'created', atISO, detail: 'Adjust my day: added at ' + minutesToLabel(c.startMin as number) });
  }
  for (const s of skipList) {
    const item = beforeById.get(s.itemId) as Item;
    events.push({ id: makeId('evt'), tripId: item.tripId, itemId: item.id, type: 'dropped', atISO, detail: 'Adjust my day: ' + s.why });
  }

  const parts: string[] = [];
  if (situation.type === 'add') parts.push('adds it');
  if (moves.length) parts.push('moves ' + moves.length + (moves.length === 1 ? ' stop' : ' stops'));
  if (skipList.length) parts.push('skips ' + skipList.length);
  const label =
    situation.type === 'late'
      ? 'Running ' + delay + ' minutes late'
      : situation.type === 'short'
        ? 'Done by ' + minutesToLabel(situation.untilMin)
        : situation.type === 'add'
          ? 'Adding ' + (all[all.length - 1].title) + ' at ' + minutesToLabel(situation.startMin)
        : situation.type === 'ease'
          ? situation.reason === 'rain' ? 'Wet weather' : situation.reason === 'heavy' ? 'A lighter day' : 'Taking it easy'
          : 'Skip one thing';
  const headline = parts.length
    ? label + ': ' + parts.join(' and ') + '. Bookings and fixed times stay.'
    : label + ': nothing needs to change.';

  const liveIds = new Set(live.map((i) => i.id));
  const loadBefore = dayLoad(live, { pacing: input.pacing });
  const loadAfter = dayLoad(
    working.filter((i) => i.dayId === day.id && (liveIds.has(i.id) || (situation.type === 'add' && i.createdBy === 'adjust-my-day')) && i.status === 'planned'),
    { pacing: input.pacing },
  );
  if (situation.type !== 'ease' && loadAfter.level === 'over') {
    notes.push('The day comes to ' + loadAfter.score + ' of ' + loadAfter.budget + ' on energy, which is heavy. "Make this day lighter" can ease it.');
  }

  return {
    dayId: day.id,
    situation,
    headline,
    moves,
    skips: skipList,
    stays,
    notes,
    items: working,
    undo: { dayId: day.id, delayMinutes: delay, entries, kind: 'reflow' },
    events,
    changed: entries.length > 0,
    routed,
    load: { before: loadBefore, after: loadAfter },
  };
}
