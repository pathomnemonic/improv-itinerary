// Trip book: a keepsake assembled from the plan, extended so each finished day also becomes a
// living keepsake page with a route, photos, weather and the traveler's one line. Pure, except
// for the ctx inputs the caller passes. It reads only what the traveler entered; it includes
// private notes only when asked, so a book made to hand to someone else leaves them out.

import { cityForDay } from './jit';
import { awardsFor, postcardsFor, type Award, type Postcard } from './postcards';
import { minutesToLabel } from './time';
import { isDayFinished } from './day-wrap';
import type { Day, Item, Trip } from './types';
import type { PhotoRecord } from '../services/photos';
import { asOfLabel, type StoredForecast } from '../services/forecast-last-good';

export interface BookStop {
  time: string;
  title: string;
  note: string;
  fate: 'went' | 'planned' | 'skipped';
}

export interface BookPage {
  date: string;
  title: string;
  city: string | null;
  stops: BookStop[];
  /** Stop coordinates in day order, from the items' places. Only populated for finished days. */
  route: { lat: number; lon: number }[];
  /** At most 4 photos for the day. Only populated for finished days. */
  photos: { id: string; takenAtISO: string | null }[];
  /** Weather summary from the last good forecast, or null. */
  weatherLine: string | null;
  /** The traveler's one line recap, or null. */
  oneLine: string | null;
  /** True when the day is finished by the isDayFinished rule. */
  finished: boolean;
}

export interface TripBook {
  title: string;
  startDate: string;
  endDate: string;
  cities: string[];
  dayCount: number;
  stopCount: number;
  pages: BookPage[];
  postcards: Postcard[];
  awards: Award[];
}

/** The derived inputs that pageForDay needs. No stored model, no new field on any type. */
export interface PageForDayCtx {
  /** All PhotoRecords for this day, already in the service's capture time order. */
  dayPhotos: readonly PhotoRecord[];
  /** The last good forecast lookup result for this day's city and date, or null. */
  storedForecast: StoredForecast | null;
  /** The traveler's one line recap text for this day, or null when blank or absent. */
  oneLine: string | null;
  /** The current minute of day, for the isDayFinished check. */
  nowMin: number;
  /** Whether to include private notes. */
  includePrivateNotes: boolean;
  /** Current wall clock ms, for the weather "as of" label. */
  nowMs: number;
  /** How a Celsius value is written (the traveler's temperature preference). Bare degrees when absent. */
  formatTemp?: (celsius: number) => string;
}

function timeOf(i: Item): string {
  if (i.startMin === null) return '';
  const end = i.endMin ?? (i.durationMin ? i.startMin + i.durationMin : null);
  return minutesToLabel(i.startMin) + (end !== null && end !== i.startMin ? ' to ' + minutesToLabel(end % 1440) : '');
}

/** Sort items the same way buildTripBook sorts its stops: startMin then sortOrder. */
function sortDayItems(allItems: readonly Item[], dayId: string): Item[] {
  return [...allItems]
    .filter((i) => i.dayId === dayId && (i.kind !== 'bench' || i.startMin !== null))
    .sort((a, b) => (a.startMin ?? 1e9) - (b.startMin ?? 1e9) || a.sortOrder - b.sortOrder);
}

/**
 * Choose up to 4 photos: those attached to the day's items first (in the service's own order),
 * then the rest of the day's photos by earliest taken time.
 */
function choosePhotos(
  dayPhotos: readonly PhotoRecord[],
  dayItemIds: ReadonlySet<string>,
): { id: string; takenAtISO: string | null }[] {
  const attached: PhotoRecord[] = [];
  const rest: PhotoRecord[] = [];
  for (const p of dayPhotos) {
    if (dayItemIds.has(p.itemId)) attached.push(p);
    else rest.push(p);
  }
  // rest by earliest taken time
  rest.sort((a, b) => {
    const aT = a.takenAtISO ? Date.parse(a.takenAtISO) : Infinity;
    const bT = b.takenAtISO ? Date.parse(b.takenAtISO) : Infinity;
    if (aT !== bT) return aT - bT;
    return a.createdAtISO.localeCompare(b.createdAtISO) || a.id.localeCompare(b.id);
  });
  return [...attached, ...rest].slice(0, 4).map((p) => ({ id: p.id, takenAtISO: p.takenAtISO }));
}

/**
 * Build the route: stop coordinates in day order from the items' places.
 * Skips items with no coords.
 */
function buildRoute(sortedItems: readonly Item[]): { lat: number; lon: number }[] {
  const pts: { lat: number; lon: number }[] = [];
  for (const it of sortedItems) {
    const c = it.coords;
    if (c && typeof c.lat === 'number' && typeof c.lng === 'number') {
      pts.push({ lat: c.lat, lon: c.lng });
    }
  }
  return pts;
}

/**
 * Derive the weather line from a stored forecast. Plain words, no em dashes.
 * Includes the "as of" label so the line is honestly dated.
 */
function weatherLineFrom(sf: StoredForecast | null, nowMs: number, fmt?: (c: number) => string): string | null {
  if (!sf) return null;
  const f = sf.forecast;
  const asOf = asOfLabel(sf.fetchedAtMs, nowMs);
  const t = fmt ?? ((c: number) => c + '\u00B0');
  return (f.label ? f.label + ', ' : '') + t(f.highC) + ' / ' + t(f.lowC) + ' (' + asOf + ')';
}

/** Build a single day's keepsake page. Exported so callers can build one page at a time. */
export function pageForDay(
  trip: Trip,
  day: Day,
  items: readonly Item[],
  ctx: PageForDayCtx,
): BookPage {
  const mine = sortDayItems(items, day.id);
  const finished = isDayFinished(mine, ctx.nowMin);
  const dayItemIds = new Set(mine.map((i) => i.id));

  return {
    date: day.date,
    title: day.title,
    city: cityForDay(day, items.filter((i) => i.dayId === day.id))?.city ?? null,
    stops: mine.map((i) => ({
      time: timeOf(i),
      title: i.title,
      note: ctx.includePrivateNotes || i.visibility === 'shared' ? i.notes.split('\n')[0].trim() : '',
      fate: i.status === 'done' ? 'went' : i.status === 'dropped' ? 'skipped' : 'planned',
    })),
    route: finished ? buildRoute(mine) : [],
    photos: finished ? choosePhotos(ctx.dayPhotos, dayItemIds) : [],
    weatherLine: finished ? weatherLineFrom(ctx.storedForecast, ctx.nowMs, ctx.formatTemp) : null,
    oneLine: finished ? (ctx.oneLine ?? null) : null,
    finished,
  };
}

export function buildTripBook(
  trip: Trip,
  days: readonly Day[],
  items: readonly Item[],
  opts: { includePrivateNotes?: boolean; ctxPerDay?: ReadonlyMap<string, PageForDayCtx> } = {},
): TripBook {
  const sortedDays = [...days].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const pages: BookPage[] = sortedDays.map((d) => {
    const ctx = opts.ctxPerDay?.get(d.id);
    if (ctx) {
      return pageForDay(trip, d, items, ctx);
    }
    // No ctx provided: plan-only page (preserves existing behavior, keepsake fields empty).
    const mine = items
      .filter((i) => i.dayId === d.id && (i.kind !== 'bench' || i.startMin !== null))
      .sort((a, b) => (a.startMin ?? 1e9) - (b.startMin ?? 1e9) || a.sortOrder - b.sortOrder);
    return {
      date: d.date,
      title: d.title,
      city: cityForDay(d, items.filter((i) => i.dayId === d.id))?.city ?? null,
      stops: mine.map((i) => ({
        time: timeOf(i),
        title: i.title,
        note: opts.includePrivateNotes || i.visibility === 'shared' ? i.notes.split('\n')[0].trim() : '',
        fate: i.status === 'done' ? 'went' : i.status === 'dropped' ? 'skipped' : 'planned',
      })),
      route: [],
      photos: [],
      weatherLine: null,
      oneLine: null,
      finished: false,
    };
  });
  const postcards = postcardsFor(days, items);
  return {
    title: trip.title,
    startDate: trip.startDate,
    endDate: trip.endDate,
    cities: trip.destinations.length ? [...trip.destinations] : postcards.map((p) => p.city),
    dayCount: sortedDays.length,
    stopCount: pages.reduce((n, p) => n + p.stops.filter((s) => s.fate !== 'skipped').length, 0),
    pages,
    postcards,
    awards: awardsFor(days, items),
  };
}
