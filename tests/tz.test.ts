import { describe, expect, it } from 'vitest';
import {
  AIRPORT_ZONES,
  localToUtc,
  localToUtcForCity,
  offsetMinutesAt,
  utcToLocal,
  zoneFor,
  zoneForCity,
} from '../src/core/tz';
import { localToUtcIso } from '../src/core/time';
// The standard-time offsets of every airport code the parser knows
// (the static table that used to live in tier1, deleted in pass 3
// slice 26). It is copied so the test does not depend on tier1's
// directory.
const STANDARD_OFFSETS: Record<string, number> = {
  PHX: -420, DEN: -420, JFK: -300, EWR: -300, LGA: -300, ATL: -300,
  ORD: -360, DFW: -360, LAX: -480, SFO: -480, SEA: -480,
  LHR: 0, CDG: 60,
  BLR: 330, IXE: 330, DEL: 330, BOM: 330, MAA: 330,
  BKK: 420, SAI: 420, SGN: 420, HAN: 420,
  TPE: 480, SIN: 480, HKG: 480, KUL: 480, DPS: 480,
  NRT: 540, HND: 540, ICN: 540,
};

describe('zone mapping', () => {
  it('covers every airport the parser knows', () => {
    for (const code of Object.keys(STANDARD_OFFSETS)) {
      expect(zoneFor(code), code).not.toBeNull();
    }
  });
  it('matches the standard-time table in mid-January', () => {
    for (const [code, off] of Object.entries(STANDARD_OFFSETS)) {
      expect(offsetMinutesAt(code, '2026-01-15T12:00:00Z'), code).toBe(off);
    }
  });
  it('is case-insensitive and rejects unknown codes', () => {
    expect(zoneFor(' lax ')).toBe('America/Los_Angeles');
    expect(localToUtc('XYZ', '2026-07-15', 480)).toBeNull();
    expect(utcToLocal('XYZ', '2026-07-15T00:00:00Z')).toBeNull();
  });
  it('rejects malformed input', () => {
    expect(localToUtc('LAX', '2026-02-30', 480)).toBeNull();
    expect(localToUtc('LAX', 'July 15', 480)).toBeNull();
    expect(localToUtc('LAX', '2026-07-15', 'soon')).toBeNull();
  });
});

describe('Phoenix (no daylight saving)', () => {
  it('stays UTC-7 in July', () => {
    expect(localToUtc('PHX', '2026-07-15', '8:00 AM')).toBe('2026-07-15T15:00:00.000Z');
  });
  it('stays UTC-7 in January', () => {
    expect(localToUtc('PHX', '2026-01-15', 480)).toBe('2026-01-15T15:00:00.000Z');
  });
});

describe('Los Angeles', () => {
  it('applies PDT in July and fixes the starter-table error', () => {
    const correct = localToUtc('LAX', '2026-07-15', 480);
    expect(correct).toBe('2026-07-15T15:00:00.000Z');
    expect(localToUtcIso('2026-07-15', 480, -480)).toBe('2026-07-15T16:00:00.000Z');
    expect(utcToLocal('LAX', correct!)?.offsetMin).toBe(-420);
  });
  it('applies PST in January', () => {
    expect(localToUtc('LAX', '2026-01-15', 480)).toBe('2026-01-15T16:00:00.000Z');
  });
});

describe('Asia, no daylight saving', () => {
  it('Taipei departure, UTC+8', () => {
    expect(localToUtc('TPE', '2026-12-29', '9:40 AM')).toBe('2026-12-29T01:40:00.000Z');
  });
  it('early Taipei departure lands on the previous UTC date', () => {
    expect(localToUtc('TPE', '2026-12-29', '6:15 AM')).toBe('2026-12-28T22:15:00.000Z');
    const back = utcToLocal('TPE', '2026-12-28T22:15:00.000Z');
    expect(back?.dateIso).toBe('2026-12-29');
    expect(back?.label).toBe('6:15 AM');
  });
  it('Bangkok departure, UTC+7', () => {
    expect(localToUtc('BKK', '2026-12-29', '23:15')).toBe('2026-12-29T16:15:00.000Z');
  });
});

describe('daylight saving transition weeks', () => {
  it('US spring-forward week (DST starts Sun 2026-03-08)', () => {
    expect(localToUtc('LAX', '2026-03-07', 420)).toBe('2026-03-07T15:00:00.000Z'); // PST
    expect(localToUtc('LAX', '2026-03-10', 420)).toBe('2026-03-10T14:00:00.000Z'); // PDT
  });

  it('a nonexistent time in the gap moves forward', () => {
    const t = localToUtc('LAX', '2026-03-08', '2:30 AM');
    expect(t).toBe('2026-03-08T10:30:00.000Z');
    expect(utcToLocal('LAX', t!)?.label).toBe('3:30 AM');
  });

  it('a repeated time in the fall-back overlap resolves to the earlier instant', () => {
    expect(localToUtc('LAX', '2026-11-01', '1:30 AM')).toBe('2026-11-01T08:30:00.000Z');
    const first = utcToLocal('LAX', '2026-11-01T08:30:00Z');
    const second = utcToLocal('LAX', '2026-11-01T09:30:00Z');
    expect(first?.minutes).toBe(90);
    expect(first?.offsetMin).toBe(-420);
    expect(second?.minutes).toBe(90);
    expect(second?.offsetMin).toBe(-480);
  });

  it('US and EU mismatch week, 2026-03-20', () => {
    expect(localToUtc('JFK', '2026-03-20', 540)).toBe('2026-03-20T13:00:00.000Z'); // EDT
    expect(localToUtc('LHR', '2026-03-20', 540)).toBe('2026-03-20T09:00:00.000Z'); // GMT
  });

  it('EU spring-forward (Sun 2026-03-29)', () => {
    expect(localToUtc('CDG', '2026-03-29', '3:00 AM')).toBe('2026-03-29T01:00:00.000Z');
    expect(localToUtc('LHR', '2026-03-30', 540)).toBe('2026-03-30T08:00:00.000Z'); // BST
  });
});

describe('round trip', () => {
  it('localToUtc then utcToLocal returns the same wall time at every airport', () => {
    const dates = ['2026-01-15', '2026-03-08', '2026-07-15', '2026-11-01', '2026-12-29'];
    for (const code of Object.keys(AIRPORT_ZONES)) {
      for (const date of dates) {
        const utc = localToUtc(code, date, 720);
        const back = utcToLocal(code, utc!);
        expect(back?.dateIso, code + ' ' + date).toBe(date);
        expect(back?.minutes, code + ' ' + date).toBe(720);
      }
    }
  });
});

// Thin input fixes (Nov 29, 2026): LIS was missing from AIRPORT_ZONES,
// which silently cost a parsed LHR to LIS flight its arrival instant.
// The catalog's European destinations and the major hubs are covered
// now, and an unmapped code falls back to the catalog city's zone.
describe('European coverage', () => {
  it('maps Lisbon and the other European airports the catalog implies', () => {
    expect(zoneFor('LIS')).toBe('Europe/Lisbon');
    expect(zoneFor('OPO')).toBe('Europe/Lisbon');
    expect(zoneFor('FAO')).toBe('Europe/Lisbon');
    expect(zoneFor('MAD')).toBe('Europe/Madrid');
    expect(zoneFor('BCN')).toBe('Europe/Madrid');
    expect(zoneFor('FCO')).toBe('Europe/Rome');
    expect(zoneFor('ATH')).toBe('Europe/Athens');
    expect(zoneFor('AMS')).toBe('Europe/Amsterdam');
    expect(zoneFor('KEF')).toBe('Atlantic/Reykjavik');
    expect(zoneFor('FRA')).toBe('Europe/Berlin');
    expect(zoneFor('VIE')).toBe('Europe/Vienna');
    expect(zoneFor('PRG')).toBe('Europe/Prague');
  });

  it('converts Lisbon local times in summer and winter', () => {
    // WEST is UTC+1 in June; WET is UTC+0 in January.
    expect(localToUtc('LIS', '2027-06-11', 635)).toBe('2027-06-11T09:35:00.000Z');
    expect(localToUtc('LIS', '2027-01-11', 635)).toBe('2027-01-11T10:35:00.000Z');
  });
});

describe('catalog city zone fallback', () => {
  it('resolves catalog cities to their zones', () => {
    expect(zoneForCity('Lisbon')).toBe('Europe/Lisbon');
    expect(zoneForCity('kyoto')).toBe('Asia/Tokyo');
    expect(zoneForCity('New York City')).toBe('America/New_York');
    expect(zoneForCity('Nowhereville')).toBeNull();
  });

  it('converts by city when no airport code is mapped', () => {
    // 10:15 in Kyoto (Asia/Tokyo, UTC+9) is 01:15 UTC.
    expect(localToUtcForCity('Kyoto', '2027-06-11', 615)).toBe('2027-06-11T01:15:00.000Z');
    expect(localToUtcForCity('Nowhereville', '2027-06-11', 615)).toBeNull();
  });
});
