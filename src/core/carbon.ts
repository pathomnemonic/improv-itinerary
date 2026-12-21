// Carbon footprint per flight. Pure. No I/O.
//
// Emissions factors: UK Government DEFRA 2023 Greenhouse Gas Reporting
// Conversion Factors, Table: Business travel — air, average passenger,
// economy class, with radiative forcing (RF) uplift included.
//   Short haul (< 785 km):   0.25493 kg CO2e per passenger km (with RF)
//   Medium haul (785 to 3700 km): 0.18362 kg CO2e per passenger km (with RF)
//   Long haul (> 3700 km):   0.19309 kg CO2e per passenger km (with RF)
//
// Source: UK Department for Energy Security and Net Zero, "Greenhouse
// gas reporting: conversion factors 2023", published June 2023.
// https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2023
//
// The radiative forcing multiplier accounts for the non-CO2 climate
// effects of aviation (contrails, NOx at altitude). DEFRA's factors
// already include this uplift.
//
// Great circle distance uses the Haversine formula. Coordinates are
// from general knowledge of airport positions (the settlement must
// verify each one). A flight whose either airport is not in the table
// yields no figure, never an interpolated or city based guess.

import { AIRPORT_ZONES } from './tz';

// ---------------------------------------------------------------------------
// Airport coordinates: latitude and longitude for every airport code
// the app knows. Keyed by IATA code, covering AIRPORT_ZONES keys and
// the 28 card airports in data/airports.ts.
// ---------------------------------------------------------------------------

export interface AirportCoord {
  lat: number;
  lng: number;
}

export const AIRPORT_COORDS: Readonly<Record<string, AirportCoord>> = {
  // United States
  PHX: { lat: 33.4373, lng: -112.0078 },
  DEN: { lat: 39.8561, lng: -104.6737 },
  JFK: { lat: 40.6413, lng: -73.7781 },
  EWR: { lat: 40.6895, lng: -74.1745 },
  LGA: { lat: 40.7769, lng: -73.8740 },
  ATL: { lat: 33.6407, lng: -84.4277 },
  ORD: { lat: 41.9742, lng: -87.9073 },
  DFW: { lat: 32.8998, lng: -97.0403 },
  LAX: { lat: 33.9416, lng: -118.4085 },
  SFO: { lat: 37.6213, lng: -122.3790 },
  SEA: { lat: 47.4502, lng: -122.3088 },

  // United Kingdom
  LHR: { lat: 51.4700, lng: -0.4543 },
  LGW: { lat: 51.1537, lng: -0.1821 },
  STN: { lat: 51.8860, lng: 0.2389 },
  LTN: { lat: 51.8747, lng: -0.3683 },
  LCY: { lat: 51.5048, lng: 0.0495 },
  EDI: { lat: 55.9500, lng: -3.3725 },
  KOI: { lat: 58.9578, lng: -2.9050 },
  MAN: { lat: 53.3537, lng: -2.2750 },
  BHX: { lat: 52.4539, lng: -1.7480 },
  GLA: { lat: 55.8642, lng: -4.4331 },

  // France
  CDG: { lat: 49.0097, lng: 2.5479 },
  ORY: { lat: 48.7262, lng: 2.3652 },
  NCE: { lat: 43.6584, lng: 7.2159 },

  // Portugal
  LIS: { lat: 38.7756, lng: -9.1354 },
  OPO: { lat: 41.2481, lng: -8.6814 },
  FAO: { lat: 37.0144, lng: -7.9659 },

  // Spain
  MAD: { lat: 40.4983, lng: -3.5676 },
  BCN: { lat: 41.2971, lng: 2.0785 },
  PMI: { lat: 39.5517, lng: 2.7388 },
  AGP: { lat: 36.6749, lng: -4.4991 },

  // Italy
  FCO: { lat: 41.8003, lng: 12.2389 },
  CIA: { lat: 41.7994, lng: 12.5949 },
  MXP: { lat: 45.6306, lng: 8.7281 },
  VCE: { lat: 45.5053, lng: 12.3519 },
  NAP: { lat: 40.8860, lng: 14.2908 },

  // Greece
  ATH: { lat: 37.9364, lng: 23.9445 },
  SKG: { lat: 40.5197, lng: 22.9709 },

  // Netherlands, Belgium, Switzerland
  AMS: { lat: 52.3105, lng: 4.7683 },
  BRU: { lat: 50.9014, lng: 4.4844 },
  ZRH: { lat: 47.4647, lng: 8.5492 },
  GVA: { lat: 46.2381, lng: 6.1090 },

  // Austria, Czech, Poland, Hungary
  VIE: { lat: 48.1103, lng: 16.5697 },
  PRG: { lat: 50.1008, lng: 14.2600 },
  WAW: { lat: 52.1657, lng: 20.9671 },
  KRK: { lat: 50.0777, lng: 19.7848 },
  BUD: { lat: 47.4369, lng: 19.2556 },

  // Scandinavia
  CPH: { lat: 55.6180, lng: 12.6508 },
  ARN: { lat: 59.6519, lng: 17.9186 },
  OSL: { lat: 60.1976, lng: 11.1004 },
  HEL: { lat: 60.3172, lng: 24.9633 },
  TOS: { lat: 69.6833, lng: 18.9189 },

  // Iceland, Ireland
  KEF: { lat: 63.9850, lng: -22.6056 },
  RKV: { lat: 64.1300, lng: -21.9406 },
  IFJ: { lat: 66.0581, lng: -23.1353 },
  DUB: { lat: 53.4264, lng: -6.2499 },

  // Germany
  FRA: { lat: 50.0379, lng: 8.5622 },
  MUC: { lat: 48.3537, lng: 11.7750 },
  BER: { lat: 52.3667, lng: 13.5033 },
  HAM: { lat: 53.6304, lng: 9.9882 },

  // Turkey
  IST: { lat: 41.2753, lng: 28.7519 },
  SAW: { lat: 40.8986, lng: 29.3092 },

  // India
  BLR: { lat: 13.1986, lng: 77.7066 },
  IXE: { lat: 12.9613, lng: 74.8900 },
  DEL: { lat: 28.5562, lng: 77.1000 },
  BOM: { lat: 19.0896, lng: 72.8656 },
  MAA: { lat: 12.9941, lng: 80.1709 },
  COK: { lat: 10.1520, lng: 76.4019 },
  AGX: { lat: 10.8237, lng: 72.1761 },
  IXL: { lat: 34.1359, lng: 77.5465 },

  // Southeast Asia
  BKK: { lat: 13.6900, lng: 100.7501 },
  SAI: { lat: 13.4117, lng: 103.8128 },
  SGN: { lat: 10.8188, lng: 106.6520 },
  HAN: { lat: 21.2212, lng: 105.8070 },
  SIN: { lat: 1.3644, lng: 103.9915 },
  KUL: { lat: 2.7456, lng: 101.7099 },
  DPS: { lat: -8.7482, lng: 115.1672 },

  // East Asia
  TPE: { lat: 25.0797, lng: 121.2342 },
  HKG: { lat: 22.3080, lng: 113.9185 },
  NRT: { lat: 35.7647, lng: 140.3864 },
  HND: { lat: 35.5494, lng: 139.7798 },
  ICN: { lat: 37.4602, lng: 126.4407 },

  // Middle East
  DXB: { lat: 25.2532, lng: 55.3657 },

  // Oceania
  SYD: { lat: -33.9461, lng: 151.1772 },
  MEL: { lat: -37.6690, lng: 144.8410 },
  CBR: { lat: -35.3069, lng: 149.1950 },
  BNE: { lat: -27.3842, lng: 153.1175 },
  PER: { lat: -31.9403, lng: 115.9672 },
  ADL: { lat: -34.9461, lng: 138.5310 },
  AKL: { lat: -37.0082, lng: 174.7850 },
  WLG: { lat: -41.3272, lng: 174.8053 },
  CHC: { lat: -43.4894, lng: 172.5322 },
  CHT: { lat: -43.8100, lng: -176.4572 },

  // Pacific
  NAN: { lat: -17.7554, lng: 177.4431 },
  PPT: { lat: -17.5537, lng: -149.6115 },
  APW: { lat: -13.8299, lng: -171.9977 },
  HNL: { lat: 21.3187, lng: -157.9224 },
  NOU: { lat: -22.0146, lng: 166.2130 },
  GUM: { lat: 13.4834, lng: 144.7960 },
  TBU: { lat: -21.2412, lng: -175.1496 },
  TVU: { lat: -16.6906, lng: -179.8770 },

  // Greenland
  CNP: { lat: 70.7433, lng: -22.6506 },
  OBY: { lat: 70.4858, lng: -21.9717 },
  KUS: { lat: 65.5736, lng: -37.1236 },
  GOH: { lat: 64.1909, lng: -51.6781 },
  UAK: { lat: 61.1605, lng: -45.4260 },

  // Faroe Islands
  FAE: { lat: 62.0636, lng: -7.2772 },
  KLK: { lat: 62.0828, lng: -6.7117 },
  MYK: { lat: 62.1014, lng: -7.6461 },

  // Central Asia
  ALA: { lat: 43.3521, lng: 77.0405 },
  SCO: { lat: 43.8601, lng: 51.0919 },
  TAS: { lat: 41.2578, lng: 69.2817 },
  NCU: { lat: 42.4884, lng: 59.6233 },

  // Africa
  ACC: { lat: 5.6052, lng: -0.1668 },
  TMS: { lat: 0.3782, lng: 6.7122 },
  PCP: { lat: 1.6629, lng: 7.4114 },

  // Canada
  YUL: { lat: 45.4706, lng: -73.7408 },

  // Azores
  HOR: { lat: 38.5199, lng: -28.7159 },
  PIX: { lat: 38.5543, lng: -28.4413 },
  TER: { lat: 38.7618, lng: -27.0908 },

  // South Korea (Seoul already via ICN)
};

// ---------------------------------------------------------------------------
// Great circle distance (Haversine)
// ---------------------------------------------------------------------------

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function greatCircleKm(a: AirportCoord, b: AirportCoord): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

// ---------------------------------------------------------------------------
// Emissions estimate
// ---------------------------------------------------------------------------

// DEFRA 2023 factors, economy class, with radiative forcing, kg CO2e per km
const SHORT_HAUL_FACTOR = 0.25493; // < 785 km
const MEDIUM_HAUL_FACTOR = 0.18362; // 785 to 3700 km
const LONG_HAUL_FACTOR = 0.19309; // > 3700 km

function emissionsFactor(distanceKm: number): number {
  if (distanceKm < 785) return SHORT_HAUL_FACTOR;
  if (distanceKm <= 3700) return MEDIUM_HAUL_FACTOR;
  return LONG_HAUL_FACTOR;
}

export interface FlightCarbon {
  itemId: string;
  distanceKm: number;
  /** kg CO2e, an estimate, always presented as "about". */
  estimateKg: number;
}

/**
 * Carbon estimate for one flight. Returns null when either airport
 * is not in the coordinate table.
 */
export function flightCarbon(item: { id: string; booking?: { fromCode?: string; toCode?: string } | null }): FlightCarbon | null {
  const from = item.booking?.fromCode?.trim().toUpperCase();
  const to = item.booking?.toCode?.trim().toUpperCase();
  if (!from || !to) return null;
  const a = AIRPORT_COORDS[from];
  const b = AIRPORT_COORDS[to];
  if (!a || !b) return null;
  const distanceKm = Math.round(greatCircleKm(a, b));
  const estimateKg = Math.round(distanceKm * emissionsFactor(distanceKm));
  return { itemId: item.id, distanceKm, estimateKg };
}

/**
 * Distance between two airports by IATA code. Returns null when either
 * airport is not in the coordinate table. Used by compensation.ts.
 */
export function flightDistanceKm(fromCode: string, toCode: string): number | null {
  const from = fromCode.trim().toUpperCase();
  const to = toCode.trim().toUpperCase();
  const a = AIRPORT_COORDS[from];
  const b = AIRPORT_COORDS[to];
  if (!a || !b) return null;
  return Math.round(greatCircleKm(a, b));
}

/**
 * Trip total carbon from its flight items.
 */
export function tripCarbonTotal(items: readonly { id: string; tripId: string; kind: string; status: string; booking?: { subtype?: string; fromCode?: string; toCode?: string } | null }[], tripId: string): { totalKg: number; flights: FlightCarbon[] } {
  const flights: FlightCarbon[] = [];
  let totalKg = 0;
  for (const item of items) {
    if (item.tripId !== tripId) continue;
    if (item.kind !== 'booking') continue;
    if (item.status === 'dropped') continue;
    if (item.booking?.subtype !== 'flight') continue;
    const c = flightCarbon(item);
    if (c) {
      flights.push(c);
      totalKg += c.estimateKg;
    }
  }
  return { totalKg, flights };
}
