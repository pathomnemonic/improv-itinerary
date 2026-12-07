// Retime preview: what moving one stop to a new start would do to its neighbours, in plain words.
// Pure. Powers the live line shown while a stop is dragged on a wide screen. It reads only the day's
// own times and places, and it never moves a booking: a booking cannot be the dragged stop, and a
// move that would land on a booking is refused with the booking named.

import { travelBetweenMin } from './adjust-day';
import { minutesToLabel } from './time';
import type { Item } from './types';

export interface RetimeNeighbour {
  title: string;
  /** Free minutes between the two stops, negative when they would overlap. */
  gapMin: number;
  /** Minutes the app allows to get between them. */
  travelMin: number;
  /** True when the gap is shorter than the travel time. */
  tooTight: boolean;
}

export interface RetimePreview {
  startMin: number;
  endMin: number;
  before: RetimeNeighbour | null;
  after: RetimeNeighbour | null;
  /** The booking the move would land on, if any. A booking is never moved or overlapped. */
  blockedBy: Item | null;
  /** Past midnight is not a move this makes. */
  outOfDay: boolean;
  ok: boolean;
  words: string;
}

export const SNAP_MIN = 5;

export function snapMinutes(n: number): number {
  return Math.round(n / SNAP_MIN) * SNAP_MIN;
}

function endOf(i: Item): number {
  return i.endMin ?? (i.startMin as number) + (i.durationMin ?? 0);
}

function placed(i: Item): boolean {
  return i.status === 'planned' && i.startMin !== null;
}

export function retimePreview(items: readonly Item[], itemId: string, newStartMin: number): RetimePreview | null {
  const me = items.find((i) => i.id === itemId);
  if (!me || me.startMin === null || me.kind === 'booking') return null;
  const dur = Math.max(0, endOf(me) - me.startMin);
  const start = snapMinutes(newStartMin);
  const end = start + dur;
  const others = items.filter((i) => i.id !== itemId && placed(i));
  const blockedBy = others.find((o) => o.kind === 'booking' && (o.startMin as number) < end && endOf(o) > start) ?? null;
  const outOfDay = start < 0 || end > 24 * 60;
  const moved: Item = { ...me, startMin: start, endMin: end };
  const prev = others.filter((o) => (o.startMin as number) < start).sort((a, b) => endOf(b) - endOf(a))[0];
  const next = others.filter((o) => (o.startMin as number) >= start).sort((a, b) => (a.startMin as number) - (b.startMin as number))[0];
  const neighbour = (o: Item | undefined, isBefore: boolean): RetimeNeighbour | null => {
    if (!o) return null;
    const gap = isBefore ? start - endOf(o) : (o.startMin as number) - end;
    const travel = isBefore ? travelBetweenMin(o, moved) : travelBetweenMin(moved, o);
    return { title: o.title, gapMin: gap, travelMin: travel, tooTight: gap < travel };
  };
  const before = neighbour(prev, true);
  const after = neighbour(next, false);
  const ok = !blockedBy && !outOfDay;
  const words = ((): string => {
    if (outOfDay) return 'That is outside the day.';
    if (blockedBy) return 'That lands on ' + blockedBy.title + ', which is booked and does not move.';
    const parts: string[] = [minutesToLabel(start) + ' to ' + minutesToLabel(end % 1440)];
    const line = (n: RetimeNeighbour | null, lead: string): void => {
      if (!n) return;
      parts.push(
        n.tooTight
          ? lead + ' ' + n.title + ': ' + (n.gapMin < 0 ? 'overlaps by ' + -n.gapMin : 'only ' + n.gapMin) + ' min, needs about ' + n.travelMin + '.'
          : lead + ' ' + n.title + ': ' + n.gapMin + ' min to spare, about ' + n.travelMin + ' to get there.',
      );
    };
    line(before, 'After');
    line(after, 'Before');
    return parts.join('. ').replace(/\.\./g, '.');
  })();
  return { startMin: start, endMin: end, before, after, blockedBy, outOfDay, ok, words };
}
