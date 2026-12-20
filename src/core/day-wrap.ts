// "Day finished": true once the last planned thing of the day has ended, so the app can mark the
// moment once. Pure. A day with fewer than two planned things has nothing worth celebrating, and
// ideas on the bench, dropped items and untimed items never count as the day's last thing.

import type { Item } from './types';

export function dayEndMinute(items: readonly Item[]): number | null {
  // The day ended when the last plan that is still standing ended. A day that lost most of its plans
  // still ends: only when nothing is left does the dropped plans' own times decide.
  let kept: number | null = null;
  let all: number | null = null;
  let counted = 0;
  for (const it of items) {
    if (it.kind === 'bench' || it.startMin === null) continue;
    counted += 1;
    const stop = it.endMin ?? it.startMin + (it.durationMin ?? 0);
    all = all === null ? stop : Math.max(all, stop);
    if (it.status !== 'dropped') kept = kept === null ? stop : Math.max(kept, stop);
  }
  return counted >= 2 ? (kept ?? all) : null;
}

export function isDayFinished(items: readonly Item[], nowMin: number): boolean {
  const end = dayEndMinute(items);
  return end !== null && nowMin >= end;
}

// ---- How the day actually went ----
// The wrap card must never call a day good when the plan fell apart. The mood reads only what the
// app really knows: how many plans the day held, how many were dropped, how many times things were
// moved that day, and how heavy the day scored against the traveler's own energy budget. It never
// claims a plan "happened" (the app cannot know that); it states the counts it has.

import type { ItemEvent } from './types';

export type DayMoodKind = 'great' | 'steady' | 'rolled' | 'big' | 'rough';
export type WrapPose = 'cheer' | 'finished' | 'pivot' | 'tired';

export interface DayMood {
  kind: DayMoodKind;
  pose: WrapPose;
  title: string;
  /** Plain facts behind the title. */
  detail: string;
  plans: number;
  dropped: number;
  moves: number;
}

function isPlan(i: Item): boolean {
  return i.kind !== 'bench' && !(i.kind === 'booking' && i.booking?.subtype === 'hotel');
}

/** The local calendar date of an event instant. Events are stored in UTC; a move at 7 am in Asia falls on the previous UTC date. */
function localDateOf(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso.slice(0, 10);
  const m = t.getMonth() + 1;
  const d = t.getDate();
  return t.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
}

/** `ratio` is the day's energy score over its budget, when known. `events` are the trip's item events. */
export function dayMood(
  dayItems: readonly Item[],
  events: readonly ItemEvent[],
  dateISO: string,
  ratio: number | null,
): DayMood | null {
  const plans = dayItems.filter(isPlan);
  if (plans.length < 2) return null;
  const ids = new Set(plans.map((i) => i.id));
  const dropped = plans.filter((i) => i.status === 'dropped').length;
  const moves = events.filter((e) => ids.has(e.itemId) && e.type === 'moved' && localDateOf(e.atISO) === dateISO).length;
  const kept = plans.length - dropped;
  const share = dropped / plans.length;
  const facts = (extra: string): string =>
    plans.length + ' plans' + (dropped ? ', ' + dropped + ' dropped' : ', none dropped') + (moves ? ', moved ' + moves + (moves === 1 ? ' time' : ' times') : '') + extra;
  const over = ratio !== null && ratio > 1;
  const energyBit = ratio !== null ? '. Energy ' + Math.round(ratio * 100) + '% of your budget.' : '.';

  if (share >= 0.5) {
    return { kind: 'rough', pose: 'tired', title: 'Not the day you planned. That happens.', detail: facts('') + '. Rest up, tomorrow is a fresh page.', plans: plans.length, dropped, moves };
  }
  if (over && dropped === 0) {
    return { kind: 'big', pose: 'tired', title: 'Big day. Feet up.', detail: facts(energyBit), plans: plans.length, dropped, moves };
  }
  if (dropped > 0) {
    return { kind: 'rolled', pose: 'pivot', title: 'Plans shifted, and you rolled with it.', detail: kept + ' of ' + plans.length + ' plans stayed. ' + facts(energyBit).replace(/^\d+ plans, /, ''), plans: plans.length, dropped, moves };
  }
  if (moves >= 2) {
    return { kind: 'steady', pose: 'finished', title: 'A few shuffles, and it all still fit.', detail: facts(energyBit), plans: plans.length, dropped, moves };
  }
  return { kind: 'great', pose: 'cheer', title: 'The day went to plan.', detail: facts(energyBit), plans: plans.length, dropped, moves };
}
