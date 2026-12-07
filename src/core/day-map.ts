// Day map and route logic: the pure half of the map and route
// layer (parity build step 2). Everything here is presentation and
// proposal data only: which of the day's placed blocks carry
// coordinates, in what order the day visits them, what order would
// travel least, and which catalog places lie near the day's line.
// Nothing here writes, fetches, or reads the clock.
//
// Coordinates come from the caller through a resolver (the app
// passes the catalog resolver from services/travel-time-osrm, so a
// block is placed exactly where the travel time provider places
// it). A block whose title resolves to no catalog coordinates is
// simply not a stop: the map never invents a position, the same
// honesty rule the OSRM travel time provider follows.
//
// Fixed and movable follow the app's own words: an anchor or a
// booking is Fixed (see ui/day-list.ts: "A Fixed item (anchor or
// booking)") and never moves; a placed bench idea is movable and
// may trade time slots with another movable idea. Route
// optimization permutes movable items among the movable slots
// only, so a Fixed block keeps its slot, its start time, and its
// position in the day's sequence by construction.

import type { Item } from './types';

export interface LatLng {
  lat: number;
  lng: number;
}

export type CoordsResolverForItem = (item: Item) => LatLng | null;

/** One placed block on the day's map, in day order. */
export interface DayStop {
  item: Item;
  coords: LatLng;
  /** 1 based position among the day's mapped stops. */
  number: number;
  /** Fixed blocks (anchors and bookings) never move. */
  fixed: boolean;
  /** The block's length in minutes, when the record states one. */
  durationMin: number | null;
}

function validCoords(c: LatLng | null | undefined): c is LatLng {
  return (
    !!c &&
    Number.isFinite(c.lat) &&
    Number.isFinite(c.lng) &&
    Math.abs(c.lat) <= 90 &&
    Math.abs(c.lng) <= 180
  );
}

export function isFixedTimeBlock(item: Item): boolean {
  return item.kind === 'booking' || item.kind === 'anchor';
}

export function itemDurationMin(item: Item): number | null {
  if (item.startMin !== null && item.endMin !== null && item.endMin > item.startMin) {
    return item.endMin - item.startMin;
  }
  return item.durationMin;
}

/**
 * The day's mapped stops, in day order: planned and done blocks
 * that carry a start time (a place on the day's timeline) and
 * resolve to coordinates, sorted by start time, then by the day's
 * own sort order. Dropped blocks and unplaced ideas are not stops.
 */
export function buildDayStops(
  items: readonly Item[],
  resolveCoords: CoordsResolverForItem,
): DayStop[] {
  const placed = items
    .filter((i) => i.status !== 'dropped' && i.startMin !== null)
    .sort(
      (a, b) =>
        (a.startMin as number) - (b.startMin as number) || a.sortOrder - b.sortOrder,
    );
  const stops: DayStop[] = [];
  for (const item of placed) {
    const coords = resolveCoords(item);
    if (!validCoords(coords)) continue;
    stops.push({
      item,
      coords,
      number: stops.length + 1,
      fixed: isFixedTimeBlock(item),
      durationMin: itemDurationMin(item),
    });
  }
  return stops;
}

// ---------------------------------------------------------------------------
// Geometry (ordering and corridor math only)
// ---------------------------------------------------------------------------

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Great circle distance in metres. Used ONLY as an ordering cost
 *  when no routed durations exist, and for corridor distances:
 *  never presented as a travel time or a routed distance. */
export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Distance in metres from a point to a polyline (the day's route
 *  line), by local equirectangular projection: honest at the scale
 *  of a city day. An empty line has no corridor (Infinity). */
export function distanceToLineM(point: LatLng, line: readonly LatLng[]): number {
  if (line.length === 0 || !validCoords(point)) return Number.POSITIVE_INFINITY;
  line = line.filter(validCoords);
  if (line.length === 0) return Number.POSITIVE_INFINITY;
  if (line.length === 1) return haversineM(point, line[0]);
  const cosLat = Math.cos(toRad(point.lat));
  const px = toRad(point.lng) * cosLat;
  const py = toRad(point.lat);
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 1 < line.length; i++) {
    const ax = toRad(line[i].lng) * cosLat;
    const ay = toRad(line[i].lat);
    const bx = toRad(line[i + 1].lng) * cosLat;
    const by = toRad(line[i + 1].lat);
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const d = Math.hypot(px - cx, py - cy) * EARTH_RADIUS_M;
    if (d < best) best = d;
  }
  return best;
}

// ---------------------------------------------------------------------------
// Route optimization
// ---------------------------------------------------------------------------

/** Cost between two stops, in whatever unit the matrix carries
 *  (routed seconds when OSRM's table answered, metres when the
 *  ordering fell back to straight line distance). */
export type CostMatrix = (fromIndex: number, toIndex: number) => number;

export function haversineCostMatrix(stops: readonly DayStop[]): CostMatrix {
  return (a, b) => haversineM(stops[a].coords, stops[b].coords);
}

/** Total travel cost of a visiting order (an array of stop
 *  indices, in sequence): the sum of consecutive legs. */
export function orderCost(order: readonly number[], cost: CostMatrix): number {
  let total = 0;
  for (let i = 0; i + 1 < order.length; i++) total += cost(order[i], order[i + 1]);
  return total;
}

export interface RouteOrderChange {
  item: Item;
  /** The slot the item moves into: its new start, in minutes. */
  fromStartMin: number;
  toStartMin: number;
  /** The item's new end, when the item carries an end time. */
  toEndMin: number | null;
}

export interface RouteOptimization {
  /** Stop indices in the proposed visiting order. */
  order: number[];
  /** Item updates, one per item whose slot changes. */
  changes: RouteOrderChange[];
  /** Travel cost before, in the matrix's unit. */
  beforeCost: number;
  /** Travel cost after, in the matrix's unit. */
  afterCost: number;
  /** True when the costs are routed durations in seconds (OSRM
   *  table); false when they are straight line metres used for
   *  ordering only, which the review must not state as times. */
  costsAreDurations: boolean;
}

/**
 * The lowest travel order for the day's stops that the local
 * search can find, with Fixed stops pinned to their slots: only
 * movable items trade places, and only among the movable slots,
 * so a Fixed stop's index in the sequence, start time, and
 * neighbours' anchor points never change. The search is a
 * nearest neighbour seed over the movable slots followed by
 * swap and relocation improvement passes; it returns null when
 * fewer than two stops are movable or when the current order
 * already costs no more than the best order found.
 */
export function optimizeDayOrder(
  stops: readonly DayStop[],
  cost: CostMatrix,
  costsAreDurations: boolean,
): RouteOptimization | null {
  const n = stops.length;
  const movableSlots: number[] = [];
  for (let i = 0; i < n; i++) if (!stops[i].fixed) movableSlots.push(i);
  if (movableSlots.length < 2 || n < 2) return null;

  const identity = stops.map((_, i) => i);
  const beforeCost = orderCost(identity, cost);

  // A trade is only allowed when each moved block still ends before
  // the next stop in the day starts: a longer block moved into a
  // short slot would run over whatever follows (a Fixed booking
  // included), which the route review must never propose.
  const feasible = (a: readonly number[]): boolean => {
    for (const slot of movableSlots) {
      if (a[slot] === slot) continue;
      const slotStart = stops[slot].item.startMin;
      const duration = itemDurationMin(stops[a[slot]].item);
      if (slotStart === null || duration === null) continue;
      const nextStart = slot + 1 < n ? stops[slot + 1].item.startMin : null;
      if (nextStart !== null && slotStart + duration > nextStart) return false;
    }
    return true;
  };

  // Assignment: assignment[slot] = stop index placed in that slot.
  // Fixed slots always hold their own stop.
  const assignment = identity.slice();

  // Nearest neighbour seed over movable slots, walking the day in
  // slot order and picking, for each movable slot, the unused
  // movable stop nearest to the stop in the previous slot.
  {
    const remaining = movableSlots.slice();
    for (const slot of movableSlots) {
      if (remaining.length === 1) {
        assignment[slot] = remaining[0];
        remaining.splice(0, 1);
        continue;
      }
      const prevStop = slot === 0 ? null : assignment[slot - 1];
      let pick = remaining[0];
      if (prevStop !== null) {
        let bestCost = Number.POSITIVE_INFINITY;
        for (const candidate of remaining) {
          const c = cost(prevStop, candidate);
          if (c < bestCost) {
            bestCost = c;
            pick = candidate;
          }
        }
      }
      assignment[slot] = pick;
      remaining.splice(remaining.indexOf(pick), 1);
    }
  }

  if (!feasible(assignment)) {
    for (let i = 0; i < n; i++) assignment[i] = i;
  }

  // Improvement passes: swap the stops in two movable slots, or
  // relocate one movable stop to another movable slot (shifting
  // the movable stops between). Fixed slots are never touched, so
  // no accepted move can displace a Fixed stop.
  const assignmentCost = (a: readonly number[]): number => orderCost(a, cost);
  let improved = true;
  let guard = 0;
  while (improved && guard < 200) {
    improved = false;
    guard += 1;
    for (let x = 0; x < movableSlots.length; x++) {
      for (let y = x + 1; y < movableSlots.length; y++) {
        const sx = movableSlots[x];
        const sy = movableSlots[y];
        const next = assignment.slice();
        const tmp = next[sx];
        next[sx] = next[sy];
        next[sy] = tmp;
        if (feasible(next) && assignmentCost(next) < assignmentCost(assignment) - 1e-9) {
          for (let i = 0; i < n; i++) assignment[i] = next[i];
          improved = true;
        }
      }
    }
    for (let x = 0; x < movableSlots.length; x++) {
      for (let y = 0; y < movableSlots.length; y++) {
        if (x === y) continue;
        const movableOrder = movableSlots.map((s) => assignment[s]);
        const [moved] = movableOrder.splice(x, 1);
        movableOrder.splice(y, 0, moved);
        const next = assignment.slice();
        movableSlots.forEach((slot, i) => {
          next[slot] = movableOrder[i];
        });
        if (feasible(next) && assignmentCost(next) < assignmentCost(assignment) - 1e-9) {
          for (let i = 0; i < n; i++) assignment[i] = next[i];
          improved = true;
        }
      }
    }
  }

  const afterCost = assignmentCost(assignment);
  if (!Number.isFinite(beforeCost) || !Number.isFinite(afterCost)) return null;
  if (!(afterCost < beforeCost - 1e-9)) return null;

  const changes: RouteOrderChange[] = [];
  for (const slot of movableSlots) {
    const stopIndex = assignment[slot];
    if (stopIndex === slot) continue;
    const item = stops[stopIndex].item;
    const slotStart = stops[slot].item.startMin;
    if (slotStart === null || item.startMin === null) continue;
    const duration = itemDurationMin(item);
    changes.push({
      item,
      fromStartMin: item.startMin,
      toStartMin: slotStart,
      toEndMin:
        item.endMin !== null && duration !== null ? slotStart + duration : item.endMin,
    });
  }
  if (changes.length === 0) return null;
  return { order: assignment.slice(), changes, beforeCost, afterCost, costsAreDurations };
}

// ---------------------------------------------------------------------------
// Corridor discovery
// ---------------------------------------------------------------------------

export interface CorridorCandidate {
  candidateId: string;
  name: string;
  coords: LatLng;
  /** Metres from the day's route line. */
  distanceM: number;
}

/** The default corridor width: a short walk from the route line. */
export const CORRIDOR_RADIUS_M = 750;

/**
 * Catalog places near the day's route line, as bench candidates:
 * the caller passes the day's city catalog (the app's existing
 * places data only) and the line the day travels (the routed
 * geometry when there is one, the stop to stop line when there is
 * not). Places already on the day, and places with no coordinates,
 * never appear. Nearest first.
 */
export function corridorCandidates(
  line: readonly LatLng[],
  candidates: readonly {
    id: string;
    name: string;
    lat: number | null;
    lng: number | null;
  }[],
  onDayTitles: ReadonlySet<string>,
  radiusM: number = CORRIDOR_RADIUS_M,
): CorridorCandidate[] {
  if (line.length === 0 || !Number.isFinite(radiusM) || radiusM < 0) return [];
  const out: CorridorCandidate[] = [];
  const norm = (t: string): string => t.trim().toLowerCase();
  const onDay = new Set([...onDayTitles].map(norm));
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (candidate.lat === null || candidate.lng === null) continue;
    const coords = { lat: candidate.lat, lng: candidate.lng };
    if (!validCoords(coords)) continue;
    if (onDay.has(norm(candidate.name)) || seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    const distanceM = distanceToLineM(coords, line);
    if (distanceM <= radiusM) {
      out.push({ candidateId: candidate.id, name: candidate.name, coords, distanceM });
    }
  }
  out.sort((a, b) => a.distanceM - b.distanceM || a.name.localeCompare(b.name));
  return out;
}
