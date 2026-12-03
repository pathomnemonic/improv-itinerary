import { describe, expect, it } from 'vitest';
import { PLACE_CANDIDATES } from '../src/data/places';
import { PLACE_HOURS } from '../src/data/place-hours';

// Catalog coordinate corrections (code pass round 1, slice 19b,
// 2026-12-01): five candidates carried pins for the wrong place,
// each verified against OpenStreetMap on 2026-12-01. The St Peter's
// pin was San Pietro in Vincoli, and that same wrong element
// (way/201882369) had supplied its hours overlay, so the overlay is
// removed with the pin fix: the place shows no hours rather than
// another church's. The hours were later re derived from the
// Vatican basilica's own element (way/244159210) once the
// enrichment identity gate existed. These pins keep a future
// enrichment re run from silently restoring the wrong values.

const CORRECTED: ReadonlyArray<{
  id: string;
  lat: number;
  lng: number;
  was: string;
}> = [
  {
    id: 'rom-st-peters',
    lat: 41.9021569,
    lng: 12.4537105,
    was: 'San Pietro in Vincoli (41.893851, 12.493158)',
  },
  {
    id: 'ath-monastiraki-square-and-flea',
    lat: 37.9763614,
    lng: 23.7259471,
    was: 'a point about 3.1 km northwest of the square (37.986595, 23.692026)',
  },
  {
    id: 'ist-kadkoy-ferry-and-market',
    lat: 40.9912955,
    lng: 29.0245631,
    was: 'Fatih, on the European side (41.011078, 28.925942)',
  },
  {
    id: 'sin-buddha-tooth-relic-temple-and',
    lat: 1.2815093,
    lng: 103.8441892,
    was: 'the Fort Canning area, about 1.7 km north (1.295947, 103.847487)',
  },
  {
    id: 'sel-n-seoul-tower-and-namsan',
    lat: 37.5512692,
    lng: 126.9882959,
    was: 'Myeongdong (37.560075, 126.986545)',
  },
];

describe('catalog coordinate corrections (slice 19b)', () => {
  for (const pin of CORRECTED) {
    it(pin.id + ' sits at its verified OpenStreetMap point', () => {
      const candidate = PLACE_CANDIDATES.find((c) => c.id === pin.id);
      expect(candidate, pin.id + ' missing from the catalog').toBeDefined();
      expect(candidate!.lat, pin.id + ' was pinned at ' + pin.was).toBe(pin.lat);
      expect(candidate!.lng, pin.id + ' was pinned at ' + pin.was).toBe(pin.lng);
    });
  }

  it('rom-st-peters hours come from the Vatican basilica, not the wrong church', () => {
    expect(PLACE_HOURS['rom-st-peters']).toEqual({
      openingHours: 'Mo-Su 07:00-20:00',
      osm: 'way/244159210',
    });
    for (const rec of Object.values(PLACE_HOURS)) {
      expect(rec.osm).not.toBe('way/201882369');
    }
  });
});
