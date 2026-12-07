// Passport stamps: one stamp per city the trip visits, earned the day the traveler arrives.
// Derived entirely from the trip's own route (the Ghost Trail), so it adds no stored data and
// nothing to sync. A stamp is only ever decoration plus the plain facts: city and dates.

import type { GhostTrail } from './trails';
import { cityKey } from './trails';

export type StampShape = 'round' | 'square' | 'ticket' | 'oval';
export type StampStatus = 'earned' | 'next' | 'ahead';

export interface Stamp {
  city: string;
  firstDay: number;
  lastDay: number;
  startISO: string;
  endISO: string;
  status: StampStatus;
  /** True for the city the traveler is in today. */
  current: boolean;
  shape: StampShape;
  /** 0 to 359, a vivid hue for the ink. */
  hue: number;
  /** Degrees, -7 to 7, so a row of stamps looks pressed by hand. */
  tilt: number;
}

const SHAPES: StampShape[] = ['round', 'square', 'ticket', 'oval'];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function dayNumber(firstISO: string, todayISO: string): number {
  return Math.round((Date.parse(todayISO + 'T00:00:00Z') - Date.parse(firstISO + 'T00:00:00Z')) / 86_400_000) + 1;
}

export function stampsFor(trail: GhostTrail, firstDateISO: string, todayISO: string): Stamp[] {
  const today = dayNumber(firstDateISO, todayISO);
  let nextAssigned = false;
  return trail.stops.map((s) => {
    const h = hash(cityKey(s.city));
    const earned = today >= s.firstDay;
    const status: StampStatus = earned ? 'earned' : !nextAssigned ? 'next' : 'ahead';
    if (status === 'next') nextAssigned = true;
    return {
      city: s.city,
      firstDay: s.firstDay,
      lastDay: s.lastDay,
      startISO: addDays(firstDateISO, s.firstDay - 1),
      endISO: addDays(firstDateISO, s.lastDay - 1),
      status,
      current: today >= s.firstDay && today <= s.lastDay,
      shape: SHAPES[h % SHAPES.length],
      hue: (h >>> 4) % 360,
      tilt: ((h >>> 12) % 15) - 7,
    };
  });
}

/** The stamp worth a small celebration right now: the current city's, once. */
export function stampToCelebrate(stamps: readonly Stamp[], alreadyCelebrated: ReadonlySet<string>): Stamp | null {
  const s = stamps.find((x) => x.current && x.status === 'earned');
  return s && !alreadyCelebrated.has(cityKey(s.city)) ? s : null;
}
