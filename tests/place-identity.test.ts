import { describe, expect, it } from 'vitest';
import {
  distanceM,
  evaluateIdentity,
  nameMatchLevel,
} from '../tools/place-identity.mjs';
import { PLACE_HOURS } from '../src/data/place-hours';

// The enrichment identity gate (code pass round 1, slice 19b,
// defect 6). The original enrichment accepted the Nominatim result
// nearest the stored coordinates inside a wide radius, with no name
// check: Basilica di San Pietro in Vincoli supplied St Peter's
// Basilica's pin and hours because a radius cannot tell two same
// city churches apart. The gate in tools/place-identity.mjs, shared
// by both enrichment tools, requires name agreement AND distance.
// The St Peter's fixtures below are the real elements and points
// from the slice 19b record, verified live against OpenStreetMap on
// 2026-12-01: the Vatican basilica is way/244159210 at the corrected
// catalog point, San Pietro in Vincoli is way/201882369.

const ST_PETERS = { name: 'St Peter’s Basilica', shortName: null };
const VATICAN_POINT = { lat: 41.9021569, lng: 12.4537105 };
const VATICAN_NAMES = [
  'Basilica di San Pietro',
  "Saint Peter's Basilica",
  'Papale arcibasilica patriarcale maggiore arcipretale di San Pietro in Vaticano',
  'Basilica di San Pietro in Vaticano',
];
const VINCOLI_NAMES = ['Basilica di San Pietro in Vincoli'];
const CAP_M = 1500;

describe('enrichment identity gate', () => {
  it('rejects the wrong church at distance zero: same city, wrong name', () => {
    // The historical failure geometry: the catalog point itself was
    // the wrong church's point, so every distance test passed.
    const verdict = evaluateIdentity(
      ST_PETERS,
      { names: VINCOLI_NAMES, distanceM: 0 },
      CAP_M,
    );
    expect(verdict.accepted).toBe(false);
    expect(verdict.match).toBeNull();
    expect(verdict.reason).toContain('name mismatch');
  });

  it('rejects the wrong church from the corrected point too', () => {
    const d = distanceM(VATICAN_POINT.lat, VATICAN_POINT.lng, 41.893851, 12.493158);
    expect(d).toBeGreaterThan(3000);
    const verdict = evaluateIdentity(ST_PETERS, { names: VINCOLI_NAMES, distanceM: d }, CAP_M);
    expect(verdict.accepted).toBe(false);
  });

  it('accepts the Vatican basilica element at the catalog point', () => {
    const verdict = evaluateIdentity(
      ST_PETERS,
      { names: VATICAN_NAMES, distanceM: 0 },
      CAP_M,
    );
    expect(verdict.accepted).toBe(true);
    expect(verdict.match).toBe('exact');
    expect(verdict.similarity).toBe(1);
  });

  it('rejects even the right name when it lands beyond the distance cap', () => {
    const verdict = evaluateIdentity(
      ST_PETERS,
      { names: VATICAN_NAMES, distanceM: 5000 },
      CAP_M,
    );
    expect(verdict.accepted).toBe(false);
    expect(verdict.reason).toContain('too far');
  });

  it('accepts containment as a strong match', () => {
    expect(
      nameMatchLevel({ name: 'Meiji Jingu Shrine' }, ['Meiji Jingu']),
    ).toBe('strong');
  });

  it('accepts an exact match through the shortName', () => {
    expect(
      nameMatchLevel({ name: 'M+ Museum', shortName: 'M+' }, ['M+']),
    ).toBe('exact');
  });

  it('folds accents before comparing names', () => {
    expect(
      nameMatchLevel({ name: 'Kadıköy Ferry and Market' }, ['Kadikoy Ferry and Market']),
    ).toBe('exact');
  });

  it('trusts a single shared distinctive token only close in', () => {
    const candidate = { name: 'Rialto Bridge' };
    const names = ['Rialto Food Hall'];
    expect(nameMatchLevel(candidate, names)).toBe('weak');
    expect(
      evaluateIdentity(candidate, { names, distanceM: 100 }, CAP_M).accepted,
    ).toBe(true);
    const far = evaluateIdentity(candidate, { names, distanceM: 800 }, CAP_M);
    expect(far.accepted).toBe(false);
    expect(far.reason).toContain('weak name match');
  });

  it('shares no distinctive token across different places with a type word in common', () => {
    expect(
      nameMatchLevel({ name: 'Lisbon Cathedral' }, ['Porto Cathedral']),
    ).toBeNull();
  });
});

describe('St Peter’s hours re derivation', () => {
  it('records the Vatican basilica element and its live tag', () => {
    // way/244159210, fetched from the OSM API on 2026-12-01:
    // name "Basilica di San Pietro", name:en "Saint Peter's
    // Basilica", opening_hours "Mo-Su 07:00-20:00".
    expect(PLACE_HOURS['rom-st-peters']).toEqual({
      openingHours: 'Mo-Su 07:00-20:00',
      osm: 'way/244159210',
    });
  });

  it('no hours record anywhere traces to the wrong church', () => {
    for (const [id, rec] of Object.entries(PLACE_HOURS)) {
      expect(rec.osm, id).not.toBe('way/201882369');
      expect(rec.osm, id).toMatch(/^(node|way|relation)\/\d+$/);
    }
  });
});
