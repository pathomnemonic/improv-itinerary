// Album day place resolution: the launch capture found the album's
// background lookup keyed on the day title alone, so the sample trip's
// "Belém and the riverside" day (Lisbon, named only by its bookings) and
// its Porto day trip day got no background. The lookup now derives the
// day's place the way the rest of the app does (cityForDay over the
// day's items, refined to a trip destination or ledger place), and every
// city in the shipped license ledger must be reachable through it.

import { describe, it, expect } from 'vitest';
import type { Day, Trip } from '../src/core/types';
import { buildAlbum, type AlbumDayPage } from '../src/core/album';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { LICENSE_LEDGER } from '../src/data/license-ledger';
import { PLACE_CANDIDATES } from '../src/data/places';

function dayPages(album: ReturnType<typeof buildAlbum>): AlbumDayPage[] {
  return album.pages.filter((p): p is AlbumDayPage => p.kind === 'day');
}

describe('album backgrounds for the sample Lisbon and Porto trip', () => {
  const sample = buildSampleLisbonPorto();
  const album = buildAlbum(sample.trip, sample.days, sample.items, [], LICENSE_LEDGER, {
    branches: sample.branches,
  });
  const pages = dayPages(album);

  it('resolves a background for the Belém day, whose title names no city', () => {
    const belem = pages.find((p) => p.title === 'Belém and the riverside');
    expect(belem).toBeDefined();
    expect(belem?.place).toBe('Lisbon');
    expect(belem?.background?.place).toBe('Lisbon');
    expect(belem?.background?.license).not.toBe('');
    expect(belem?.background?.credit).not.toBe('');
  });

  it('resolves a background for the Porto day trip day', () => {
    const porto = pages.find((p) => p.title === 'Porto day trip by train');
    expect(porto).toBeDefined();
    expect(porto?.background).not.toBeNull();
    expect(porto?.gaps.some((g) => g.includes('No openly licensed background'))).toBe(false);
  });

  it('reports no missing background gaps anywhere on the trip', () => {
    expect(album.gaps.some((g) => g.includes('No openly licensed background'))).toBe(false);
    for (const page of pages) expect(page.background).not.toBeNull();
  });
});

describe('album place lookup reaches every ledger city', () => {
  it('the shipped ledger covers the 26 catalog cities', () => {
    expect(LICENSE_LEDGER).toHaveLength(26);
    expect(new Set(PLACE_CANDIDATES.map((c) => c.city)).size).toBe(26);
  });

  for (const entry of LICENSE_LEDGER) {
    it('resolves a background for ' + entry.place, () => {
      const trip: Trip = {
        id: 'trip-ledger-' + entry.place,
        title: 'A trip to ' + entry.place,
        startDate: '2027-06-01',
        endDate: '2027-06-01',
        destinations: [entry.place],
        createdBy: 'test',
        createdAtISO: '2027-01-01T00:00:00Z',
      };
      const day: Day = {
        id: 'day-ledger-' + entry.place,
        tripId: trip.id,
        date: '2027-06-01',
        title: entry.place,
        note: '',
      };
      const album = buildAlbum(trip, [day], [], [], LICENSE_LEDGER);
      const page = dayPages(album)[0];
      expect(page.place).toBe(entry.place);
      expect(page.background?.place).toBe(entry.place);
      expect(page.background?.imageRef).toBe(entry.imageRef);
    });
  }
});
