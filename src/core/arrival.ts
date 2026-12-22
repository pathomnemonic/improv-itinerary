// Arrival mode: when the traveler reaches a new city, one short stack of cards
// for the first stretch there: how to pay, how to ride from where they are,
// cash and data basics, a first good meal nearby, and the safety essentials.
// Pure and offline. Everything shown comes from data already in the app
// (Essentials, the dish and place catalogs, the traveler's own Guide notes);
// a traveler who just landed may have no connection yet.
//
// Two triggers, whichever fires first:
//   schedule: the itinerary's own arrival time for a new city has passed;
//   device:   a location fix puts the traveler in a trip city they were not
//             in before (only when they turned location on).
// Each arrival is shown once (arrivalKey), however it was detected.

import { haversineM, type LatLng } from './day-map';
import { cityForDay } from './jit';
import { contentForPlace, cityNotesFor } from '../data/essentials-content';
import { dishesForCity } from '../data/dishes';
import { candidatesForCity, PLACE_CANDIDATES } from '../data/places';
import { placeHoursLabel } from './place-hours';
import { utcToLocalInZone, zoneForCity } from './tz';
import type { Day, GuideNote, Item, Trip } from './types';

export type ArrivalSource = 'schedule' | 'device';

export interface Arrival {
  key: string;
  tripId: string;
  city: string;
  /** The yyyy-mm-dd the arrival belongs to (the day it starts). */
  dateIso: string;
  /** When the itinerary says they arrive (epoch ms). */
  atMs: number;
  source: ArrivalSource;
}

export const ARRIVAL_WINDOW_MS = 20 * 3_600_000;
export const CITY_RADIUS_M = 30_000;

const norm = (s: string): string => s.trim().toLowerCase();

export function arrivalKey(tripId: string, city: string, dateIso: string): string {
  return tripId + '|' + norm(city) + '|' + dateIso;
}

// ---------- scheduled arrivals, from the itinerary ----------

function dayStartMs(day: Day, items: readonly Item[], city: string): number {
  const zone = zoneForCity(city);
  const timed = items.filter((i) => i.dayId === day.id && i.status !== 'dropped' && i.startMin !== null);
  const startMin = timed.length ? Math.min(...timed.map((i) => i.startMin as number)) : 9 * 60;
  const [y, m, d] = day.date.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    // A corrupt day.date cannot be placed in its zone. Fall back to the
    // date's UTC day start when the string parses at all; when it does
    // not, the arrival never comes due rather than poisoning the
    // schedule with NaN.
    const parsed = Date.parse(day.date);
    return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
  }
  const noonUtc = Date.UTC(y, m - 1, d, 12, 0);
  const offsetMin = zone ? (utcToLocalInZone(zone, noonUtc)?.offsetMin ?? 0) : 0;
  return Date.UTC(y, m - 1, d, 0, 0) + startMin * 60_000 - offsetMin * 60_000;
}

/** Every new city the itinerary reaches, with the time it says they arrive. */
export function scheduledArrivals(trip: Trip, days: readonly Day[], items: readonly Item[]): Arrival[] {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const out: Arrival[] = [];
  let prev: string | null = null;
  for (const day of sorted) {
    const dc = cityForDay(day, items.filter((i) => i.dayId === day.id));
    const city = dc?.city ? dc.city.trim() : '';
    if (!city) continue;
    if (prev !== null && norm(prev) === norm(city)) continue;
    prev = city;
    // The deciding booking's own arrival instant, when it has one.
    const ref = dc?.refItemId ? items.find((i) => i.id === dc.refItemId) : undefined;
    const at = ref?.booking?.arrivalUtc ? Date.parse(ref.booking.arrivalUtc) : NaN;
    const atMs = Number.isFinite(at) ? at : dayStartMs(day, items, city);
    out.push({ key: arrivalKey(trip.id, city, day.date), tripId: trip.id, city, dateIso: day.date, atMs, source: 'schedule' });
  }
  return out;
}

/** The arrival whose time has just passed and has not been shown. */
export function dueScheduledArrival(arrivals: readonly Arrival[], nowMs: number, shown: ReadonlySet<string>): Arrival | null {
  const due = arrivals
    .filter((a) => a.atMs <= nowMs && nowMs < a.atMs + ARRIVAL_WINDOW_MS && !shown.has(a.key))
    .sort((a, b) => b.atMs - a.atMs);
  return due[0] ?? null;
}

// ---------- the device: which trip city is the traveler in ----------

/** A city's centre from the places catalog and the trip's own pinned stops. */
export function cityCenter(city: string, extra: readonly LatLng[] = []): LatLng | null {
  const pts: LatLng[] = [
    ...candidatesForCity(city).filter((c) => c.lat !== null && c.lng !== null).map((c) => ({ lat: c.lat as number, lng: c.lng as number })),
    ...extra,
  ];
  if (!pts.length) return null;
  // The median keeps one far away pin from dragging the centre.
  const med = (v: number[]): number => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
  return { lat: med(pts.map((p) => p.lat)), lng: med(pts.map((p) => p.lng)) };
}

/** The trip city a fix is in, or null. */
export function cityAtFix(fix: LatLng, cities: readonly { city: string; extra?: LatLng[] }[]): string | null {
  let best: { city: string; d: number } | null = null;
  for (const c of cities) {
    const centre = cityCenter(c.city, c.extra ?? []);
    if (!centre) continue;
    const d = haversineM(fix, centre);
    if (d <= CITY_RADIUS_M && (!best || d < best.d)) best = { city: c.city, d };
  }
  return best ? best.city : null;
}

/** A device arrival: the fix is in a trip city that is not the last one seen. */
export function deviceArrival(input: {
  tripId: string;
  fix: LatLng;
  cities: readonly { city: string; extra?: LatLng[] }[];
  lastCity: string | null;
  todayIso: string;
  nowMs: number;
}): { arrival: Arrival | null; city: string | null } {
  const city = cityAtFix(input.fix, input.cities);
  if (!city) return { arrival: null, city: null };
  if (input.lastCity !== null && norm(input.lastCity) === norm(city)) return { arrival: null, city };
  return {
    city,
    arrival: { key: arrivalKey(input.tripId, city, input.todayIso), tripId: input.tripId, city, dateIso: input.todayIso, atMs: input.nowMs, source: 'device' },
  };
}

/** Whether this arrival was already covered by another that day (device and schedule dedupe). */
export function alreadyShown(a: Arrival, shown: ReadonlySet<string>): boolean {
  if (shown.has(a.key)) return true;
  // The same city within a day of a shown one is the same arrival.
  const prefix = a.tripId + '|' + norm(a.city) + '|';
  for (const k of shown) {
    if (!k.startsWith(prefix)) continue;
    const d = Date.parse(k.slice(prefix.length));
    if (Number.isFinite(d) && Math.abs(d - Date.parse(a.dateIso)) <= 86_400_000) return true;
  }
  return false;
}

export function arrivalNotification(city: string): { title: string; body: string } {
  return {
    title: 'Welcome to ' + city,
    body: 'How to pay, ride, get online, a first meal and safety. Works without a connection. Tap to open.',
  };
}

// ---------- the cards ----------

export type LineSource = 'built-in' | 'guide' | 'ai';
export type CardId = 'pay' | 'ride' | 'data' | 'meal' | 'safety';

export interface ArrivalLine {
  text: string;
  source: LineSource;
}
export interface ArrivalAction {
  label: string;
  href?: string;
  /** An in-app data-action, with its data attributes. */
  action?: { name: string; data: Record<string, string> };
}
export interface ArrivalCard {
  id: CardId;
  title: string;
  lead: string;
  lines: ArrivalLine[];
  actions: ArrivalAction[];
}

export interface CardInput {
  tripId: string;
  city: string;
  guide: readonly GuideNote[];
  /** The latest position, when the traveler allowed one. */
  fix?: LatLng | null;
  now: Date;
  dateIso: string;
  /** Where they are staying first, when the itinerary says. */
  stay?: { title: string; address: string } | null;
  directionsUrl: (query: string) => string;
  /** Pinned stops in this city, to find the city centre. */
  extraPoints?: LatLng[];
}

function guideLines(guide: readonly GuideNote[], sections: GuideNote['section'][], city: string, country: string | null, max: number): ArrivalLine[] {
  const places = new Set([norm(city), country ? norm(country) : '', ''].filter((p, i) => p !== '' || i === 2));
  const out: ArrivalLine[] = [];
  for (const n of guide) {
    if (!sections.includes(n.section) || !places.has(norm(n.place))) continue;
    const body = n.body.trim().replace(/\s+/g, ' ');
    const text = (n.title ? n.title.trim() + ': ' : '') + (body.length > 220 ? body.slice(0, 217).trimEnd() + '...' : body);
    out.push({ text, source: n.source === 'ai' ? 'ai' : 'guide' });
    if (out.length >= max) break;
  }
  return out;
}

const COUNTRY_OF_CITY = (city: string): string | null => {
  const c = PLACE_CANDIDATES.find((p) => norm(p.city) === norm(city));
  return c ? c.country : (contentForPlace(city)?.country ?? null);
};

export function buildArrivalCards(input: CardInput): ArrivalCard[] {
  const { city } = input;
  const country = COUNTRY_OF_CITY(city);
  const cards: ArrivalCard[] = [];

  // Pay and cash.
  const pay = guideLines(input.guide, ['money'], city, country, 3);
  cards.push({
    id: 'pay',
    title: 'Pay and cash',
    lead: 'Sort money out in the first hour.',
    lines: [
      ...pay,
      { text: 'Use cash machines attached to a bank. If one offers to charge you in your own currency, choose the local currency instead.', source: 'built-in' },
      { text: 'Keep a little local cash for the first few hours, before you know where cards are taken.', source: 'built-in' },
    ],
    actions: [],
  });

  // Ride from where they are.
  const ride = guideLines(input.guide, ['getting-around', 'arrival'], city, country, 3);
  const rideLines: ArrivalLine[] = [...ride];
  const rideActions: ArrivalAction[] = [];
  if (input.stay?.address) {
    rideLines.push({ text: 'Your first stay: ' + input.stay.title + ', ' + input.stay.address + '.', source: 'built-in' });
    rideActions.push({ label: 'Directions to your stay', href: input.directionsUrl(input.stay.address) });
  }
  rideLines.push({ text: 'Use the official taxi rank or a ride app you already trust. Agree the price or the meter before you get in.', source: 'built-in' });
  cards.push({ id: 'ride', title: 'Getting from here', lead: input.stay ? 'To ' + input.stay.title + '.' : 'Into the city.', lines: rideLines, actions: rideActions });

  // Data.
  const data = guideLines(input.guide, ['connectivity'], city, country, 3);
  cards.push({
    id: 'data',
    title: 'Getting online',
    lead: 'Your tickets and this guide already work without data.',
    lines: [
      ...data,
      { text: 'Airport and station Wi-Fi is usually the quickest first connection. Save offline maps while you are on it.', source: 'built-in' },
    ],
    actions: [{ label: 'Save an offline map', href: '#/trip/' + input.tripId + '/offline' }],
  });

  // A first good meal nearby.
  const centre = cityCenter(city, input.extraPoints ?? []);
  const from = input.fix ?? centre;
  const food = candidatesForCity(city)
    .filter((c) => c.tags.includes('food'))
    .map((c) => ({ c, d: from && c.lat !== null && c.lng !== null ? haversineM(from, { lat: c.lat, lng: c.lng }) : null }))
    .sort((a, b) => (a.d !== null && b.d !== null ? a.d - b.d : 0) || b.c.popularity - a.c.popularity)
    .slice(0, 2);
  const dish = dishesForCity(city).find((d) => d.fit !== 'weak');
  const mealLines: ArrivalLine[] = [];
  const mealActions: ArrivalAction[] = [];
  for (const { c, d } of food) {
    const hours = placeHoursLabel(c, input.dateIso, input.now);
    const away = d !== null ? ' About ' + (d < 950 ? Math.max(100, Math.round(d / 50) * 50) + ' m' : (d / 1000).toFixed(1) + ' km') + (input.fix ? ' from you.' : ' from the centre.') : '';
    mealLines.push({ text: c.name + '. ' + c.gloss + away + (hours ? ' ' + hours + '.' : ''), source: 'built-in' });
    mealActions.push({ label: 'Directions to ' + (c.shortName ?? c.name), href: input.directionsUrl(c.name + ', ' + c.city) });
  }
  if (dish) mealLines.push({ text: 'Try ' + dish.dish + ': ' + dish.orderThis + '. Look for ' + dish.venueArchetype.toLowerCase() + '.', source: 'built-in' });
  if (mealLines.length) cards.push({ id: 'meal', title: 'A first good meal', lead: 'Close and worth it.', lines: mealLines, actions: mealActions });

  // Safety.
  const content = contentForPlace(city) ?? (country ? contentForPlace(country) : null);
  const safety: ArrivalLine[] = [];
  const cityNotes = cityNotesFor(city);
  for (const n of cityNotes.slice(0, 2)) safety.push({ text: n, source: 'built-in' });
  for (const n of (content?.safetyNotes ?? []).slice(0, 3 - Math.min(2, cityNotes.length))) safety.push({ text: n, source: 'built-in' });
  safety.push(...guideLines(input.guide, ['safety', 'emergency'], city, country, 2));
  const numbers = (content?.emergency ?? []).filter((e) => /^[+\d][\d\s()-]*$/.test(e.number));
  cards.push({
    id: 'safety',
    title: 'Safety first',
    lead: content ? 'From Essentials for ' + content.country + '.' : 'Keep the local emergency number handy.',
    lines: safety,
    actions: numbers.slice(0, 3).map((e) => ({ label: 'Call ' + e.label + ' ' + e.number, href: 'tel:' + e.number.replace(/[^\d+]/g, '') })),
  });

  return cards;
}
