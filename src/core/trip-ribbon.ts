// The trip at a glance: the days grouped into city bands, so a long trip reads
// as a route (Tokyo, Kyoto, Osaka) instead of a long list of dates. Pure: the
// ribbon view only draws what this returns.

import { cityForDay } from './jit';
import type { Day, Item, Trip } from './types';

export interface RibbonDay {
  dayId: string;
  date: string;
  /** Planned things on the day (dropped and bench ideas do not count). */
  stops: number;
  hasFlight: boolean;
  /** 'past' | 'today' | 'ahead' against the given today key. */
  when: 'past' | 'today' | 'ahead';
}

export interface RibbonBand {
  city: string;
  days: RibbonDay[];
}

export interface TripRibbon {
  bands: RibbonBand[];
  totalDays: number;
}

function key(city: string): string {
  return city.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Group the trip's days (in date order) into consecutive same-city bands.
 * A day whose city cannot be read from a booking keeps the city of the day
 * before it (a rest day stays in its city); the first such day takes the
 * trip's first destination.
 */
export function buildRibbon(
  trip: Pick<Trip, 'destinations'>,
  days: readonly Day[],
  items: readonly Item[],
  todayKey: string,
): TripRibbon {
  const ordered = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const bands: RibbonBand[] = [];
  let current = '';
  for (const day of ordered) {
    const dayItems = items.filter((i) => i.dayId === day.id);
    const found = cityForDay(day, dayItems);
    const city =
      found && found.refItemId !== undefined && found.city
        ? found.city
        : current || trip.destinations[0] || found?.city || '';
    current = city;
    const planned = dayItems.filter((i) => i.status !== 'dropped' && i.kind !== 'bench');
    const rd: RibbonDay = {
      dayId: day.id,
      date: day.date,
      stops: planned.length,
      hasFlight: planned.some((i) => i.booking?.subtype === 'flight'),
      when: day.date < todayKey ? 'past' : day.date === todayKey ? 'today' : 'ahead',
    };
    const last = bands[bands.length - 1];
    if (last && key(last.city) === key(city)) last.days.push(rd);
    else bands.push({ city, days: [rd] });
  }
  return { bands, totalDays: ordered.length };
}
