// Forecast chip core: pure helpers for the day header forecast chip
// (UI-SPEC.md, "Homes for the handbook content": "a forecast chip in
// each day header for that day's place"). Everything here is pure:
// the Open-Meteo response mapping, the weather code labels, the chip
// text, and the place to coordinates resolution from the catalog data
// already in the app. The network call itself lives behind the
// ForecastProvider seam in services/weather.ts.
//
// Coordinates come from src/data/places.ts: each catalog candidate
// carries OpenStreetMap coordinates, so a catalog city's centroid is
// the mean of its candidates' coordinates. No geocoding call is ever
// made, and a place that does not resolve to a catalog city gets no
// chip rather than a guessed location.

import { formatTemp } from './prefs';
import { PLACE_CANDIDATES } from '../data/places';

export interface DailyForecast {
  /** ISO date (yyyy-mm-dd) the forecast is for. */
  date: string;
  /** The catalog city the forecast was fetched for. */
  place: string;
  highC: number;
  lowC: number;
  /** Open-Meteo WMO weather code for the day. */
  weatherCode: number;
  /** Short condition word, e.g. "Clear", "Rain". */
  label: string;
}

export interface PlaceCoordinates {
  /** The catalog city the place resolved to. */
  city: string;
  lat: number;
  lng: number;
}

/** WMO weather codes (Open-Meteo) mapped to one short condition word. */
export function weatherCodeLabel(code: number): string | null {
  switch (code) {
    case 0:
      return 'Clear';
    case 1:
      return 'Mostly clear';
    case 2:
      return 'Partly cloudy';
    case 3:
      return 'Overcast';
    case 45:
    case 48:
      return 'Fog';
    case 51:
    case 53:
    case 55:
    case 56:
    case 57:
      return 'Drizzle';
    case 61:
    case 63:
    case 65:
    case 66:
    case 67:
    case 80:
    case 81:
    case 82:
      return 'Rain';
    case 71:
    case 73:
    case 75:
    case 77:
    case 85:
    case 86:
      return 'Snow';
    case 95:
      return 'Thunderstorms';
    case 96:
    case 99:
      return 'Storms with hail';
    default:
      return null;
  }
}

function placeKey(place: string): string {
  return place.trim().toLowerCase().replace(/\s+/g, ' ');
}

const CITY_ALIASES: Record<string, string> = {
  'new york': 'New York City',
  rio: 'Rio de Janeiro',
};

/**
 * Resolve a free form day place to its catalog city: an exact
 * catalog city match, a known alias, or a place that names a catalog
 * city inside it ("Bangkok arrival" names Bangkok; the longest such
 * city wins). Anything else resolves to null: no guess. Shared by the
 * coordinate and country resolutions below so every consumer agrees
 * on which city a place names.
 */
export function catalogCityForPlace(place: string): string | null {
  const key = placeKey(place);
  if (key === '') return null;
  const names = new Set<string>();
  for (const c of PLACE_CANDIDATES) names.add(c.city);
  for (const name of names) {
    if (placeKey(name) === key) return name;
  }
  if (CITY_ALIASES[key] && names.has(CITY_ALIASES[key])) {
    return CITY_ALIASES[key];
  }
  let best = '';
  let bestCity: string | null = null;
  for (const name of names) {
    const k = placeKey(name);
    if (k.length > best.length && key.includes(k)) {
      best = k;
      bestCity = name;
    }
  }
  return bestCity;
}

/**
 * The country the catalog records for a place's city, or null when
 * the place resolves to no catalog city. The weather source routing
 * (services/weather.ts) and the holiday lookup (core/holidays.ts)
 * both read the country from here, never from a geocoding call.
 */
export function countryForPlace(place: string): string | null {
  const city = catalogCityForPlace(place);
  if (city === null) return null;
  for (const c of PLACE_CANDIDATES) {
    if (c.city === city) return c.country;
  }
  return null;
}

/**
 * Resolve a free form day place to catalog coordinates: the catalog
 * city the place names (catalogCityForPlace), with the coordinates
 * the mean of that city's catalog candidates. A place that resolves
 * to no catalog city gets null: no chip, never a guessed location.
 */
export function coordinatesForPlace(place: string): PlaceCoordinates | null {
  const city = catalogCityForPlace(place);
  if (city === null) return null;
  let lat = 0;
  let lng = 0;
  let n = 0;
  for (const c of PLACE_CANDIDATES) {
    if (c.city !== city || c.lat === null || c.lng === null) continue;
    lat += c.lat;
    lng += c.lng;
    n += 1;
  }
  if (n === 0) return null;
  return { city, lat: lat / n, lng: lng / n };
}

interface OpenMeteoDaily {
  time?: unknown;
  temperature_2m_max?: unknown;
  temperature_2m_min?: unknown;
  weather_code?: unknown;
}

function numberAt(value: unknown, index: number): number | null {
  if (!Array.isArray(value)) return null;
  const v: unknown = value[index];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * The forecast for one date out of an Open-Meteo daily response.
 * Null when the date is not in the response (outside the forecast
 * range), when any needed value is missing, or when the weather code
 * has no label: the chip is absent rather than fabricated.
 */
export function forecastFromOpenMeteo(
  json: unknown,
  place: string,
  date: string,
): DailyForecast | null {
  if (typeof json !== 'object' || json === null) return null;
  const daily = (json as { daily?: unknown }).daily;
  if (typeof daily !== 'object' || daily === null) return null;
  const d = daily as OpenMeteoDaily;
  if (!Array.isArray(d.time)) return null;
  const index = d.time.findIndex((t) => t === date);
  if (index < 0) return null;
  const highC = numberAt(d.temperature_2m_max, index);
  const lowC = numberAt(d.temperature_2m_min, index);
  const code = numberAt(d.weather_code, index);
  if (highC === null || lowC === null || code === null) return null;
  const label = weatherCodeLabel(code);
  if (label === null) return null;
  return { date, place, highC, lowC, weatherCode: code, label };
}

/** The compact chip text: condition word, then high / low in °C. */
export function forecastChipText(forecast: DailyForecast): string {
  return (
    forecast.label + ' · ' + formatTemp(forecast.highC) + ' / ' + formatTemp(forecast.lowC)
  );
}

// ---------- Hourly precipitation (the pivot card's forecast) ----------
// The pivot card (core/pivot.ts) reasons over hourly precipitation
// probability, which the daily chip never carries. A snapshot is one
// fetch's hourly probabilities for one date, stamped with when it was
// fetched: the pivot's settling rule compares snapshots across time,
// so the fetch time is part of the data, never decoration.

export interface HourlyPrecipPoint {
  /** Minutes after local midnight on the forecast date. */
  startMin: number;
  /** Precipitation probability for that hour, 0 to 1. */
  probability: number;
}

export interface HourlyForecastSnapshot {
  /** ISO date (yyyy-mm-dd) the hours belong to. */
  date: string;
  /** The catalog city the forecast was fetched for. */
  place: string;
  /** When this snapshot was fetched (ISO instant). */
  fetchedAtISO: string;
  hours: HourlyPrecipPoint[];
}

interface OpenMeteoHourly {
  time?: unknown;
  precipitation_probability?: unknown;
}

/**
 * One date's hourly precipitation probabilities out of an
 * Open-Meteo hourly response (percent values 0 to 100 become 0 to
 * 1). Hours whose probability the response leaves null are skipped:
 * a missing hour is no evidence, never a zero. Null when the
 * response carries no usable hour for the date at all.
 */
export function hourlyPrecipFromOpenMeteo(
  json: unknown,
  date: string,
): HourlyPrecipPoint[] | null {
  if (typeof json !== 'object' || json === null) return null;
  const hourly = (json as { hourly?: unknown }).hourly;
  if (typeof hourly !== 'object' || hourly === null) return null;
  const h = hourly as OpenMeteoHourly;
  if (!Array.isArray(h.time) || !Array.isArray(h.precipitation_probability)) {
    return null;
  }
  const points: HourlyPrecipPoint[] = [];
  for (let i = 0; i < h.time.length; i++) {
    const t: unknown = h.time[i];
    if (typeof t !== 'string' || !t.startsWith(date + 'T')) continue;
    const hm = /^T(\d{2}):(\d{2})/.exec(t.slice(date.length));
    if (!hm) continue;
    const pct: unknown = h.precipitation_probability[i];
    if (typeof pct !== 'number' || !Number.isFinite(pct)) continue;
    const probability = Math.min(1, Math.max(0, pct / 100));
    points.push({
      startMin: Number(hm[1]) * 60 + Number(hm[2]),
      probability,
    });
  }
  points.sort((a, b) => a.startMin - b.startMin);
  return points.length > 0 ? points : null;
}
