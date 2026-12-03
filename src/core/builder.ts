// The itinerary builder's assembly engine. Pure and deterministic: the
// same inputs always produce the same trip. Ids come from the injected
// makeId, dates come from the inputs, and nothing reads the clock or a
// random source. The output is ordinary Trip, Day, and Item data in the
// existing model, so checks, reflow, branches, and sharing work on a
// built trip unchanged.
//
// The rules, from UI-SPEC.md ("The itinerary builder") as implemented:
// - Picks are clustered by their ideal time window: morning before
//   12:00, afternoon 12:00 to 17:00, evening after 17:00. An item must
//   start inside its window; it may run past the window's end.
// - Within a window, a day's visit order chains nearest neighbor over
//   the candidates' catalog coordinates, seeded by the highest
//   priority candidate, so nearby sights sit together instead of
//   zigzagging across the city. Priority (popularity, then duration
//   fit, then id) still decides the seed and the window groups, and
//   candidates without coordinates keep their priority order at the
//   end of their window group.
// - Energy budget: a day's load is its timed minutes plus a travel
//   allowance between its sight stops (haversine distance at
//   TRAVEL_PACE_KMH, an effective door to door city pace). The load
//   may not exceed ENERGY_BUDGET_MIN. Sights that would push a day
//   over budget stay in the pool for a later day, then overflow to
//   the bench. Meal anchors have no fixed venue, so they carry no
//   coordinates and add no travel allowance; legs to or from a sight
//   without coordinates are likewise charged nothing rather than an
//   invented number. The result reports each day's load in dayLoads.
// - A 90 minute block in the mid afternoon (15:00 to 16:30) is reserved
//   while placing, and on a full day (480 or more timed minutes) it is
//   emitted as a protected gap on the Day. Suggestions and reflows
//   never fill protected gaps.
// - Picks that fit on no day of their city become bench items on the
//   city's last day, with clock times and conditions unset.
// - Dishes become meal anchors inside real days: lunch starts inside
//   12:00 to 14:00, dinner inside 18:00 to 21:00, titled with the venue
//   archetype from the dish seed. One dish per meal slot per day.
// - Lodging is not a booking here: when a home base is given for a
//   city, it lands as an untimed anchor titled with the area name on
//   the city's first day. The result also records, per city, the
//   catalog's suggested lodging area (src/data/lodging-areas.ts), so
//   the builder's "Where to sleep" step can show the suggestion and
//   its browse link whether or not a home base was chosen yet.

import type { Day, Item, Trip } from './types';
import type { DishSeed, IdealTimeOfDay, PlaceCandidate } from '../data/places';
import { lodgingAreaForCity, type LodgingArea } from '../data/lodging-areas';

export interface BuilderCityInput {
  city: string;
  country: string;
  /** ISO date of the first day in this city. When omitted, the city
   * starts the day after the previous city's last day. */
  startDate?: string;
  /** Days spent in this city. */
  nights: number;
  /** The traveler's lodging anchor point, or null when not yet known. */
  homeBase?: { areaName: string } | null;
}

export interface BuilderInput {
  title: string;
  createdBy: string;
  createdAtISO: string;
  /** ISO date the trip starts; the first city chains from here when it
   * carries no startDate of its own. */
  startDate: string;
  cities: BuilderCityInput[];
  picks: PlaceCandidate[];
  dishes: DishSeed[];
  makeId: (prefix: string) => string;
}

/** The lodging picture for one city on the built skeleton: the
 * catalog's suggested area (null when the catalog has none), and the
 * home base area the traveler actually chose, if any. */
export interface BuilderLodgingEntry {
  city: string;
  country: string;
  suggestion: LodgingArea | null;
  homeBaseAreaName: string | null;
}

/** One day's energy picture, reported honestly: how much of the day
 * is spent inside sights (timedMin), how much getting between them
 * (travelMin), the total load, and the budget it was held to. */
export interface BuilderDayLoad {
  dayId: string;
  date: string;
  timedMin: number;
  travelMin: number;
  loadMin: number;
  budgetMin: number;
}

export interface BuilderResult {
  trip: Trip;
  days: Day[];
  items: Item[];
  lodging: BuilderLodgingEntry[];
  dayLoads: BuilderDayLoad[];
}

/** What a build could not fit on any day and left on the bench: the
 * count and the names, in the order the items overflowed. The bench
 * items in a BuilderResult are exactly the overflow (the dishes and
 * sights that fit nowhere); the lodging anchor and every placed pick
 * are anchors, so filtering on kind 'bench' names the overflow and
 * nothing else. */
export interface BenchOverflowSummary {
  count: number;
  names: string[];
}

export function benchOverflowSummary(result: BuilderResult): BenchOverflowSummary {
  const names = result.items.filter((i) => i.kind === 'bench').map((i) => i.title);
  return { count: names.length, names };
}

/** The one line summary of a build's bench overflow, or null when
 * everything fit and there is nothing to report. */
export function benchOverflowLine(summary: BenchOverflowSummary): string | null {
  if (summary.count === 0) return null;
  const noun = summary.count === 1 ? 'idea' : 'ideas';
  const verb = summary.count === 1 ? 'is' : 'are';
  return (
    summary.count +
    ' ' +
    noun +
    ' did not fit the days and ' +
    verb +
    ' waiting in Ideas: ' +
    summary.names.join(', ') +
    '.'
  );
}

export const DAY_START_MIN = 480; // 08:00
export const DAY_END_MIN = 1320; // 22:00
export const MAX_TIMED_MIN_PER_DAY = 600;
// The energy budget: a day's load (timed minutes plus the travel
// allowance between its sight stops) may not exceed this. It is the
// same 600 minutes the app already treats as a full day; the budget
// simply stops pretending that getting between stops is free. The
// builder input carries no light day concept, so this one cap serves
// every day.
export const ENERGY_BUDGET_MIN = 600;
// Effective door to door pace for travel between stops in a city:
// walking plus transit legs and the waits between them, averaged.
export const TRAVEL_PACE_KMH = 12;
export const FULL_DAY_MIN = 480;
export const PROTECTED_GAP_START_MIN = 900; // 15:00
export const PROTECTED_GAP_END_MIN = 990; // 16:30
export const LUNCH_WINDOW = { startMin: 720, endMin: 840, durationMin: 60 };
export const DINNER_WINDOW = { startMin: 1080, endMin: 1260, durationMin: 75 };

interface TimeWindow {
  key: Exclude<IdealTimeOfDay, 'any'>;
  startMin: number;
  endMin: number;
}

const WINDOWS: TimeWindow[] = [
  { key: 'morning', startMin: DAY_START_MIN, endMin: 720 },
  { key: 'afternoon', startMin: 720, endMin: 1020 },
  { key: 'evening', startMin: 1020, endMin: DAY_END_MIN },
];

/** The daypart windows, shared: the builder clusters picks by them,
 * and a bench pick's loose daypart preference (core/daypart.ts) seats
 * the pick inside the same window on the journey's timescale. One
 * definition, so a "morning" pick means the same morning everywhere. */
export const DAYPART_WINDOWS: readonly TimeWindow[] = WINDOWS;

const WINDOW_RANK: Record<IdealTimeOfDay, number> = {
  morning: 0,
  afternoon: 1,
  evening: 2,
  any: 3,
};

interface Interval {
  startMin: number;
  endMin: number;
}

interface DraftItem {
  kind: 'anchor' | 'bench';
  title: string;
  notes: string;
  // The catalog candidate's gloss, seeded onto the item's own gloss
  // field at materialization. Only sight drafts carry one.
  gloss?: string;
  startMin: number | null;
  endMin: number | null;
  durationMin: number | null;
}

interface DayWork {
  dayIndex: number;
  cityIndex: number;
  occupied: Interval[];
  timedMin: number;
  lunchUsed: boolean;
  dinnerUsed: boolean;
  lodging: DraftItem | null;
  timed: DraftItem[];
  bench: DraftItem[];
  // Placed sights that carry coordinates, for the travel allowance.
  sightStops: CoordStop[];
}

function addDaysISO(iso: string, days: number): string {
  const parts = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return dt.toISOString().slice(0, 10);
}

function overlaps(startMin: number, endMin: number, other: Interval): boolean {
  return startMin < other.endMin && other.startMin < endMin;
}

// The earliest start at or after winStart, strictly inside the window,
// whose span ends by endLimit and clears every occupied interval.
function earliestStart(
  winStart: number,
  winEnd: number,
  durationMin: number,
  occupied: Interval[],
  endLimit: number,
): number | null {
  const starts = new Set<number>([winStart]);
  for (const o of occupied) {
    if (o.endMin > winStart && o.endMin < winEnd) starts.add(o.endMin);
  }
  const ordered = [...starts].sort((a, b) => a - b);
  for (const s of ordered) {
    if (s < winStart || s >= winEnd) continue;
    if (s + durationMin > endLimit) continue;
    if (occupied.some((o) => overlaps(s, s + durationMin, o))) continue;
    return s;
  }
  return null;
}

function comparePicks(a: PlaceCandidate, b: PlaceCandidate): number {
  return (
    WINDOW_RANK[a.idealTimeOfDay] - WINDOW_RANK[b.idealTimeOfDay] ||
    b.popularity - a.popularity ||
    b.estimatedDurationMin - a.estimatedDurationMin ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

interface Coord {
  lat: number;
  lng: number;
}

interface CoordStop extends Coord {
  startMin: number;
}

function coordOf(p: PlaceCandidate): Coord | null {
  return p.lat !== null && p.lng !== null ? { lat: p.lat, lng: p.lng } : null;
}

const EARTH_RADIUS_KM = 6371;

export function haversineKm(a: Coord, b: Coord): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Travel allowance in minutes between sight stops visited in start
 * order: each leg is its haversine distance at TRAVEL_PACE_KMH,
 * rounded up. Fewer than two stops means no allowance. */
export function travelAllowanceMin(stops: CoordStop[]): number {
  const ordered = [...stops].sort((a, b) => a.startMin - b.startMin);
  let total = 0;
  for (let i = 1; i < ordered.length; i += 1) {
    total += Math.ceil((haversineKm(ordered[i - 1], ordered[i]) / TRAVEL_PACE_KMH) * 60);
  }
  return total;
}

// Nearest neighbor chain over a window group, seeded by the group's
// highest priority candidate that has coordinates. Ties in distance
// keep the earlier (higher priority) candidate, so the chain is
// deterministic. Candidates without coordinates keep their priority
// order at the end of the group.
function nearestNeighborChain(group: PlaceCandidate[]): PlaceCandidate[] {
  const coorded: PlaceCandidate[] = [];
  const uncoorded: PlaceCandidate[] = [];
  for (const p of group) {
    (coordOf(p) ? coorded : uncoorded).push(p);
  }
  if (coorded.length < 2) return [...group];
  const chain: PlaceCandidate[] = [coorded[0]];
  const rest = coorded.slice(1);
  while (rest.length > 0) {
    const last = coordOf(chain[chain.length - 1]) as Coord;
    let bestIdx = 0;
    let bestKm = Infinity;
    for (let i = 0; i < rest.length; i += 1) {
      const km = haversineKm(last, coordOf(rest[i]) as Coord);
      if (km < bestKm) {
        bestKm = km;
        bestIdx = i;
      }
    }
    chain.push(rest.splice(bestIdx, 1)[0]);
  }
  return [...chain, ...uncoorded];
}

// The order in which a day tries the remaining pool: window groups in
// window order (the comparePicks primary key), each group chained
// nearest neighbor. Windows are never crossed by the chaining.
function dayVisitOrder(pool: PlaceCandidate[]): PlaceCandidate[] {
  const sorted = [...pool].sort(comparePicks);
  const groups = new Map<number, PlaceCandidate[]>();
  for (const p of sorted) {
    const rank = WINDOW_RANK[p.idealTimeOfDay];
    const group = groups.get(rank) ?? [];
    group.push(p);
    groups.set(rank, group);
  }
  const out: PlaceCandidate[] = [];
  for (const rank of [0, 1, 2, 3]) {
    const group = groups.get(rank);
    if (group) out.push(...nearestNeighborChain(group));
  }
  return out;
}

function dishNotes(dish: DishSeed): string {
  return (
    'Dish: ' + dish.dish + ' (' + dish.dishLocalName + '). Order: ' +
    dish.orderThis + '. Local test: ' + dish.localTest + '.'
  );
}

export function buildItinerary(input: BuilderInput): BuilderResult {
  const makeId = input.makeId;
  const tripId = makeId('trip');

  // Lay out the days first: ids and dates in a fixed order.
  const dayDates: { cityIndex: number; date: string }[] = [];
  let cursor = input.startDate;
  input.cities.forEach((city, cityIndex) => {
    const start = city.startDate ?? cursor;
    for (let n = 0; n < city.nights; n += 1) {
      dayDates.push({ cityIndex, date: addDaysISO(start, n) });
    }
    cursor = addDaysISO(start, Math.max(city.nights, 0));
  });
  const dayIds = dayDates.map(() => makeId('day'));

  const works: DayWork[] = dayDates.map((d, i) => ({
    dayIndex: i,
    cityIndex: d.cityIndex,
    occupied: [{ startMin: PROTECTED_GAP_START_MIN, endMin: PROTECTED_GAP_END_MIN }],
    timedMin: 0,
    lunchUsed: false,
    dinnerUsed: false,
    lodging: null,
    timed: [],
    bench: [],
    sightStops: [],
  }));
  const worksByCity = new Map<number, DayWork[]>();
  for (const w of works) {
    const list = worksByCity.get(w.cityIndex) ?? [];
    list.push(w);
    worksByCity.set(w.cityIndex, list);
  }

  const place = (work: DayWork, draft: DraftItem): void => {
    work.timed.push(draft);
    if (draft.startMin !== null && draft.endMin !== null) {
      work.occupied.push({ startMin: draft.startMin, endMin: draft.endMin });
      work.timedMin += draft.endMin - draft.startMin;
    }
  };

  // Lodging anchors: one per city, on its first day, when a home base
  // is given. Untimed, so they never consume the day's timed budget.
  // When the chosen area is the catalog's suggested area, the anchor
  // notes carry the suggestion's why line along.
  const lodging: BuilderLodgingEntry[] = input.cities.map((city) => ({
    city: city.city,
    country: city.country,
    suggestion: lodgingAreaForCity(city.city),
    homeBaseAreaName: city.homeBase?.areaName ?? null,
  }));
  input.cities.forEach((city, cityIndex) => {
    if (!city.homeBase) return;
    const first = (worksByCity.get(cityIndex) ?? [])[0];
    if (!first) return;
    const suggestion = lodging[cityIndex].suggestion;
    const why =
      suggestion && suggestion.areaName === city.homeBase.areaName
        ? ' ' + suggestion.why
        : '';
    first.lodging = {
      kind: 'anchor',
      title: city.homeBase.areaName,
      notes: 'Home base in ' + city.city + '.' + why,
      startMin: null,
      endMin: null,
      durationMin: null,
    };
  });

  // Dishes become meal anchors before sights are placed, because their
  // windows are the narrowest. One dish per meal slot per day.
  input.cities.forEach((city, cityIndex) => {
    const cityWorks = worksByCity.get(cityIndex) ?? [];
    if (cityWorks.length === 0) return;
    const cityDishes = input.dishes
      .filter((d) => d.city === city.city)
      .sort((a, b) => (a.dish < b.dish ? -1 : a.dish > b.dish ? 1 : 0));
    for (const dish of cityDishes) {
      let placedDish = false;
      for (const work of cityWorks) {
        const slots = [
          { used: work.lunchUsed, win: LUNCH_WINDOW, mark: () => { work.lunchUsed = true; } },
          { used: work.dinnerUsed, win: DINNER_WINDOW, mark: () => { work.dinnerUsed = true; } },
        ];
        for (const slot of slots) {
          if (slot.used) continue;
          if (work.timedMin + slot.win.durationMin > MAX_TIMED_MIN_PER_DAY) continue;
          const s = earliestStart(slot.win.startMin, slot.win.endMin, slot.win.durationMin, work.occupied, slot.win.endMin);
          if (s === null) continue;
          slot.mark();
          place(work, {
            kind: 'anchor',
            title: dish.venueArchetype,
            notes: dishNotes(dish),
            startMin: s,
            endMin: s + slot.win.durationMin,
            durationMin: slot.win.durationMin,
          });
          placedDish = true;
          break;
        }
        if (placedDish) break;
      }
      if (!placedDish) {
        const last = cityWorks[cityWorks.length - 1];
        last.bench.push({
          kind: 'bench',
          title: dish.venueArchetype,
          notes: dishNotes(dish),
          startMin: null,
          endMin: null,
          durationMin: LUNCH_WINDOW.durationMin,
        });
      }
    }
  });

  // Sights: fill each day of a city from the sorted pool; whatever fits
  // nowhere in the city overflows to the bench on its last day.
  input.cities.forEach((city, cityIndex) => {
    const cityWorks = worksByCity.get(cityIndex) ?? [];
    if (cityWorks.length === 0) return;
    const pool = input.picks.filter((p) => p.city === city.city).sort(comparePicks);
    const remaining = [...pool];
    for (const work of cityWorks) {
      for (const candidate of dayVisitOrder(remaining)) {
        const dur = candidate.estimatedDurationMin;
        if (work.timedMin + dur > MAX_TIMED_MIN_PER_DAY) continue;
        const windows =
          candidate.idealTimeOfDay === 'any'
            ? WINDOWS
            : WINDOWS.filter((w) => w.key === candidate.idealTimeOfDay);
        let start: number | null = null;
        for (const w of windows) {
          start = earliestStart(w.startMin, w.endMin, dur, work.occupied, DAY_END_MIN);
          if (start !== null) break;
        }
        if (start === null) continue;
        // Energy budget: placing this sight must keep the day's load
        // (timed minutes plus the travel allowance over the day's
        // sight stops, this one included) within budget.
        const coord = coordOf(candidate);
        const stops = coord
          ? [...work.sightStops, { startMin: start, lat: coord.lat, lng: coord.lng }]
          : work.sightStops;
        if (work.timedMin + dur + travelAllowanceMin(stops) > ENERGY_BUDGET_MIN) continue;
        place(work, {
          kind: 'anchor',
          title: candidate.name,
          notes: candidate.gloss,
          gloss: candidate.gloss,
          startMin: start,
          endMin: start + dur,
          durationMin: dur,
        });
        if (coord) work.sightStops.push({ startMin: start, lat: coord.lat, lng: coord.lng });
        remaining.splice(remaining.indexOf(candidate), 1);
      }
    }
    const last = cityWorks[cityWorks.length - 1];
    for (const candidate of remaining) {
      last.bench.push({
        kind: 'bench',
        title: candidate.name,
        notes: candidate.gloss,
        gloss: candidate.gloss,
        startMin: null,
        endMin: null,
        durationMin: candidate.estimatedDurationMin,
      });
    }
  });

  // Materialize days and items. Item ids and sort orders are assigned
  // in final display order per day: lodging first, timed items by
  // start, then bench items in the order they overflowed.
  const days: Day[] = [];
  const items: Item[] = [];
  works.forEach((work, i) => {
    const city = input.cities[work.cityIndex];
    const day: Day = {
      id: dayIds[i],
      tripId,
      date: dayDates[i].date,
      title: city.city,
      note: '',
    };
    if (work.timedMin >= FULL_DAY_MIN) {
      day.protectedGaps = [
        { startMin: PROTECTED_GAP_START_MIN, endMin: PROTECTED_GAP_END_MIN, label: 'Do nothing' },
      ];
    }
    days.push(day);

    const timed = [...work.timed].sort(
      (a, b) => (a.startMin ?? 0) - (b.startMin ?? 0) || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0),
    );
    const drafts: DraftItem[] = [
      ...(work.lodging ? [work.lodging] : []),
      ...timed,
      ...work.bench,
    ];
    drafts.forEach((draft, idx) => {
      items.push({
        id: makeId('item'),
        tripId,
        dayId: day.id,
        kind: draft.kind,
        title: draft.title,
        notes: draft.notes,
        ...(draft.gloss ? { gloss: draft.gloss } : {}),
        startMin: draft.startMin,
        endMin: draft.endMin,
        durationMin: draft.durationMin,
        leaveByBufferMin: null,
        conditions: null,
        booking: null,
        branchId: null,
        branchOptionId: null,
        status: 'planned',
        sortOrder: (idx + 1) * 10,
        costAmount: null,
        costCurrency: null,
        createdBy: input.createdBy,
        visibility: 'private',
        createdAtISO: input.createdAtISO,
      });
    });
  });

  const trip: Trip = {
    id: tripId,
    title: input.title,
    startDate: days.length > 0 ? days[0].date : input.startDate,
    endDate: days.length > 0 ? days[days.length - 1].date : input.startDate,
    destinations: input.cities.map((c) => c.city),
    createdBy: input.createdBy,
    createdAtISO: input.createdAtISO,
  };

  const dayLoads: BuilderDayLoad[] = works.map((work, i) => {
    const travelMin = travelAllowanceMin(work.sightStops);
    return {
      dayId: dayIds[i],
      date: dayDates[i].date,
      timedMin: work.timedMin,
      travelMin,
      loadMin: work.timedMin + travelMin,
      budgetMin: ENERGY_BUDGET_MIN,
    };
  });

  return { trip, days, items, lodging, dayLoads };
}
