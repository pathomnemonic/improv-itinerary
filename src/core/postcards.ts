// Postcards and awards: the fun end-of-trip recap, derived entirely from the plan (nothing stored).
// A postcard per stay ("Greetings from Seville") and a handful of light-hearted awards. Pure.
// The awards only ever read times, counts and places the traveler already entered, and every one
// states the fact behind it, so a silly title never hides a real number.

import { canonicalCountry, countryForPlace } from '../data/gazetteer';
import { cityStays } from './city-readiness';
import { minutesToLabel } from './time';
import { dayLoad } from './energy';
import { formatKm } from './prefs';
import type { Day, Item } from './types';

export interface Postcard {
  city: string;
  country: string | null;
  firstDate: string;
  lastDate: string;
  nights: number;
  /** Planned things during the stay, ideas and dropped items excluded. */
  stops: number;
  /** 0 to 359, stable for a city name so a postcard keeps its colour. */
  hue: number;
  /** The short caption on the back. */
  line: string;
}

export interface Award {
  id: string;
  title: string;
  detail: string;
}

function hueFor(city: string): number {
  let h = 7;
  for (const ch of city.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function counted(i: Item): boolean {
  return i.kind !== 'bench' && i.status !== 'dropped';
}

export function captionFor(city: string, nights: number, stops: number): string {
  const n = nights === 1 ? 'One night' : nights + ' nights';
  if (stops === 0) return n + ' in ' + city + '. Nothing planned, which is its own kind of plan.';
  return n + ', ' + stops + (stops === 1 ? ' plan' : ' plans') + '. Wish you were here.';
}

export function postcardsFor(days: readonly Day[], items: readonly Item[]): Postcard[] {
  return cityStays(days, items).map((s) => {
    const inStay = new Set(days.filter((d) => d.date >= s.firstDate && d.date <= s.lastDate).map((d) => d.id));
    const stops = items.filter((i) => inStay.has(i.dayId) && counted(i)).length;
    return {
      city: s.city,
      country: countryForPlace(s.city),
      firstDate: s.firstDate,
      lastDate: s.lastDate,
      nights: s.nights,
      stops,
      hue: hueFor(s.city),
      line: captionFor(s.city, s.nights, stops),
    };
  });
}

export function awardsFor(days: readonly Day[], items: readonly Item[]): Award[] {
  const out: Award[] = [];
  const dayOf = new Map(days.map((d) => [d.id, d]));
  const timed = items.filter((i) => counted(i) && i.startMin !== null && dayOf.has(i.dayId));

  const early = [...timed].sort((a, b) => (a.startMin as number) - (b.startMin as number))[0];
  if (early && (early.startMin as number) < 7 * 60 + 30) {
    out.push({ id: 'early', title: 'Early bird', detail: early.title + ' at ' + minutesToLabel(early.startMin as number) + '.' });
  }
  const lateOf = (i: Item): number => i.endMin ?? (i.startMin as number) + (i.durationMin ?? 0);
  const late = [...timed].sort((a, b) => lateOf(b) - lateOf(a))[0];
  if (late && lateOf(late) >= 22 * 60) {
    out.push({ id: 'night', title: 'Night owl', detail: late.title + ' until ' + minutesToLabel(lateOf(late) % 1440) + '.' });
  }
  const perDay = new Map<string, number>();
  for (const i of items) if (counted(i) && dayOf.has(i.dayId)) perDay.set(i.dayId, (perDay.get(i.dayId) ?? 0) + 1);
  let busiest: [string, number] | null = null;
  for (const e of perDay) if (!busiest || e[1] > busiest[1]) busiest = e;
  if (busiest && busiest[1] >= 4) {
    out.push({ id: 'busy', title: 'Busiest day', detail: (dayOf.get(busiest[0])?.title || 'One day') + ' with ' + busiest[1] + ' plans.' });
  }
  const stays = cityStays(days, items);
  const longest = [...stays].sort((a, b) => b.nights - a.nights)[0];
  if (longest && stays.length > 1 && longest.nights >= 3) {
    out.push({ id: 'slow', title: 'Slow traveler', detail: longest.nights + ' nights in ' + longest.city + '.' });
  }
  const countries = new Set(stays.map((s) => countryForPlace(s.city)).filter((c): c is string => !!c).map((c) => canonicalCountry(c) ?? c));
  if (countries.size >= 2) {
    out.push({ id: 'roamer', title: 'Border hopper', detail: countries.size + ' countries, ' + stays.length + ' stays.' });
  } else if (stays.length >= 3) {
    out.push({ id: 'roamer', title: 'Road warrior', detail: stays.length + ' stops along the way.' });
  }
  // The longest walk, from the same estimate the Energy meter uses.
  let walkDay: Day | null = null;
  let walkKm = 0;
  for (const d of days) {
    const km = dayLoad(items.filter((i) => i.dayId === d.id)).walkKm;
    if (km > walkKm) { walkKm = km; walkDay = d; }
  }
  if (walkDay && walkKm >= 5) {
    out.push({ id: 'walker', title: 'Most walked day', detail: (walkDay.title || 'One day') + ', about ' + formatKm(walkKm) + ' on foot.' });
  }
  const flights = items.filter((i) => counted(i) && i.booking?.subtype === 'flight').length;
  if (flights >= 2) out.push({ id: 'flyer', title: 'Frequent flyer', detail: flights + ' flights.' });
  const free = days.filter((d) => !perDay.get(d.id)).length;
  if (free >= 1 && days.length >= 5) out.push({ id: 'free', title: 'Master of the free day', detail: free + (free === 1 ? ' day' : ' days') + ' left open on purpose.' });
  return out;
}
