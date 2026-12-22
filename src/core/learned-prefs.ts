// Learned preferences: suggestions drawn from how the traveler actually plans, never applied on
// their own. Pure. It reads the times of the stops across every trip (first stop of each day, the
// stops about food, the last stop of each day) and, when there is enough of a pattern and it differs
// enough from the current setting, offers one plain suggestion the traveler can apply with a tap.
// Nothing here is stored; the suggestion is recomputed from the plan each time Settings opens.

import { FOOD } from './meal-gaps';
import { minutesToLabel } from './time';
import type { Prefs } from './prefs';
import type { Item } from './types';

export interface PrefSuggestion {
  id: 'wake' | 'lunch' | 'dinner' | 'windDown';
  patch: Partial<Prefs>;
  text: string;
}

const MIN_SAMPLES = 4;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function roundTo(n: number, step: number): number {
  return Math.round(n / step) * step;
}

function timed(i: Item): boolean {
  return i.status === 'planned' && i.startMin !== null && !(i.kind === 'booking' && (i.booking?.subtype === 'flight' || i.booking?.subtype === 'hotel'));
}

function endOf(i: Item): number {
  return i.endMin ?? (i.startMin as number) + (i.durationMin ?? 60);
}

export function suggestPrefs(items: readonly Item[], prefs: Pick<Prefs, 'wakeMin' | 'lunchMin' | 'dinnerMin' | 'windDownMin'>): PrefSuggestion[] {
  const out: PrefSuggestion[] = [];
  const byDay = new Map<string, Item[]>();
  for (const i of items) if (timed(i)) (byDay.get(i.dayId) ?? byDay.set(i.dayId, []).get(i.dayId)!).push(i);
  const days = [...byDay.values()].filter((d) => d.length >= 2);

  const firsts = days.map((d) => Math.min(...d.map((i) => i.startMin as number)));
  if (firsts.length >= MIN_SAMPLES) {
    const m = roundTo(median(firsts), 30);
    if (m >= 5 * 60 && m <= 11 * 60 && Math.abs(m - prefs.wakeMin) >= 45) {
      out.push({ id: 'wake', patch: { wakeMin: m }, text: 'Your days usually start around ' + minutesToLabel(m) + ' (you have ' + minutesToLabel(prefs.wakeMin) + ').' });
    }
  }
  const food = items.filter((i) => timed(i) && FOOD.test(i.title));
  const lunch = food.map((i) => i.startMin as number).filter((m) => m >= 11 * 60 && m < 16 * 60);
  if (lunch.length >= MIN_SAMPLES) {
    const m = roundTo(median(lunch), 30);
    if (Math.abs(m - prefs.lunchMin) >= 30) out.push({ id: 'lunch', patch: { lunchMin: m }, text: 'You usually plan lunch around ' + minutesToLabel(m) + ' (you have ' + minutesToLabel(prefs.lunchMin) + ').' });
  }
  const dinner = food.map((i) => i.startMin as number).filter((m) => m >= 17 * 60 && m < 22 * 60 + 1);
  if (dinner.length >= MIN_SAMPLES) {
    const m = roundTo(median(dinner), 30);
    if (Math.abs(m - prefs.dinnerMin) >= 30) out.push({ id: 'dinner', patch: { dinnerMin: m }, text: 'You usually plan dinner around ' + minutesToLabel(m) + ' (you have ' + minutesToLabel(prefs.dinnerMin) + ').' });
  }
  const lasts = days.map((d) => Math.max(...d.map(endOf)));
  if (lasts.length >= MIN_SAMPLES) {
    let m = roundTo(median(lasts) + 30, 30);
    m = Math.min(m, 1439);
    if (m >= 19 * 60 && m <= 25 * 60 && Math.abs(m - prefs.windDownMin) >= 60) {
      out.push({ id: 'windDown', patch: { windDownMin: m }, text: 'Your days usually finish around ' + minutesToLabel(m) + ' (you wind down by ' + minutesToLabel(prefs.windDownMin % 1440) + ').' });
    }
  }
  return out;
}
