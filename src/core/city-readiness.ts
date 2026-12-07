// Offline readiness per city for a long, multi-city trip: before moving on, can the traveler
// count on the safety guide, the phrases and the map for the next place? Pure. The caller hands
// in what is on device; nothing here reads a store or the network.

import { contentForPlace } from '../data/essentials-content';
import { phrasesForPlace } from '../data/phrases';
import { cityForDay } from './jit';
import { isHomePlace } from './home';
import { cityKey } from './trails';
import type { Day, Item } from './types';

export interface CityStay {
  city: string;
  firstDate: string;
  lastDate: string;
  nights: number;
}

export interface CityReadiness extends CityStay {
  essentials: boolean;
  phrases: boolean;
  /** False for a place at home: no phrase pack is needed, so the chip is not shown. */
  phrasesNeeded: boolean;
  /** null when no map pack was ever built, so "no pack" and "not in the pack" read differently. */
  map: boolean | null;
  /** How many of the three checks are green (a missing map pack counts as not ready). */
  readyCount: number;
}

/** Consecutive days in the same city collapse into one stay, in date order. Days with no city are skipped. */
export function cityStays(days: readonly Day[], items: readonly Item[]): CityStay[] {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const out: CityStay[] = [];
  for (const day of sorted) {
    const found = cityForDay(day, items.filter((i) => i.dayId === day.id))?.city.trim();
    if (!found) continue;
    const last = out[out.length - 1];
    if (last && cityKey(last.city) === cityKey(found)) {
      last.lastDate = day.date;
      last.nights += 1;
    } else {
      out.push({ city: found, firstDate: day.date, lastDate: day.date, nights: 1 });
    }
  }
  return out;
}

export function cityReadiness(
  days: readonly Day[],
  items: readonly Item[],
  /** City names the stored map pack covers, or null when there is no pack. */
  packCities: readonly string[] | null,
): CityReadiness[] {
  const packed = packCities ? new Set(packCities.map(cityKey)) : null;
  return cityStays(days, items).map((stay) => {
    const essentials = contentForPlace(stay.city) !== null;
    const phrasesNeeded = !isHomePlace(stay.city);
    const phrases = !phrasesNeeded || phrasesForPlace(stay.city) !== null;
    const map = packed ? packed.has(cityKey(stay.city)) : null;
    return { ...stay, essentials, phrases, phrasesNeeded, map, readyCount: [essentials, phrases, map === true].filter(Boolean).length };
  });
}

/** The next stay (after today, else the one under way) that is not fully ready, or null. Drives the "before you move" prompt. */
export function nextCityToPrepare(rows: readonly CityReadiness[], todayISO: string): CityReadiness | null {
  const upcoming = rows.find((r) => r.firstDate > todayISO && r.readyCount < 3);
  return upcoming ?? rows.find((r) => r.firstDate <= todayISO && r.lastDate >= todayISO && r.readyCount < 3) ?? null;
}
