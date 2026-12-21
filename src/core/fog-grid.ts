// Fog grid: Web Mercator cell math for the fog of war band.
// Pure module; no DOM, no geolocation, no side effects.
// The cell size is about 9.5 metres at the equator (the Fog Machine
// recipe, reimplemented clean room here).
//
// The grid stores explored cells as a Set of integer keys (packed
// x,y pairs). Encoding uses run length deltas on sorted keys for
// compact persistence.

import type { TrackPoint } from './day-track';
import { trackDistanceKm } from './day-track';
import { haversineM } from './day-map';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Zoom level for the cell grid. At z=15 one tile spans
 *  40075016.686 / 2^15 ≈ 1222.99 m at the equator; subdividing it
 *  into 128 cells per edge gives a cell of about 9.55 m. */
export const FOG_ZOOM = 15;
export const CELLS_PER_EDGE = 128;
export const ACTUAL_CELL_SIZE_M = 40075016.686 / (Math.pow(2, FOG_ZOOM) * CELLS_PER_EDGE);
// ≈ 9.55 m at the equator

/** Band half width in metres (20 m each side = 40 m total). */
export const BAND_HALF_WIDTH_M = 20;

/** Band half width in cells. */
export const BAND_HALF_WIDTH_CELLS = Math.ceil(BAND_HALF_WIDTH_M / ACTUAL_CELL_SIZE_M);
// ≈ ceil(20 / 9.55) = 3 cells

/** Maximum gap in milliseconds between consecutive track points
 *  before the band breaks. */
export const MAX_GAP_MS = 5 * 60 * 1000;

// ---------------------------------------------------------------------------
// Web Mercator projection
// ---------------------------------------------------------------------------

/** Convert lat/lng to fractional cell coordinates at our grid resolution. */
export function latlngToCell(lat: number, lng: number): { cx: number; cy: number } {
  const totalCells = Math.pow(2, FOG_ZOOM) * CELLS_PER_EDGE;
  const cx = ((lng + 180) / 360) * totalCells;
  const latRad = (lat * Math.PI) / 180;
  const cy = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * totalCells;
  return { cx, cy };
}

/** Pack two 32-bit cell coordinates into a single number key.
 *  JS numbers are safe up to 2^53; cell coords at z=15 * 128 = 4194304,
 *  well within 32-bit range. */
export function cellKey(cx: number, cy: number): number {
  return cy * (Math.pow(2, FOG_ZOOM) * CELLS_PER_EDGE) + cx;
}

export function cellFromKey(key: number): { cx: number; cy: number } {
  const totalCells = Math.pow(2, FOG_ZOOM) * CELLS_PER_EDGE;
  const cy = Math.floor(key / totalCells);
  const cx = key % totalCells;
  return { cx, cy };
}

// ---------------------------------------------------------------------------
// Band clearing: rasterize a track into explored cells
// ---------------------------------------------------------------------------

/** Rasterize a line segment into cells within the band half width,
 *  using Bresenham-like stepping with a thick brush. */
function rasterizeSegment(
  cx0: number, cy0: number,
  cx1: number, cy1: number,
  halfWidth: number,
  cells: Set<number>,
): void {
  const dx = cx1 - cx0;
  const dy = cy1 - cy0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  const stepX = dx / steps;
  const stepY = dy / steps;
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(cx0 + stepX * s);
    const y = Math.round(cy0 + stepY * s);
    // Paint a filled circle of halfWidth cells around (x, y).
    for (let dy2 = -halfWidth; dy2 <= halfWidth; dy2++) {
      for (let dx2 = -halfWidth; dx2 <= halfWidth; dx2++) {
        if (dx2 * dx2 + dy2 * dy2 <= halfWidth * halfWidth) {
          cells.add(cellKey(x + dx2, y + dy2));
        }
      }
    }
  }
}

/** Build the explored cell set from a day's track points.
 *  Breaks the band at gaps > MAX_GAP_MS. */
export function cellsFromTrack(points: readonly TrackPoint[]): Set<number> {
  const cells = new Set<number>();
  if (points.length === 0) return cells;

  let prev = latlngToCell(points[0].lat, points[0].lng);
  // Paint the first point
  rasterizeSegment(
    Math.round(prev.cx), Math.round(prev.cy),
    Math.round(prev.cx), Math.round(prev.cy),
    BAND_HALF_WIDTH_CELLS, cells,
  );

  for (let i = 1; i < points.length; i++) {
    const gap = points[i].t - points[i - 1].t;
    const curr = latlngToCell(points[i].lat, points[i].lng);
    if (gap <= MAX_GAP_MS) {
      rasterizeSegment(
        Math.round(prev.cx), Math.round(prev.cy),
        Math.round(curr.cx), Math.round(curr.cy),
        BAND_HALF_WIDTH_CELLS, cells,
      );
    } else {
      // Gap: paint only the new point, no connection
      rasterizeSegment(
        Math.round(curr.cx), Math.round(curr.cy),
        Math.round(curr.cx), Math.round(curr.cy),
        BAND_HALF_WIDTH_CELLS, cells,
      );
    }
    prev = curr;
  }
  return cells;
}

/** Check whether a cell at (cx, cy) is within a given distance in cells
 *  of a straight track between two cell coordinates. */
export function cellDistanceToSegment(
  cx: number, cy: number,
  ax: number, ay: number,
  bx: number, by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.sqrt((cx - ax) ** 2 + (cy - ay) ** 2);
  let t = ((cx - ax) * dx + (cy - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const px = ax + t * dx;
  const py = ay + t * dy;
  return Math.sqrt((cx - px) ** 2 + (cy - py) ** 2);
}

// ---------------------------------------------------------------------------
// Encode / decode for persistence
// ---------------------------------------------------------------------------

/** Run-length encode a sorted array of cell keys into a compact string.
 *  Format: base key, then deltas, semicolon separated. */
export function encodeCells(cells: Set<number>): string {
  if (cells.size === 0) return '';
  const sorted = Array.from(cells).sort((a, b) => a - b);
  const parts: number[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    parts.push(sorted[i] - sorted[i - 1]);
  }
  return parts.join(';');
}

/** Decode the encoded cell string back to a Set. */
export function decodeCells(encoded: string): Set<number> {
  if (!encoded) return new Set();
  const parts = encoded.split(';').map(Number);
  const cells = new Set<number>();
  let current = parts[0];
  cells.add(current);
  for (let i = 1; i < parts.length; i++) {
    current += parts[i];
    cells.add(current);
  }
  return cells;
}

// ---------------------------------------------------------------------------
// Settings record shape
// ---------------------------------------------------------------------------

export interface FogCellsRecord {
  id: string;
  dayId: string;
  cells: string; // encoded
  bandWidthM: number;
  cellSizeM: number;
}

export function fogCellsRecordId(dayId: string): string {
  return 'fog-cells:' + dayId;
}

/** Build or rebuild a fog cells record from a day track. */
export function buildFogCellsRecord(dayId: string, points: readonly TrackPoint[]): FogCellsRecord {
  const cells = cellsFromTrack(points);
  return {
    id: fogCellsRecordId(dayId),
    dayId,
    cells: encodeCells(cells),
    bandWidthM: BAND_HALF_WIDTH_M * 2,
    cellSizeM: ACTUAL_CELL_SIZE_M,
  };
}

// ---------------------------------------------------------------------------
// Kept coverage: thin, timestamp-free merge for section 10
// ---------------------------------------------------------------------------

export interface KeptCoverageRecord {
  id: 'fog-kept';
  cells: string; // encoded
  keptTripCount: number;
}

/** Merge a trip's day cells into the kept coverage record.
 *  The kept record carries no trip name, no dates, no points. */
export function mergeIntoKept(
  existing: KeptCoverageRecord | null,
  tripDayCells: Set<number>[],
): KeptCoverageRecord {
  const merged = new Set<number>(existing ? decodeCells(existing.cells) : []);
  for (const dayCells of tripDayCells) {
    for (const key of dayCells) {
      merged.add(key);
    }
  }
  return {
    id: 'fog-kept',
    cells: encodeCells(merged),
    keptTripCount: (existing?.keptTripCount ?? 0) + 1,
  };
}

// ---------------------------------------------------------------------------
// Counts (section 10, ruling 2(a): counts only)
// ---------------------------------------------------------------------------

export interface TripCounts {
  totalDistanceKm: number;
  daysWithRecordings: number;
}

/** The trip's counts from its stored day tracks (section 10): the
 *  total recorded distance and the number of days that hold a
 *  recording. Counts only; nothing here compares against a whole. */
export function computeTripCounts(
  tracks: readonly { points: readonly TrackPoint[] }[],
): TripCounts {
  let totalDistanceKm = 0;
  let daysWithRecordings = 0;
  for (const track of tracks) {
    if (track.points.length === 0) continue;
    daysWithRecordings++;
    totalDistanceKm += trackDistanceKm(track.points);
  }
  return { totalDistanceKm, daysWithRecordings };
}

/** Classify a day track's movement. If the maximum speed between any two
 *  consecutive points exceeds the walking threshold, the day is not
 *  classified as walking. */
export function isDayWalking(points: readonly TrackPoint[], walkingSpeedMs: number = 3.0): boolean {
  if (points.length < 2) return true;
  for (let i = 1; i < points.length; i++) {
    const dt = (points[i].t - points[i - 1].t) / 1000;
    if (dt <= 0) continue;
    const dist = haversineM(points[i - 1], points[i]);
    if (dist / dt > walkingSpeedMs) return false;
  }
  return true;
}

/** Format the recap line per section 8: "Recorded route: X km" unless walking. */
export function recapLine(distanceKm: number, isWalking: boolean): string {
  const formatted = distanceKm >= 1
    ? distanceKm.toFixed(1) + ' km'
    : Math.round(distanceKm * 1000) + ' m';
  if (isWalking) return 'Walked: ' + formatted;
  return 'Recorded route: ' + formatted;
}
