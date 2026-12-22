// The trip spine: how far through the trip you are, as one number and a few
// words. Drawn as a hairline across the top of every trip screen.
import { tripPhaseInfo } from './trip-phase';
import type { Trip } from './types';

const DAY = 86400000;

export interface Spine {
  /** 0 to 1 across the trip; 0 before it starts, 1 after it ends. */
  fraction: number;
  label: string;
}

export function spineFor(trip: Pick<Trip, 'startDate' | 'endDate' | 'destinations'>, nowISO: string, zoneOffsetMin = 0): Spine {
  const info = tripPhaseInfo(trip, nowISO, zoneOffsetMin);
  const total = Math.max(1, Math.round((Date.parse(trip.endDate + 'T00:00:00Z') - Date.parse(trip.startDate + 'T00:00:00Z')) / DAY) + 1);
  if (info.phase === 'during' && info.dayNumber) {
    // Mid trip the bar sits at the middle of today's day (R55-1): day one is not empty and the last day is not full until the trip ends.
    return { fraction: Math.min(1, (info.dayNumber - 0.5) / total), label: 'Day ' + info.dayNumber + ' of ' + total };
  }
  if (info.phase === 'after') return { fraction: 1, label: 'Trip finished' };
  const d = info.daysUntilStart;
  return { fraction: 0, label: d <= 0 ? 'Starts today' : d === 1 ? 'Starts tomorrow' : 'Starts in ' + d + ' days' };
}
