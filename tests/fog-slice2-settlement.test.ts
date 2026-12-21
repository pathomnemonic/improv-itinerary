// @vitest-environment jsdom
// Fog of war slice 2: settlement gates.
// Source pins and wiring gates for the GPX export/import paths,
// the footprint view, and the privacy exclusions.
// Every fixture is invented.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryStore } from '../src/services/store';
import { createBackup } from '../src/services/backup';
import { exportTrip } from '../src/core/trip-export';
import { Repo } from '../src/services/repo';
import { readPlacesFile } from '../src/parse/places-file';
import type { Trip, Day } from '../src/core/types';

// ---------------------------------------------------------------------------
// S7. Import wiring (source reading)
// ---------------------------------------------------------------------------

describe('S7. Import wiring (source reading)', () => {
  it('the fog-gpx-import control exists in app.ts with the .gpx accept', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    expect(appSrc).toContain('fog-gpx-import');
    expect(appSrc).toContain('.gpx');
  });

  // Negative control: at this head the action does not exist
});

// ---------------------------------------------------------------------------
// S8. Export wiring (source reading)
// ---------------------------------------------------------------------------

describe('S8. Export wiring (source reading)', () => {
  it('the fog-gpx-export action exists in app.ts', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    expect(appSrc).toContain('fog-gpx-export');
    expect(appSrc).toContain('recorded-tracks.gpx');
    expect(appSrc).toContain('application/gpx+xml');
  });

  it('the footprint route exists in app.ts', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    expect(appSrc).toContain("'footprint'");
    expect(appSrc).toContain('renderFootprint');
  });

  it('the hub link exists in app.ts', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    expect(appSrc).toContain('See the trip footprint');
    expect(appSrc).toContain('/footprint');
  });

  // Negative control: at this head the action does not exist
});

// ---------------------------------------------------------------------------
// S12. Privacy exclusions
// ---------------------------------------------------------------------------

describe('S12. Privacy exclusions', () => {
  it('exportTrip output contains no track coordinates or timestamps', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const trip: Trip = {
      id: 't1',
      title: 'Invented Trip',
      startDate: '2027-04-03',
      endDate: '2027-04-04',
      destinations: ['Fictionville'],
      createdBy: 'u',
      createdAtISO: '2027-01-01T00:00:00Z',
    } as Trip;
    await repo.saveTrip(trip);
    const day: Day = {
      id: 'd1',
      tripId: 't1',
      date: '2027-04-03',
      title: 'Day',
      note: '',
    } as Day;
    await store.put('days', day);
    // Plant a track in settings
    await store.put('settings', {
      id: 'day-track:d1',
      tripId: 't1',
      dayId: 'd1',
      points: [{ lat: 51.501234, lng: -0.142345, t: 1709535600000 }],
      startedAt: '2027-03-04T10:00:00Z',
      endedAt: '2027-03-04T10:00:00Z',
    } as never);

    const exported = await exportTrip(repo, 't1');
    const json = JSON.stringify(exported);
    // No track coordinates or timestamps in the export
    expect(json).not.toContain('51.501234');
    expect(json).not.toContain('-0.142345');
    expect(json).not.toContain('1709535600000');
  });

  it('createBackup excludes day-track, fog-cells, and fog-kept records', async () => {
    const store = new MemoryStore();
    await store.init();
    await store.put('trips', { id: 't1', title: 'Invented' } as never);
    await store.put('settings', { id: 'day-track:d1', points: [] } as never);
    await store.put('settings', { id: 'fog-cells:d1', cells: '1;2' } as never);
    await store.put('settings', { id: 'fog-kept', cells: '3;4', keptTripCount: 1 } as never);
    await store.put('settings', { id: 'prefs', clock: '24h' } as never);

    const { json } = await createBackup(store);
    expect(json).not.toContain('day-track:');
    expect(json).not.toContain('fog-cells:');
    expect(json).not.toContain('fog-kept');
    expect(json).toContain('prefs');
  });

  it('source pin: gpx string appears only in allowed files', () => {
    const { execSync } = require('node:child_process');
    // List files in src/ that contain "gpx" case insensitive
    let grepOutput: string;
    try {
      grepOutput = execSync('grep -ril "gpx" src/', { encoding: 'utf-8', cwd: resolve(__dirname, '..') });
    } catch {
      // grep returns exit code 1 when no matches; shouldn't happen here
      grepOutput = '';
    }

    const files = grepOutput
      .split('\n')
      .map((f) => f.trim())
      .filter(Boolean);

    const allowed = new Set([
      'src/parse/places-file.ts',
      'src/ui/import-hub.ts',
      'src/core/gpx-track.ts',
      'src/core/footprint.ts',
      'src/ui/footprint.ts',
      'src/ui/app.ts',
    ]);

    for (const file of files) {
      const normalized = file.replace(/\\/g, '/');
      expect(
        allowed.has(normalized),
        'Unexpected file containing "gpx": ' + normalized,
      ).toBe(true);
    }
  });

  // Negative control: the exclusion assertions pass at this head too
});

// ---------------------------------------------------------------------------
// S13. Landed gates unchanged (source reading confirmation)
// ---------------------------------------------------------------------------

describe('S13. Landed gates unchanged', () => {
  it('the places reader still reads GPX waypoints as places', () => {
    const gpx = '<gpx><wpt lat="41.15" lon="-8.61"><name>Ribeira</name></wpt></gpx>';
    const result = readPlacesFile(gpx);
    expect(result).not.toBeNull();
    if (!result) return;
    expect(result[0]).toMatchObject({ title: 'Ribeira', lat: 41.15, lng: -8.61 });
  });

  // Negative control: these pass at this head too; the gate proves this build did not move them
});
