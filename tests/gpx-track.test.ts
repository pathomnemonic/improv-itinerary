import { describe, it, expect } from 'vitest';
import {
  buildGpx,
  parseGpxTrack,
  mergeImportedTrack,
} from '../src/core/gpx-track';
import { trackRecordId, type TrackPoint, type DayTrackRecord } from '../src/core/day-track';

// ---------------------------------------------------------------------------
// Fictional test data: invented walks in public places
// ---------------------------------------------------------------------------

const dayA: { date: string; points: TrackPoint[] } = {
  date: '2027-03-04',
  points: [
    { lat: 51.501000, lng: -0.142000, t: 1709535600000 }, // invented point
    { lat: 51.502000, lng: -0.143000, t: 1709535660000 },
    { lat: 51.503000, lng: -0.144000, t: 1709535720000 },
  ],
};

const dayB: { date: string; points: TrackPoint[] } = {
  date: '2027-03-05',
  points: [
    { lat: 48.856000, lng: 2.352000, t: 1709622000000 },
    { lat: 48.857000, lng: 2.353000, t: 1709622060000 },
  ],
};

// ---------------------------------------------------------------------------
// S1. GPX export shape
// ---------------------------------------------------------------------------

describe('S1. GPX export shape', () => {
  it('produces a valid GPX 1.1 document with correct structure', () => {
    const gpx = buildGpx([dayA, dayB]);

    // XML declaration
    expect(gpx).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>/);

    // GPX root with version 1.1 and correct namespace
    expect(gpx).toContain('version="1.1"');
    expect(gpx).toContain('xmlns="http://www.topografix.com/GPX/1/1"');
    expect(gpx).toContain('creator="Improv Itinerary"');

    // One trk per day
    const trkMatches = gpx.match(/<trk>/g);
    expect(trkMatches).toHaveLength(2);

    // Track names are dates only
    expect(gpx).toContain('<name>2027-03-04</name>');
    expect(gpx).toContain('<name>2027-03-05</name>');

    // One trkseg per trk
    const segMatches = gpx.match(/<trkseg>/g);
    expect(segMatches).toHaveLength(2);

    // Points with 6 decimal place lat/lon
    expect(gpx).toContain('lat="51.501000"');
    expect(gpx).toContain('lon="-0.142000"');

    // Time children
    expect(gpx).toContain('<time>' + new Date(dayA.points[0].t).toISOString() + '</time>');

    // Points in timestamp order (day A has 3, day B has 2)
    const ptMatches = gpx.match(/<trkpt/g);
    expect(ptMatches).toHaveLength(5);
  });

  // Negative control: at this head no GPX builder exists in the fog code
});

// ---------------------------------------------------------------------------
// S2. Export content limits
// ---------------------------------------------------------------------------

describe('S2. Export content limits', () => {
  it('omits days with zero points', () => {
    const gpx = buildGpx([
      dayA,
      { date: '2027-03-06', points: [] },
      dayB,
    ]);
    const trkMatches = gpx.match(/<trk>/g);
    expect(trkMatches).toHaveLength(2);
    expect(gpx).not.toContain('2027-03-06');
  });

  it('contains no trip title, day title, or item title', () => {
    // Plant fictional titles in the surroundings (they never reach the builder)
    const tripTitle = 'My Secret Vacation';
    const dayTitle = 'Arrival in Fictionville';
    const itemTitle = 'Visit the Imaginary Museum';

    const gpx = buildGpx([dayA, dayB]);
    expect(gpx).not.toContain(tripTitle);
    expect(gpx).not.toContain(dayTitle);
    expect(gpx).not.toContain(itemTitle);
  });

  it('contains no accuracy, extensions, or ele element', () => {
    const pointsWithAccuracy: TrackPoint[] = [
      { lat: 51.501, lng: -0.142, t: 1709535600000, accuracyM: 10 },
    ];
    const gpx = buildGpx([{ date: '2027-03-04', points: pointsWithAccuracy }]);
    expect(gpx).not.toContain('accuracyM');
    expect(gpx).not.toContain('<extensions');
    expect(gpx).not.toContain('<ele');
  });

  // Negative control: same absence at this head (no builder); the gate fences the new code
});

// ---------------------------------------------------------------------------
// S3. Round trip
// ---------------------------------------------------------------------------

describe('S3. Round trip', () => {
  it('parse(build(days)) returns the same points', () => {
    const gpx1 = buildGpx([dayA, dayB]);
    const parsed = parseGpxTrack(gpx1);
    expect(parsed).not.toBeNull();
    if (!parsed) return;

    // Two segments (one per trk/day)
    expect(parsed.segments).toHaveLength(2);

    // Day A points
    expect(parsed.segments[0]).toHaveLength(dayA.points.length);
    for (let i = 0; i < dayA.points.length; i++) {
      expect(parsed.segments[0][i].lat).toBeCloseTo(dayA.points[i].lat, 5);
      expect(parsed.segments[0][i].lng).toBeCloseTo(dayA.points[i].lng, 5);
      expect(parsed.segments[0][i].t).toBe(dayA.points[i].t);
    }

    // Day B points
    expect(parsed.segments[1]).toHaveLength(dayB.points.length);
    for (let i = 0; i < dayB.points.length; i++) {
      expect(parsed.segments[1][i].lat).toBeCloseTo(dayB.points[i].lat, 5);
      expect(parsed.segments[1][i].lng).toBeCloseTo(dayB.points[i].lng, 5);
      expect(parsed.segments[1][i].t).toBe(dayB.points[i].t);
    }

    expect(parsed.skipped).toBe(0);
  });

  it('merge into empty day then re-export produces equal GPX', () => {
    const gpx1 = buildGpx([dayA]);
    const parsed = parseGpxTrack(gpx1)!;
    const allPoints = parsed.segments.flat();
    const merged = mergeImportedTrack(null, 'day-test', 'trip-test', allPoints);
    const gpx2 = buildGpx([{ date: '2027-03-04', points: merged.points }]);
    expect(gpx2).toBe(gpx1);
  });

  // Negative control: no such path exists at this head
});

// ---------------------------------------------------------------------------
// S4. Import parsing
// ---------------------------------------------------------------------------

describe('S4. Import parsing', () => {
  it('parses two trk elements with multiple trkseg correctly', () => {
    const gpx = [
      '<?xml version="1.0"?>',
      '<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">',
      '<trk><trkseg>',
      '<trkpt lat="51.5" lon="-0.1"><time>2027-03-04T10:00:00Z</time></trkpt>',
      '<trkpt lat="51.6" lon="-0.2"><time>2027-03-04T10:01:00Z</time></trkpt>',
      '</trkseg><trkseg>',
      '<trkpt lat="51.7" lon="-0.3"><time>2027-03-04T10:02:00Z</time></trkpt>',
      '</trkseg></trk>',
      '<trk><trkseg>',
      '<trkpt lat="48.8" lon="2.3"><time>2027-03-05T10:00:00Z</time></trkpt>',
      '</trkseg></trk>',
      '<wpt lat="40.0" lon="-3.0"><name>Madrid</name></wpt>',
      '<rte><rtept lat="41.0" lon="-4.0"><time>2027-03-06T10:00:00Z</time></rtept></rte>',
      '</gpx>',
    ].join('\n');

    const result = parseGpxTrack(gpx);
    expect(result).not.toBeNull();
    if (!result) return;

    // Two trk elements: the first has points from both trksegs concatenated
    // into one segment (per spec: each <trk> becomes one segment array)
    expect(result.segments).toHaveLength(2);

    // First trk: 3 points sorted by t
    expect(result.segments[0]).toHaveLength(3);
    expect(result.segments[0][0].lat).toBeCloseTo(51.5);
    expect(result.segments[0][1].lat).toBeCloseTo(51.6);
    expect(result.segments[0][2].lat).toBeCloseTo(51.7);

    // Second trk: 1 point
    expect(result.segments[1]).toHaveLength(1);
    expect(result.segments[1][0].lat).toBeCloseTo(48.8);

    // Waypoint and route point are ignored
    expect(result.skipped).toBe(0);
    const allLats = result.segments.flat().map((p) => p.lat);
    expect(allLats).not.toContain(40.0);
    expect(allLats).not.toContain(41.0);
  });

  // Negative control: the places reader at this head would read the waypoint
  // and no track points at all
});

// ---------------------------------------------------------------------------
// S5. Import rejection and counting
// ---------------------------------------------------------------------------

describe('S5. Import rejection and counting', () => {
  it('skips points with missing time, lat 91, (0,0), and non-numeric lon', () => {
    const gpx = [
      '<gpx version="1.1">',
      '<trk><trkseg>',
      '<trkpt lat="51.5" lon="-0.1"><time>2027-03-04T10:00:00Z</time></trkpt>',
      '<trkpt lat="51.6" lon="-0.2"></trkpt>',                                   // missing time
      '<trkpt lat="91.0" lon="-0.3"><time>2027-03-04T10:01:00Z</time></trkpt>',  // lat 91
      '<trkpt lat="0" lon="0"><time>2027-03-04T10:02:00Z</time></trkpt>',        // 0,0
      '<trkpt lat="51.7" lon="abc"><time>2027-03-04T10:03:00Z</time></trkpt>',   // non-numeric lon
      '<trkpt lat="51.8" lon="-0.4"><time>2027-03-04T10:04:00Z</time></trkpt>',
      '</trkseg></trk>',
      '</gpx>',
    ].join('\n');

    const result = parseGpxTrack(gpx);
    expect(result).not.toBeNull();
    if (!result) return;

    expect(result.segments[0]).toHaveLength(2);
    expect(result.skipped).toBe(4);
  });

  it('returns null for JSON backup, HTML, and plain text', () => {
    expect(parseGpxTrack('{"format": "improv-itinerary-backup"}')).toBeNull();
    expect(parseGpxTrack('<html><body>Hello</body></html>')).toBeNull();
    expect(parseGpxTrack('Just some plain text')).toBeNull();
  });

  it('returns null when every point is unusable', () => {
    const gpx = [
      '<gpx version="1.1">',
      '<trk><trkseg>',
      '<trkpt lat="91" lon="0"><time>2027-03-04T10:00:00Z</time></trkpt>',
      '</trkseg></trk>',
      '</gpx>',
    ].join('\n');
    expect(parseGpxTrack(gpx)).toBeNull();
  });

  it('collapses duplicate timestamps keeping the first', () => {
    const gpx = [
      '<gpx version="1.1">',
      '<trk><trkseg>',
      '<trkpt lat="51.5" lon="-0.1"><time>2027-03-04T10:00:00Z</time></trkpt>',
      '<trkpt lat="51.6" lon="-0.2"><time>2027-03-04T10:00:00Z</time></trkpt>',
      '<trkpt lat="51.7" lon="-0.3"><time>2027-03-04T10:01:00Z</time></trkpt>',
      '</trkseg></trk>',
      '</gpx>',
    ].join('\n');

    const result = parseGpxTrack(gpx)!;
    expect(result.segments[0]).toHaveLength(2);
    expect(result.segments[0][0].lat).toBeCloseTo(51.5); // first at duplicate time
    expect(result.skipped).toBe(1);
  });

  it('returns null for input longer than 10,000,000 characters', () => {
    const big = '<gpx>' + 'x'.repeat(10_000_001) + '</gpx>';
    expect(parseGpxTrack(big)).toBeNull();
  });

  it('keeps exactly 20,000 usable points and counts the rest as skipped', () => {
    const pts: string[] = [];
    for (let i = 0; i < 20_010; i++) {
      const lat = 51 + (i % 1000) * 0.001;
      const lng = -0.1 + Math.floor(i / 1000) * 0.001;
      const t = new Date(1709535600000 + i * 60000).toISOString();
      pts.push('<trkpt lat="' + lat.toFixed(6) + '" lon="' + lng.toFixed(6) + '"><time>' + t + '</time></trkpt>');
    }
    const gpx = '<gpx version="1.1"><trk><trkseg>' + pts.join('') + '</trkseg></trk></gpx>';
    const result = parseGpxTrack(gpx)!;
    const total = result.segments.reduce((s, seg) => s + seg.length, 0);
    expect(total).toBe(20_000);
    expect(result.skipped).toBe(10);
  });

  // Negative control: no parser exists at this head
});

// ---------------------------------------------------------------------------
// S6. Import merge
// ---------------------------------------------------------------------------

describe('S6. Import merge', () => {
  const existingPoints: TrackPoint[] = [
    { lat: 51.501, lng: -0.142, t: 1000 },
    { lat: 51.502, lng: -0.143, t: 2000 },
  ];
  const existingRecord: DayTrackRecord = {
    id: 'day-track:day-test',
    tripId: 'trip-test',
    dayId: 'day-test',
    points: existingPoints,
    startedAt: '2027-03-04T10:00:00.000Z',
    endedAt: '2027-03-04T10:01:00.000Z',
  };

  it('keeps existing points byte for byte and drops collisions', () => {
    const incoming: TrackPoint[] = [
      { lat: 99.0, lng: 99.0, t: 1000 },   // collision: dropped
      { lat: 51.503, lng: -0.144, t: 3000 }, // new: added
    ];
    const merged = mergeImportedTrack(existingRecord, 'day-test', 'trip-test', incoming);
    expect(merged.points).toHaveLength(3);
    // Existing points byte for byte
    expect(merged.points[0]).toEqual(existingPoints[0]);
    expect(merged.points[1]).toEqual(existingPoints[1]);
    // New point added
    expect(merged.points[2].lat).toBe(51.503);
    // endedAt is the latest point
    expect(merged.endedAt).toBe(new Date(3000).toISOString());
  });

  it('creates a new record from an empty day', () => {
    const incoming: TrackPoint[] = [
      { lat: 48.856, lng: 2.352, t: 5000 },
      { lat: 48.857, lng: 2.353, t: 4000 },
    ];
    const merged = mergeImportedTrack(null, 'day-new', 'trip-new', incoming);
    expect(merged.id).toBe(trackRecordId('day-new'));
    expect(merged.tripId).toBe('trip-new');
    expect(merged.dayId).toBe('day-new');
    expect(merged.points).toHaveLength(2);
    // Sorted by t
    expect(merged.points[0].t).toBe(4000);
    expect(merged.points[1].t).toBe(5000);
    expect(merged.startedAt).toBe(new Date(4000).toISOString());
    expect(merged.endedAt).toBe(new Date(5000).toISOString());
  });

  it('merging the same set a second time adds zero points', () => {
    const incoming: TrackPoint[] = [
      { lat: 51.503, lng: -0.144, t: 3000 },
    ];
    const first = mergeImportedTrack(existingRecord, 'day-test', 'trip-test', incoming);
    const second = mergeImportedTrack(first, 'day-test', 'trip-test', incoming);
    expect(second.points.length).toBe(first.points.length);
  });

  // Negative control: no merge exists at this head
});
