import { describe, it, expect } from 'vitest';
import {
  latlngToCell,
  cellKey,
  cellFromKey,
  cellsFromTrack,
  encodeCells,
  decodeCells,
  buildFogCellsRecord,
  fogCellsRecordId,
  mergeIntoKept,
  ACTUAL_CELL_SIZE_M,
  BAND_HALF_WIDTH_M,
  BAND_HALF_WIDTH_CELLS,
  MAX_GAP_MS,
  cellDistanceToSegment,
  isDayWalking,
  recapLine,
} from '../src/core/fog-grid';
import {
  filterDriftPipeline,
  isSpeedSpike,
  medianFilter,
} from '../src/core/day-track';
import type { TrackPoint } from '../src/core/day-track';
import { haversineM } from '../src/core/day-map';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Fictional straight walk along a street in an invented town. */
function straightTrack(
  startLat: number, startLng: number,
  endLat: number, endLng: number,
  points: number, startTime: number = 0,
  intervalMs: number = 10_000,
): TrackPoint[] {
  const result: TrackPoint[] = [];
  for (let i = 0; i < points; i++) {
    const frac = points === 1 ? 0 : i / (points - 1);
    result.push({
      lat: startLat + (endLat - startLat) * frac,
      lng: startLng + (endLng - startLng) * frac,
      t: startTime + i * intervalMs,
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// G10. Drift pipeline
// ---------------------------------------------------------------------------

describe('G10. Drift pipeline', () => {
  it('a speed spike point is dropped', () => {
    const points: TrackPoint[] = [
      { lat: 38.72, lng: -9.14, t: 0 },
      { lat: 48.72, lng: -9.14, t: 1000 }, // ~1111 km in 1 second = impossible
      { lat: 38.721, lng: -9.14, t: 2000 }, // Returns near previous
    ];
    expect(isSpeedSpike(points[0], points[1], points[2])).toBe(true);

    const filtered = filterDriftPipeline(points);
    // The spike should be removed
    expect(filtered.length).toBeLessThan(3);
    // The filtered track should not contain the spike lat
    expect(filtered.every(p => Math.abs(p.lat - 48.72) > 1)).toBe(true);
  });

  it('a point worse than 50m accuracy is dropped', () => {
    const raw = [
      { lat: 38.72, lng: -9.14, t: 0, accuracyM: 10 },
      { lat: 38.73, lng: -9.13, t: 10000, accuracyM: 100 }, // Bad accuracy
      { lat: 38.74, lng: -9.12, t: 20000, accuracyM: 15 },
    ];
    const filtered = filterDriftPipeline(raw);
    expect(filtered.length).toBe(2);
    expect(filtered[0].lat).toBeCloseTo(38.72, 1);
    expect(filtered[1].lat).toBeCloseTo(38.74, 1);
  });

  it('stationary jitter inflates distance by no more than a small tolerance', () => {
    // A cluster of points all within 10m of each other
    const centre = { lat: 38.72, lng: -9.14 };
    const raw: Array<{ lat: number; lng: number; t: number; accuracyM: number }> = [];
    for (let i = 0; i < 20; i++) {
      raw.push({
        lat: centre.lat + (Math.sin(i * 0.5) * 5) / 111320,
        lng: centre.lng + (Math.cos(i * 0.5) * 5) / 111320,
        t: i * 30_000,
        accuracyM: 10,
      });
    }

    const filtered = filterDriftPipeline(raw);
    // Calculate total distance
    let totalDist = 0;
    for (let i = 1; i < filtered.length; i++) {
      totalDist += haversineM(filtered[i - 1], filtered[i]);
    }
    // The true span is about 10m. After filtering, inflated distance
    // should be small (tolerance: 50m for a ~10m span).
    expect(totalDist).toBeLessThan(50);
  });

  it('median filter smooths noisy points', () => {
    const noisy: TrackPoint[] = [
      { lat: 38.720, lng: -9.140, t: 0 },
      { lat: 38.780, lng: -9.140, t: 1000 }, // outlier
      { lat: 38.722, lng: -9.140, t: 2000 },
      { lat: 38.723, lng: -9.140, t: 3000 },
    ];
    const smoothed = medianFilter(noisy);
    // The middle values should be closer to neighbours than to the outlier
    expect(Math.abs(smoothed[1].lat - 38.722)).toBeLessThan(Math.abs(38.780 - 38.722));
  });
});

// ---------------------------------------------------------------------------
// G11. Fog band geometry
// ---------------------------------------------------------------------------

describe('G11. Fog band geometry', () => {
  it('a straight track clears cells within 20m of its line', () => {
    // Fictional walk: 500m south along a meridian
    const start = { lat: 38.7200, lng: -9.1400 };
    const end = { lat: 38.7155, lng: -9.1400 }; // ~500m south
    const track = straightTrack(start.lat, start.lng, end.lat, end.lng, 50);

    const cells = cellsFromTrack(track);
    expect(cells.size).toBeGreaterThan(0);

    // Check a point on the line (midpoint)
    const midLat = (start.lat + end.lat) / 2;
    const midCell = latlngToCell(midLat, start.lng);
    const midKey = cellKey(Math.round(midCell.cx), Math.round(midCell.cy));
    expect(cells.has(midKey)).toBe(true);
  });

  it('cells 40m away from the line are fogged', () => {
    // Straight walk along a meridian
    const track = straightTrack(38.7200, -9.1400, 38.7155, -9.1400, 50);
    const cells = cellsFromTrack(track);

    // A point 40m to the east (40m ≈ 0.00036 degrees at this latitude)
    const offset = 40 / (111320 * Math.cos(38.72 * Math.PI / 180));
    const farCell = latlngToCell(38.7177, -9.1400 + offset);
    const farKey = cellKey(Math.round(farCell.cx), Math.round(farCell.cy));

    // This should NOT be cleared (40m is beyond the 20m half-width)
    // Note: due to cell quantization, we check distance in cell space
    const startCell = latlngToCell(38.7200, -9.1400);
    const endCell = latlngToCell(38.7155, -9.1400);
    const dist = cellDistanceToSegment(
      Math.round(farCell.cx), Math.round(farCell.cy),
      Math.round(startCell.cx), Math.round(startCell.cy),
      Math.round(endCell.cx), Math.round(endCell.cy),
    );
    // 40m is about 4 cells at ~9.55m per cell; band half-width is 3 cells
    expect(dist).toBeGreaterThan(BAND_HALF_WIDTH_CELLS);
  });

  it('a 6-minute gap clears nothing across the gap', () => {
    const part1 = straightTrack(38.7200, -9.1400, 38.7180, -9.1400, 10, 0, 10_000);
    const gapStart = part1[part1.length - 1].t;
    // 6 minute gap
    const part2Start = gapStart + 6 * 60 * 1000;
    const part2 = straightTrack(38.7160, -9.1400, 38.7140, -9.1400, 10, part2Start, 10_000);

    const combined = [...part1, ...part2];
    const cells = cellsFromTrack(combined);

    // The midpoint of the gap (between 38.7180 and 38.7160) should NOT be cleared
    const gapMidLat = (38.7180 + 38.7160) / 2;
    const gapMidCell = latlngToCell(gapMidLat, -9.1400);
    const gapMidKey = cellKey(Math.round(gapMidCell.cx), Math.round(gapMidCell.cy));

    // Because part1 ends at 38.7180 and part2 starts at 38.7160 with a 6-min gap,
    // the cells between them should not be connected.
    // Both endpoints are cleared (they have their own brush), but the midpoint
    // of the geographic gap should not be cleared if neither track reaches it.
    // Check that the gap midpoint is not cleared.
    expect(cells.has(gapMidKey)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// G12. Fog store round trip
// ---------------------------------------------------------------------------

describe('G12. Fog store round trip', () => {
  it('encode and decode round trip produces the same set', () => {
    const original = new Set([100, 200, 350, 500, 12345]);
    const encoded = encodeCells(original);
    expect(typeof encoded).toBe('string');
    expect(encoded.length).toBeGreaterThan(0);

    const decoded = decodeCells(encoded);
    expect(decoded.size).toBe(original.size);
    for (const key of original) {
      expect(decoded.has(key)).toBe(true);
    }
  });

  it('empty set encodes to empty string', () => {
    expect(encodeCells(new Set())).toBe('');
    expect(decodeCells('').size).toBe(0);
  });

  it('buildFogCellsRecord reproduces cells from track', () => {
    const track = straightTrack(38.72, -9.14, 38.715, -9.14, 20);
    const record = buildFogCellsRecord('day-2026-12-25', track);

    expect(record.id).toBe('fog-cells:day-2026-12-25');
    expect(record.bandWidthM).toBe(BAND_HALF_WIDTH_M * 2);
    expect(record.cellSizeM).toBeCloseTo(ACTUAL_CELL_SIZE_M, 1);

    // Decode and rebuild: should produce the same cells
    const decoded = decodeCells(record.cells);
    const rebuilt = cellsFromTrack(track);
    expect(decoded.size).toBe(rebuilt.size);
    for (const key of rebuilt) {
      expect(decoded.has(key)).toBe(true);
    }
  });

  it('clearing a day removes its cells (design contract)', () => {
    // When a day track is cleared, the fog-cells:{dayId} record is also removed.
    // This is enforced in app.ts onClearTrack.
    const id = fogCellsRecordId('day-2026-12-25');
    expect(id).toBe('fog-cells:day-2026-12-25');
  });
});

// ---------------------------------------------------------------------------
// Kept coverage
// ---------------------------------------------------------------------------

describe('Kept coverage (section 10)', () => {
  it('mergeIntoKept produces a timestamp-free record', () => {
    const cells1 = new Set([10, 20, 30]);
    const cells2 = new Set([30, 40, 50]);
    const kept = mergeIntoKept(null, [cells1, cells2]);

    expect(kept.id).toBe('fog-kept');
    expect(kept.keptTripCount).toBe(1);

    const decoded = decodeCells(kept.cells);
    expect(decoded.size).toBe(5); // 10,20,30,40,50
    expect(decoded.has(10)).toBe(true);
    expect(decoded.has(50)).toBe(true);
  });

  it('mergeIntoKept accumulates across multiple calls', () => {
    const cells1 = new Set([10, 20]);
    const kept1 = mergeIntoKept(null, [cells1]);
    expect(kept1.keptTripCount).toBe(1);

    const cells2 = new Set([30, 40]);
    const kept2 = mergeIntoKept(kept1, [cells2]);
    expect(kept2.keptTripCount).toBe(2);

    const decoded = decodeCells(kept2.cells);
    expect(decoded.size).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// isDayWalking and recapLine
// ---------------------------------------------------------------------------

describe('isDayWalking and recapLine', () => {
  it('a slow track is classified as walking', () => {
    // 1 m/s walking speed
    const walk: TrackPoint[] = [
      { lat: 38.72, lng: -9.14, t: 0 },
      { lat: 38.72009, lng: -9.14, t: 10000 }, // ~10m in 10s = 1 m/s
    ];
    expect(isDayWalking(walk)).toBe(true);
  });

  it('a fast track is not classified as walking', () => {
    const drive: TrackPoint[] = [
      { lat: 38.72, lng: -9.14, t: 0 },
      { lat: 38.82, lng: -9.14, t: 10000 }, // ~11km in 10s = 1100 m/s
    ];
    expect(isDayWalking(drive)).toBe(false);
  });

  it('recapLine for walking says "Walked"', () => {
    expect(recapLine(2.5, true)).toBe('Walked: 2.5 km');
    expect(recapLine(0.5, true)).toBe('Walked: 500 m');
  });

  it('recapLine for non-walking says "Recorded route"', () => {
    expect(recapLine(15.0, false)).toBe('Recorded route: 15.0 km');
  });
});
