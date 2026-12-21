// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { buildFootprint } from '../src/core/footprint';
import type { FootprintInput } from '../src/core/footprint';
import { mount } from '../src/ui/footprint';
import {
  encodeCells,
  decodeCells,
  cellKey,
  cellFromKey,
  cellsFromTrack,
  computeTripCounts,
} from '../src/core/fog-grid';
import { trackDistanceKm, type DayTrackRecord } from '../src/core/day-track';

// ---------------------------------------------------------------------------
// Fictional fixture
// ---------------------------------------------------------------------------

function makeTrack(dayId: string, tripId: string, points: { lat: number; lng: number; t: number }[]): DayTrackRecord {
  return {
    id: 'day-track:' + dayId,
    tripId,
    dayId,
    points,
    startedAt: points.length > 0 ? new Date(points[0].t).toISOString() : new Date().toISOString(),
    endedAt: points.length > 0 ? new Date(points[points.length - 1].t).toISOString() : null,
  };
}

// Two days with overlapping cell keys
const sharedCellKey = cellKey(100, 200);
const dayAOnlyCellKey = cellKey(101, 201);
const dayBOnlyCellKey = cellKey(102, 202);

const dayCellsA = new Set([sharedCellKey, dayAOnlyCellKey]);
const dayCellsB = new Set([sharedCellKey, dayBOnlyCellKey]);

const keptCellKey1 = cellKey(103, 203);
const keptCellKey2 = sharedCellKey; // overlaps with trip

const trackA = makeTrack('d1', 't1', [
  { lat: 51.5, lng: -0.1, t: 1000 },
  { lat: 51.6, lng: -0.2, t: 2000 },
]);
const trackB = makeTrack('d2', 't1', [
  { lat: 48.8, lng: 2.3, t: 3000 },
]);

const fixtureInput: FootprintInput = {
  days: [
    { date: '2027-03-04', track: trackA, cellsEncoded: encodeCells(dayCellsA) },
    { date: '2027-03-05', track: trackB, cellsEncoded: encodeCells(dayCellsB) },
    { date: '2027-03-06', track: null, cellsEncoded: '' },
  ],
  kept: {
    id: 'fog-kept',
    cells: encodeCells(new Set([keptCellKey1, keptCellKey2])),
    keptTripCount: 2,
  },
};

// ---------------------------------------------------------------------------
// S9. Footprint counts
// ---------------------------------------------------------------------------

describe('S9. Footprint counts', () => {
  it('tripCellCount is the union size, not the sum', () => {
    const fp = buildFootprint(fixtureInput);

    // Union of dayCellsA and dayCellsB: shared + dayAOnly + dayBOnly = 3
    expect(fp.tripCellCount).toBe(3);
    // Sum would be 4 (2 + 2)
    expect(fp.tripCellCount).not.toBe(4);
  });

  it('rows carry each recorded day and omit days without tracks', () => {
    const fp = buildFootprint(fixtureInput);
    expect(fp.rows).toHaveLength(2);
    expect(fp.rows[0].date).toBe('2027-03-04');
    expect(fp.rows[1].date).toBe('2027-03-05');
    // No row for the empty day
    expect(fp.rows.find((r) => r.date === '2027-03-06')).toBeUndefined();
  });

  it('rows carry correct distance, point count, and cell count', () => {
    const fp = buildFootprint(fixtureInput);
    expect(fp.rows[0].distanceKm).toBeCloseTo(trackDistanceKm(trackA.points));
    expect(fp.rows[0].pointCount).toBe(2);
    expect(fp.rows[0].cellCount).toBe(dayCellsA.size);
    expect(fp.rows[1].pointCount).toBe(1);
  });

  it('totalDistanceKm and daysWithRecordings match computeTripCounts', () => {
    const fp = buildFootprint(fixtureInput);
    const counts = computeTripCounts([
      { points: trackA.points },
      { points: trackB.points },
      { points: [] },
    ]);
    expect(fp.totalDistanceKm).toBeCloseTo(counts.totalDistanceKm);
    expect(fp.daysWithRecordings).toBe(counts.daysWithRecordings);
  });

  it('keptOnlyCells is exactly kept minus trip union', () => {
    const fp = buildFootprint(fixtureInput);
    // keptCellKey2 overlaps with trip (sharedCellKey), so keptOnly has just keptCellKey1
    expect(fp.keptOnlyCells.size).toBe(1);
    expect(fp.keptOnlyCells.has(keptCellKey1)).toBe(true);
    expect(fp.keptOnlyCells.has(keptCellKey2)).toBe(false);
  });

  it('kept counts come from the kept record alone', () => {
    const fp = buildFootprint(fixtureInput);
    expect(fp.keptCellCount).toBe(2);
    expect(fp.keptTripCount).toBe(2);
  });

  // Negative control: no footprint builder exists at this head
});

// ---------------------------------------------------------------------------
// S10. Counts only rendering
// ---------------------------------------------------------------------------

describe('S10. Counts only rendering', () => {
  function renderToText(input: FootprintInput): string {
    const container = document.createElement('div');
    const fp = buildFootprint(input);
    const handle = mount(container, { footprint: fp, tripId: 't1' });
    const text = container.textContent ?? '';
    handle.destroy();
    return text;
  }

  it('contains no percent sign or word percent', () => {
    const text = renderToText(fixtureInput);
    expect(text).not.toContain('%');
    expect(text.toLowerCase()).not.toContain('percent');
  });

  it('contains no level or badge wording', () => {
    const text = renderToText(fixtureInput);
    expect(text.toLowerCase()).not.toMatch(/\blevel\b/);
    expect(text.toLowerCase()).not.toMatch(/\bbadge\b/);
  });

  it('shows the three counts lines with the fixture numbers', () => {
    const fp = buildFootprint(fixtureInput);
    const container = document.createElement('div');
    mount(container, { footprint: fp, tripId: 't1' });
    const text = container.textContent ?? '';

    expect(text).toContain('Recorded:');
    expect(text).toContain('over 2 days.');
    expect(text).toContain('Explored squares: 3.');
    expect(text).toContain('Kept from trips you deleted: 2 squares from 2 trips.');
  });

  it('with null kept record the kept line is absent', () => {
    const noKeptInput: FootprintInput = {
      ...fixtureInput,
      kept: null,
    };
    const text = renderToText(noKeptInput);
    expect(text).not.toContain('Kept from');
  });

  it('with no tracks shows only the nothing recorded line', () => {
    const emptyInput: FootprintInput = {
      days: [{ date: '2027-03-04', track: null, cellsEncoded: '' }],
      kept: null,
    };
    const text = renderToText(emptyInput);
    expect(text).toContain('Nothing recorded yet.');
    expect(text).not.toContain('Recorded:');
    expect(text).not.toContain('Explored squares');
  });

  // Negative control: the view does not exist at this head
});

// ---------------------------------------------------------------------------
// S11. Outline drawing
// ---------------------------------------------------------------------------

describe('S11. Outline drawing', () => {
  it('the SVG holds exactly one rect per outline entry', () => {
    const fp = buildFootprint(fixtureInput);
    const container = document.createElement('div');
    mount(container, { footprint: fp, tripId: 't1' });

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();

    const rects = svg!.querySelectorAll('rect');
    expect(rects.length).toBe(fp.outline.length);
  });

  it('trip rects and kept rects carry distinct colours', () => {
    const fp = buildFootprint(fixtureInput);
    const container = document.createElement('div');
    mount(container, { footprint: fp, tripId: 't1' });

    const rects = container.querySelectorAll('svg rect');
    const fills = new Set<string>();
    rects.forEach((r) => fills.add(r.getAttribute('fill') ?? ''));
    // At least two distinct colours
    expect(fills.size).toBeGreaterThanOrEqual(2);
  });

  it('source imports no map library, tile source, or network call', () => {
    const { readFileSync } = require('node:fs');
    const { resolve } = require('node:path');
    const viewSrc = readFileSync(resolve(__dirname, '../src/ui/footprint.ts'), 'utf-8');
    const coreSrc = readFileSync(resolve(__dirname, '../src/core/footprint.ts'), 'utf-8');

    for (const src of [viewSrc, coreSrc]) {
      expect(src.toLowerCase()).not.toContain('leaflet');
      expect(src.toLowerCase()).not.toContain('maplibre');
      expect(src).not.toContain('fetch(');
      expect(src).not.toContain('tile.openstreetmap');
      expect(src).not.toContain('tile-url');
    }
  });

  // Negative control: the view does not exist at this head
});

// ---------------------------------------------------------------------------
// G1. Track only day: derive cells from track when cellsEncoded is empty
// ---------------------------------------------------------------------------

describe('G1. Track only day', () => {
  it('a day with a track and empty cellsEncoded yields cellCount equal to cellsFromTrack', () => {
    // Fictional track that crosses cell boundaries: a walk in an invented town
    const trackOnlyTrack = makeTrack('d-trackonly', 't-test', [
      { lat: 38.7200, lng: -9.1400, t: 0 },
      { lat: 38.7155, lng: -9.1400, t: 60000 }, // ~500m south
    ]);
    const derivedCells = cellsFromTrack(trackOnlyTrack.points);
    // Confirm the track actually crosses cell boundaries
    expect(derivedCells.size).toBeGreaterThan(0);

    const input: FootprintInput = {
      days: [
        { date: '2027-04-10', track: trackOnlyTrack, cellsEncoded: '' },
      ],
      kept: null,
    };
    const fp = buildFootprint(input);

    // Row cellCount equals the derived set size
    expect(fp.rows).toHaveLength(1);
    expect(fp.rows[0].cellCount).toBe(derivedCells.size);
    expect(fp.rows[0].cellCount).toBeGreaterThan(0);

    // Trip union includes the derived cells
    expect(fp.tripCellCount).toBe(derivedCells.size);
    for (const key of derivedCells) {
      expect(fp.tripCells.has(key)).toBe(true);
    }

    // Outline carries entries for the derived cells
    expect(fp.outline.length).toBeGreaterThan(0);
    const outlineTripKeys = new Set(
      fp.outline.filter((e) => !e.kept).map((e) => cellKey(e.cx, e.cy)),
    );
    for (const key of derivedCells) {
      const { cx, cy } = cellFromKey(key);
      expect(outlineTripKeys.has(cellKey(cx, cy))).toBe(true);
    }
  });

  // Negative control: on the code at head ed4b49e5, the same input yields
  // cellCount 0 and no outline entries, because buildFootprint uses
  // decodeCells('') which returns an empty set, with no derivation fallback.
});

// ---------------------------------------------------------------------------
// G2. Stored record wins
// ---------------------------------------------------------------------------

describe('G2. Stored record wins', () => {
  it('a day with a non-empty cellsEncoded uses the stored set, not the derived set', () => {
    // Fictional track
    const storedTrack = makeTrack('d-stored', 't-test', [
      { lat: 38.7200, lng: -9.1400, t: 0 },
      { lat: 38.7155, lng: -9.1400, t: 60000 },
    ]);
    const derivedCells = cellsFromTrack(storedTrack.points);

    // A stored set that is intentionally different from the derived set
    const storedSet = new Set([cellKey(999, 888), cellKey(997, 886)]);
    // Confirm the stored set differs from derived
    expect(derivedCells.size).not.toBe(storedSet.size);

    const input: FootprintInput = {
      days: [
        { date: '2027-04-11', track: storedTrack, cellsEncoded: encodeCells(storedSet) },
      ],
      kept: null,
    };
    const fp = buildFootprint(input);

    // Row uses the stored count, not the derived count
    expect(fp.rows[0].cellCount).toBe(storedSet.size);

    // Trip union is the stored set
    expect(fp.tripCellCount).toBe(storedSet.size);
    for (const key of storedSet) {
      expect(fp.tripCells.has(key)).toBe(true);
    }

    // Outline uses stored set entries
    const outlineKeys = new Set(
      fp.outline.filter((e) => !e.kept).map((e) => cellKey(e.cx, e.cy)),
    );
    for (const key of storedSet) {
      const { cx, cy } = cellFromKey(key);
      expect(outlineKeys.has(cellKey(cx, cy))).toBe(true);
    }
  });

  // Negative control: the stored record already won at head ed4b49e5; this
  // gate confirms the fix does not break that existing behavior.
});

// ---------------------------------------------------------------------------
// G3. No track, no cells
// ---------------------------------------------------------------------------

describe('G3. No track, no cells', () => {
  it('a day with no track and empty cellsEncoded stays at zero', () => {
    const input: FootprintInput = {
      days: [
        { date: '2027-04-12', track: null, cellsEncoded: '' },
      ],
      kept: null,
    };
    const fp = buildFootprint(input);

    // No rows (no track)
    expect(fp.rows).toHaveLength(0);
    // Trip union is empty
    expect(fp.tripCellCount).toBe(0);
    // Outline is empty
    expect(fp.outline).toHaveLength(0);
  });

  // Negative control: this was already the behavior at head ed4b49e5; the
  // gate confirms the fix does not alter it.
});

// ---------------------------------------------------------------------------
// G4. Kept coverage unchanged
// ---------------------------------------------------------------------------

describe('G4. Kept coverage unchanged', () => {
  it('keptCellCount and keptTripCount are unchanged by a track only day', () => {
    // Fictional track that will derive cells
    const trackOnlyTrack = makeTrack('d-kepttest', 't-test', [
      { lat: 38.7200, lng: -9.1400, t: 0 },
      { lat: 38.7155, lng: -9.1400, t: 60000 },
    ]);
    const derivedCells = cellsFromTrack(trackOnlyTrack.points);
    expect(derivedCells.size).toBeGreaterThan(0);

    // Pick a kept cell that does NOT overlap with derived cells, and one that does
    const derivedKeys = Array.from(derivedCells);
    const overlappingKeptKey = derivedKeys[0];
    const nonOverlappingKeptKey = cellKey(1, 1); // very unlikely to overlap
    expect(derivedCells.has(nonOverlappingKeptKey)).toBe(false);

    const keptRecord = {
      id: 'fog-kept' as const,
      cells: encodeCells(new Set([overlappingKeptKey, nonOverlappingKeptKey])),
      keptTripCount: 3,
    };

    // Input WITH the track only day
    const inputWith: FootprintInput = {
      days: [
        { date: '2027-04-13', track: trackOnlyTrack, cellsEncoded: '' },
      ],
      kept: keptRecord,
    };
    const fpWith = buildFootprint(inputWith);

    // Input WITHOUT the track only day (no days at all)
    const inputWithout: FootprintInput = {
      days: [],
      kept: keptRecord,
    };
    const fpWithout = buildFootprint(inputWithout);

    // Kept cell count and trip count are the same
    expect(fpWith.keptCellCount).toBe(fpWithout.keptCellCount);
    expect(fpWith.keptTripCount).toBe(fpWithout.keptTripCount);
    expect(fpWith.keptCellCount).toBe(2);
    expect(fpWith.keptTripCount).toBe(3);

    // Kept only set shrinks: the overlapping key is now also in the trip union,
    // so it leaves the kept only set. The non-overlapping key remains.
    expect(fpWithout.keptOnlyCells.size).toBe(2); // both are kept only when no trip cells
    expect(fpWith.keptOnlyCells.has(nonOverlappingKeptKey)).toBe(true);
    expect(fpWith.keptOnlyCells.has(overlappingKeptKey)).toBe(false);
    expect(fpWith.keptOnlyCells.size).toBe(fpWithout.keptOnlyCells.size - 1);
  });

  // Behavior pinned: the kept only set shrinks by any kept cell the derived
  // day now also covers. The kept cells themselves and their count do not change.
  //
  // Negative control: at head ed4b49e5 the track only day derived no cells,
  // so the overlapping key would remain in keptOnlyCells. With the fix it
  // correctly leaves keptOnlyCells because the derived trip cells now cover it.
});

// ---------------------------------------------------------------------------
// G5. Carried suites pass
// ---------------------------------------------------------------------------

// G5 is verified by running the full suite. No existing expectation in the
// carried tests pinned the zero for a track only day (the fixture inputs in
// S9/S10/S11 all supply non-empty cellsEncoded), so no existing expectation
// needed correction. See (a) in the hand back.

// ---------------------------------------------------------------------------
// G6. Full suite and tsc pass
// ---------------------------------------------------------------------------

// G6 is verified by running npm test and npx tsc --noEmit. I cannot run the
// suite in this environment. The tests are ready to run. See the hand back.
