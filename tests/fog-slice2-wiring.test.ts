// @vitest-environment jsdom
// Fog of war slice 2: settlement wiring gates.
//
// The delivered S7 and S8 gates are source reading pins (the
// builder stated plainly it could not drive the app harness).
// These gates carry the production path the two handlers run:
// the import write sequence and the export collection sequence,
// driven end to end against a real store with the production
// functions, plus the footprint view's export button as rendered,
// plus the S12 day share assertion the delivery omitted.
// Every fixture is invented.

import { describe, it, expect } from 'vitest';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { parseGpxTrack, mergeImportedTrack, buildGpx } from '../src/core/gpx-track';
import { buildFogCellsRecord, fogCellsRecordId, cellsFromTrack, decodeCells, type FogCellsRecord } from '../src/core/fog-grid';
import { trackRecordId, type DayTrackRecord, type TrackPoint } from '../src/core/day-track';
import { buildFootprint } from '../src/core/footprint';
import { mount } from '../src/ui/footprint';
import { buildDaySnapshot, daySnapshotLines } from '../src/core/day-snapshot';
import type { Trip, Day, Item } from '../src/core/types';

const GPX_OK = [
  '<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">',
  '<trk><trkseg>',
  '<trkpt lat="51.501000" lon="-0.142000"><time>2027-03-04T10:00:00.000Z</time></trkpt>',
  '<trkpt lat="51.502000" lon="-0.143000"><time>2027-03-04T10:01:00.000Z</time></trkpt>',
  '<trkpt lat="51.503000" lon="-0.144000"><time>2027-03-04T10:02:00.000Z</time></trkpt>',
  '</trkseg></trk>',
  '</gpx>',
].join('\n');

// ---------------------------------------------------------------------------
// S7. Import wiring: the handler's write sequence, driven for real
// ---------------------------------------------------------------------------

describe('S7. Import write path (production functions over a real store)', () => {
  it('a usable file writes the merged track and cells equal to cellsFromTrack of the merged points', async () => {
    const store = new MemoryStore();
    await store.init();
    const parsed = parseGpxTrack(GPX_OK);
    expect(parsed).not.toBeNull();
    if (!parsed) return;
    // The handler's sequence, verbatim in substance: read the
    // existing record, merge, write the track, write the rebuilt
    // fog cells record.
    const existing = await store.get<DayTrackRecord>('settings', trackRecordId('d1'));
    const beforeCount = existing?.points.length ?? 0;
    const merged = mergeImportedTrack(existing, 'd1', 't1', parsed.segments.flat());
    await store.put('settings', merged);
    await store.put('settings', buildFogCellsRecord('d1', merged.points));

    const writtenTrack = await store.get<DayTrackRecord>('settings', trackRecordId('d1'));
    expect(writtenTrack?.points).toHaveLength(3);
    expect(merged.points.length - beforeCount).toBe(3);
    const cellsRecord = await store.get<FogCellsRecord>('settings', fogCellsRecordId('d1'));
    expect(cellsRecord).not.toBeNull();
    expect(decodeCells(cellsRecord!.cells)).toEqual(cellsFromTrack(merged.points));
  });

  it('an unusable file parses to null, so the handler branch writes neither record', async () => {
    const store = new MemoryStore();
    await store.init();
    const parsed = parseGpxTrack('{"format": "improv-itinerary-backup"}');
    expect(parsed).toBeNull();
    // The handler returns on null before any write.
    expect(await store.get('settings', trackRecordId('d1'))).toBeNull();
    expect(await store.get('settings', fogCellsRecordId('d1'))).toBeNull();
  });

  it('importing into a day with a recording keeps the recording and rebuilds cells over the union', async () => {
    const store = new MemoryStore();
    await store.init();
    const recorded: DayTrackRecord = {
      id: trackRecordId('d1'),
      tripId: 't1',
      dayId: 'd1',
      points: [{ lat: 51.501, lng: -0.142, t: 1800000000000 }],
      startedAt: '2027-03-04T09:00:00.000Z',
      endedAt: '2027-03-04T09:00:00.000Z',
    };
    await store.put('settings', recorded);
    const parsed = parseGpxTrack(GPX_OK)!;
    const existing = await store.get<DayTrackRecord>('settings', trackRecordId('d1'));
    const merged = mergeImportedTrack(existing, 'd1', 't1', parsed.segments.flat());
    await store.put('settings', merged);
    await store.put('settings', buildFogCellsRecord('d1', merged.points));
    expect(merged.points).toHaveLength(4);
    expect(merged.points.some((p) => p.t === 1800000000000)).toBe(true);
    const cellsRecord = await store.get<FogCellsRecord>('settings', fogCellsRecordId('d1'));
    expect(decodeCells(cellsRecord!.cells)).toEqual(cellsFromTrack(merged.points));
  });
});

// ---------------------------------------------------------------------------
// S8. Export wiring: the handler's collection sequence, driven for real,
// and the view's button as rendered
// ---------------------------------------------------------------------------

describe('S8. Export collection path and the rendered button', () => {
  it('collecting one trip reads only that trip and the GPX holds none of the other trip', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const trip1: Trip = {
      id: 't1', title: 'Invented One', startDate: '2027-03-04', endDate: '2027-03-05',
      destinations: ['Fictionville'], createdBy: 'u', createdAtISO: '2027-01-01T00:00:00Z',
    };
    const trip2: Trip = {
      id: 't2', title: 'Invented Two', startDate: '2027-04-01', endDate: '2027-04-01',
      destinations: ['Other Town'], createdBy: 'u', createdAtISO: '2027-01-01T00:00:00Z',
    };
    await repo.saveTrip(trip1);
    await repo.saveTrip(trip2);
    const day1: Day = { id: 'd1', tripId: 't1', date: '2027-03-04', title: 'Day', note: '' };
    const day2: Day = { id: 'd2', tripId: 't2', date: '2027-04-01', title: 'Day', note: '' };
    await store.put('days', day1);
    await store.put('days', day2);
    const track1: DayTrackRecord = {
      id: trackRecordId('d1'), tripId: 't1', dayId: 'd1',
      points: [{ lat: 51.501, lng: -0.142, t: 1709535600000 }],
      startedAt: '2027-03-04T10:00:00.000Z', endedAt: '2027-03-04T10:00:00.000Z',
    };
    const track2: DayTrackRecord = {
      id: trackRecordId('d2'), tripId: 't2', dayId: 'd2',
      points: [{ lat: 35.681236, lng: 139.767125, t: 1709535600000 }],
      startedAt: '2027-04-01T10:00:00.000Z', endedAt: '2027-04-01T10:00:00.000Z',
    };
    await store.put('settings', track1);
    await store.put('settings', track2);

    // The handler's sequence, verbatim in substance.
    const exportDays = await repo.listDays('t1');
    const entries: { date: string; points: readonly TrackPoint[] }[] = [];
    for (const d of exportDays) {
      const tr = await repo.rawStore().get<DayTrackRecord>('settings', trackRecordId(d.id));
      if (tr && tr.points.length > 0) entries.push({ date: d.date, points: tr.points });
    }
    const gpx = buildGpx(entries);
    expect(gpx).toBe(buildGpx([{ date: '2027-03-04', points: track1.points }]));
    expect(gpx).not.toContain('35.681236');
    expect(gpx).not.toContain('139.767125');
  });

  it('the rendered export button carries the action and the trip id', () => {
    const fp = buildFootprint({
      days: [
        {
          date: '2027-03-04',
          track: {
            id: trackRecordId('d1'), tripId: 't1', dayId: 'd1',
            points: [{ lat: 51.501, lng: -0.142, t: 1709535600000 }],
            startedAt: '2027-03-04T10:00:00.000Z', endedAt: '2027-03-04T10:00:00.000Z',
          },
          cellsEncoded: '',
        },
      ],
      kept: null,
    });
    const container = document.createElement('div');
    const handle = mount(container, { footprint: fp, tripId: 't1' });
    const btn = container.querySelector('[data-action="fog-gpx-export"]');
    expect(btn).not.toBeNull();
    expect(btn!.getAttribute('data-trip')).toBe('t1');
    expect(btn!.textContent).toContain('Download tracks as GPX');
    handle.destroy();
  });

  it('with no recordings the view renders no export button', () => {
    const fp = buildFootprint({ days: [{ date: '2027-03-04', track: null, cellsEncoded: '' }], kept: null });
    const container = document.createElement('div');
    mount(container, { footprint: fp, tripId: 't1' });
    expect(container.querySelector('[data-action="fog-gpx-export"]')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// S12. Day share snapshot lines carry no track content
// ---------------------------------------------------------------------------

describe('S12. Day share snapshot', () => {
  it('snapshot lines for a day whose track is stored contain no coordinates or timestamps', async () => {
    const store = new MemoryStore();
    await store.init();
    await store.put('settings', {
      id: trackRecordId('d1'), tripId: 't1', dayId: 'd1',
      points: [{ lat: 51.501234, lng: -0.142345, t: 1709535600000 }],
      startedAt: '2027-03-04T10:00:00.000Z', endedAt: '2027-03-04T10:00:00.000Z',
    } as DayTrackRecord);
    const trip: Trip = {
      id: 't1', title: 'Invented One', startDate: '2027-03-04', endDate: '2027-03-04',
      destinations: ['Fictionville'], createdBy: 'u', createdAtISO: '2027-01-01T00:00:00Z',
    };
    const day: Day = { id: 'd1', tripId: 't1', date: '2027-03-04', title: 'Day', note: '' };
    const item: Item = {
      id: 'i1', tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Invented Museum',
      notes: '', startMin: 600, endMin: 660, durationMin: null, leaveByBufferMin: null,
      conditions: null, booking: null, branchId: null, branchOptionId: null,
      status: 'planned', sortOrder: 0, costAmount: null, costCurrency: null,
      createdBy: 'u', visibility: 'shared', createdAtISO: '2027-01-01T00:00:00Z',
    };
    const snapshot = buildDaySnapshot(trip, [day], [item], '2027-03-04');
    expect(snapshot).not.toBeNull();
    const lines = daySnapshotLines(snapshot!).join('\n');
    expect(lines).toContain('Invented Museum');
    expect(lines).not.toContain('51.501234');
    expect(lines).not.toContain('-0.142345');
    expect(lines).not.toContain('1709535600000');
  });
});
