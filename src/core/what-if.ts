// What if this runs late. Pure. Take one stop, add a delay, and say what it pushes and what it
// breaks. Bookings and fixed stops never move: if the delay reaches one, it is reported as
// missed by that many minutes, never shifted. Movable stops slide later by exactly the overflow
// that reaches them, and a gap in front of the next stop absorbs the delay and ends the chain.

import { minutesToLabel } from './time';
import type { Item } from './types';

export interface WhatIfResult {
  delayMin: number;
  /** Movable stops that slide later, with how much. */
  pushed: { id: string; byMin: number }[];
  /** Fixed stops and bookings the delay reaches: you arrive this late. */
  broken: { id: string; lateByMin: number }[];
  /** True when the gap after the stop soaks the whole delay up. */
  absorbed: boolean;
}

function timed(items: readonly Item[]): Item[] {
  return items
    .filter((i) => i.status === 'planned' && i.startMin !== null && !(i.kind === 'booking' && i.booking?.subtype === 'hotel'))
    .sort((a, b) => (a.startMin as number) - (b.startMin as number));
}

function endOf(i: Item): number {
  return i.endMin ?? (i.startMin as number) + (i.durationMin ?? 60);
}

function isFixed(i: Item): boolean {
  return i.kind === 'booking' || i.timeFlex === 'fixed';
}

export function whatIfLate(items: readonly Item[], itemId: string, delayMin: number): WhatIfResult {
  const seq = timed(items);
  const at = seq.findIndex((i) => i.id === itemId);
  const result: WhatIfResult = { delayMin, pushed: [], broken: [], absorbed: true };
  if (at < 0 || !(delayMin > 0)) return result;
  let cursor = endOf(seq[at]) + delayMin;
  for (let k = at + 1; k < seq.length; k++) {
    const next = seq[k];
    const overflow = cursor - (next.startMin as number);
    if (overflow <= 0) return result;
    result.absorbed = false;
    if (isFixed(next)) {
      result.broken.push({ id: next.id, lateByMin: overflow });
      cursor = endOf(next);
    } else {
      result.pushed.push({ id: next.id, byMin: overflow });
      cursor = endOf(next) + overflow;
    }
  }
  if (result.pushed.length || result.broken.length) result.absorbed = false;
  return result;
}

/** One plain sentence for a result, naming the stops. */
export function whatIfWords(items: readonly Item[], itemId: string, r: WhatIfResult): string {
  const name = (id: string): string => items.find((i) => i.id === id)?.title.trim() || 'a stop';
  const who = name(itemId);
  if (r.absorbed) return 'If ' + who + ' runs ' + r.delayMin + ' min late, nothing else changes.';
  const parts: string[] = [];
  if (r.pushed.length) parts.push('pushes ' + r.pushed.map((p) => name(p.id) + ' by ' + p.byMin + ' min').join(', '));
  if (r.broken.length) parts.push('makes you ' + r.broken.map((b) => b.lateByMin + ' min late for ' + name(b.id)).join(', '));
  return 'If ' + who + ' runs ' + r.delayMin + ' min late, it ' + parts.join(' and ') + '.';
}

export interface BufferReport {
  /** Minutes of open time between the first start and the last end, not taken by a stop. */
  slackMin: number;
  /** The smallest gap between two consecutive stops. */
  tightestGapMin: number | null;
  /** The shortest delay at some stop that breaks a fixed stop, and which. */
  firstBreak: { itemId: string; delayMin: number; breaksId: string } | null;
}

/** How much room the day has, and where it breaks first. Delays are tried in 5 minute steps up to 2 hours. */
export function bufferReport(items: readonly Item[]): BufferReport {
  const seq = timed(items);
  let slack = 0;
  let tightest: number | null = null;
  for (let k = 1; k < seq.length; k++) {
    const gap = (seq[k].startMin as number) - endOf(seq[k - 1]);
    if (gap > 0) slack += gap;
    if (tightest === null || gap < tightest) tightest = gap;
  }
  let first: BufferReport['firstBreak'] = null;
  for (let d = 5; d <= 120 && !first; d += 5) {
    for (const i of seq) {
      const r = whatIfLate(items, i.id, d);
      if (r.broken.length) {
        first = { itemId: i.id, delayMin: d, breaksId: r.broken[0].id };
        break;
      }
    }
  }
  return { slackMin: slack, tightestGapMin: tightest, firstBreak: first };
}

export function bufferWords(items: readonly Item[], r: BufferReport): string | null {
  if (items.length < 2) return null;
  const name = (id: string): string => items.find((i) => i.id === id)?.title.trim() || 'a stop';
  const h = Math.floor(r.slackMin / 60);
  const m = r.slackMin % 60;
  const room = (h ? h + ' h ' : '') + m + ' min of room';
  if (!r.firstBreak) return 'About ' + room + ' today, and nothing fixed breaks if one stop runs up to 2 hours late.';
  const t = items.find((i) => i.id === r.firstBreak!.itemId);
  const when = t && t.startMin !== null ? ' (' + minutesToLabel(t.startMin) + ')' : '';
  return 'About ' + room + ' today. It breaks first if ' + name(r.firstBreak.itemId) + when + ' runs ' + r.firstBreak.delayMin + ' min late: you miss ' + name(r.firstBreak.breaksId) + '.';
}
