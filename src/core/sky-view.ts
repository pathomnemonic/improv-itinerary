// The window seat: while a timed flight is in the air today, Today can show the
// view from the window. This module only answers "is one aloft, how far along,
// how long left, and what light is it": no map, no location, nothing guessed.
// Times are the stored trip-local minutes; a flight whose end is not after its
// start (it lands across the date line or past midnight) is never shown as aloft.
import type { Item } from './types';

export interface WindowSeat {
  item: Item;
  /** 0..1 along the flight. */
  progress: number;
  minutesLeft: number;
  from: string;
  to: string;
  /** Sky: the local hour band the window is painted in. */
  light: 'dawn' | 'day' | 'dusk' | 'night';
}

export function lightFor(nowMin: number): WindowSeat['light'] {
  const h = (((nowMin % 1440) + 1440) % 1440) / 60;
  if (h >= 5 && h < 8) return 'dawn';
  if (h >= 8 && h < 17.5) return 'day';
  if (h >= 17.5 && h < 20.5) return 'dusk';
  return 'night';
}

function endsOf(title: string): { from: string; to: string } {
  const m = /\b(?:from\s+)?(.+?)\s+to\s+(.+)$/i.exec(title.replace(/^[A-Z0-9]{2,3}\s?\d{1,4}\s+/, ''));
  return m ? { from: m[1].trim(), to: m[2].trim() } : { from: '', to: '' };
}

/** The flight in the air at nowMin among today's items, or null. */
export function windowSeatFor(dayItems: readonly Item[], nowMin: number): WindowSeat | null {
  for (const item of dayItems) {
    if (item.kind !== 'booking' || item.status !== 'planned' || item.booking?.subtype !== 'flight') continue;
    if (item.startMin === null || item.endMin === null || item.endMin <= item.startMin) continue;
    if (nowMin < item.startMin || nowMin >= item.endMin) continue;
    const span = item.endMin - item.startMin;
    const from = item.booking?.fromName?.trim() || endsOf(item.title).from;
    const to = item.booking?.toName?.trim() || endsOf(item.title).to;
    return {
      item,
      progress: Math.max(0, Math.min(1, (nowMin - item.startMin) / span)),
      minutesLeft: item.endMin - nowMin,
      from,
      to,
      light: lightFor(nowMin),
    };
  }
  return null;
}
