// Where a trip stands relative to now: before, during or after. Dates are
// YYYY-MM-DD strings; "now" is an ISO timestamp, optionally shifted by the
// traveler's zone offset in minutes so late evening counts as the right day.
import type { Trip } from './types';

export type TripPhase = 'before' | 'during' | 'after';

const DAY = 86400000;
const iso = /^\d{4}-\d{2}-\d{2}$/;

function dayNumberOf(dateISO: string): number {
  return Math.floor(Date.parse(dateISO + 'T00:00:00Z') / DAY);
}

function localDay(nowISO: string, zoneOffsetMin: number): number | null {
  const t = Date.parse(nowISO);
  if (!Number.isFinite(t)) return null;
  return Math.floor((t + zoneOffsetMin * 60000) / DAY);
}

export interface PhaseInfo {
  phase: TripPhase;
  daysUntilStart: number;
  /** 1 based day of the trip, or null outside it. */
  dayNumber: number | null;
}

export function tripPhaseInfo(trip: Pick<Trip, 'startDate' | 'endDate'>, nowISO: string, zoneOffsetMin = 0): PhaseInfo {
  const today = localDay(nowISO, zoneOffsetMin);
  if (today === null || !iso.test(trip.startDate) || !iso.test(trip.endDate)) {
    return { phase: 'before', daysUntilStart: 0, dayNumber: null };
  }
  const start = dayNumberOf(trip.startDate);
  const end = dayNumberOf(trip.endDate);
  if (end < start) return { phase: today < start ? 'before' : 'after', daysUntilStart: Math.max(0, start - today), dayNumber: null };
  if (today < start) return { phase: 'before', daysUntilStart: start - today, dayNumber: null };
  if (today > end) return { phase: 'after', daysUntilStart: 0, dayNumber: null };
  return { phase: 'during', daysUntilStart: 0, dayNumber: today - start + 1 };
}

export function tripPhase(trip: Pick<Trip, 'startDate' | 'endDate'>, nowISO: string, zoneOffsetMin = 0): TripPhase {
  return tripPhaseInfo(trip, nowISO, zoneOffsetMin).phase;
}
