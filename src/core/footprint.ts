// Footprint builder: the pure data layer for the trip footprint view.
// Computes counts, cell unions, and the outline drawing list from
// stored day tracks and the kept coverage record. No DOM, no map,
// no network.
//
// When a day has a recorded track but its decoded cells set is empty,
// the builder derives cells from the track using cellsFromTrack
// (read time only; no stored record is written or backfilled).

import type { DayTrackRecord } from './day-track';
import { trackDistanceKm } from './day-track';
import { computeTripCounts, decodeCells, cellFromKey, cellsFromTrack } from './fog-grid';
import type { KeptCoverageRecord } from './fog-grid';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FootprintInput {
  days: {
    date: string;
    track: DayTrackRecord | null;
    cellsEncoded: string;
  }[];
  kept: KeptCoverageRecord | null;
}

export interface FootprintRow {
  date: string;
  distanceKm: number;
  pointCount: number;
  cellCount: number;
}

export interface OutlineEntry {
  cx: number;
  cy: number;
  kept: boolean;
}

export interface Footprint {
  totalDistanceKm: number;
  daysWithRecordings: number;
  rows: FootprintRow[];
  tripCells: Set<number>;
  tripCellCount: number;
  keptCells: Set<number>;
  keptCellCount: number;
  keptTripCount: number;
  keptOnlyCells: Set<number>;
  outline: OutlineEntry[];
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

export function buildFootprint(input: FootprintInput): Footprint {
  // Compute counts using the same function the hub uses
  const tracks = input.days
    .map((d) => (d.track ? { points: d.track.points } : { points: [] as never[] }));
  const { totalDistanceKm, daysWithRecordings } = computeTripCounts(tracks);

  // Build rows and trip cell union
  const rows: FootprintRow[] = [];
  const tripCells = new Set<number>();

  for (const day of input.days) {
    if (!day.track || day.track.points.length === 0) continue;

    let dayCells = decodeCells(day.cellsEncoded);

    // THE FIX: when a day has a track but its stored cells are empty,
    // derive cells from the track points at read time.
    if (dayCells.size === 0) {
      dayCells = cellsFromTrack(day.track.points);
    }

    rows.push({
      date: day.date,
      distanceKm: trackDistanceKm(day.track.points),
      pointCount: day.track.points.length,
      cellCount: dayCells.size,
    });

    for (const key of dayCells) {
      tripCells.add(key);
    }
  }

  // Kept coverage
  const keptCells = input.kept ? decodeCells(input.kept.cells) : new Set<number>();
  const keptCellCount = keptCells.size;
  const keptTripCount = input.kept?.keptTripCount ?? 0;

  // Kept only: cells in kept but not in this trip
  const keptOnlyCells = new Set<number>();
  for (const key of keptCells) {
    if (!tripCells.has(key)) {
      keptOnlyCells.add(key);
    }
  }

  // Outline: trip cells (kept: false) union keptOnlyCells (kept: true)
  const outline: OutlineEntry[] = [];
  for (const key of tripCells) {
    const { cx, cy } = cellFromKey(key);
    outline.push({ cx, cy, kept: false });
  }
  for (const key of keptOnlyCells) {
    const { cx, cy } = cellFromKey(key);
    outline.push({ cx, cy, kept: true });
  }

  return {
    totalDistanceKm,
    daysWithRecordings,
    rows,
    tripCells,
    tripCellCount: tripCells.size,
    keptCells,
    keptCellCount,
    keptTripCount,
    keptOnlyCells,
    outline,
  };
}
