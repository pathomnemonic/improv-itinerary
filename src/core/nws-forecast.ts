// National Weather Service forecast core: pure helpers for the
// compliant weather source (services/weather.ts, NwsForecastProvider).
//
// Why this source: the weather in a commercial app must come from a
// source whose terms allow commercial use. api.weather.gov is a
// United States government service; its data is public domain and
// its API is free with no key. It covers the United States only.
// Everywhere else, no compliant keyless source is wired, so a day
// outside the US gets no forecast at all rather than a reading from
// a source whose free tier bars commercial use (Open-Meteo's hosted
// free tier is noncommercial and is never used by the app).
//
// The response mapping is pure: the points response names the grid
// forecast URLs, and the forecast response's periods map onto the
// app's DailyForecast shape (core/forecast.ts), the same shape the
// weather swap machinery already consumes.

import type { DailyForecast, HourlyPrecipPoint } from './forecast';

/**
 * Whether coordinates fall inside the area api.weather.gov serves:
 * the United States, by bounding boxes for the contiguous states,
 * Alaska, Hawaii, Puerto Rico, the US Virgin Islands, Guam, and
 * American Samoa. A box is a coverage test, not a border: a point
 * just across a land border inside a box is still asked of the API,
 * and the API itself answers with an error for points it does not
 * serve, which the provider reads as no forecast.
 */
export function isUsCoordinates(lat: number, lng: number): boolean {
  const boxes: Array<[number, number, number, number]> = [
    // [minLat, maxLat, minLng, maxLng]
    [24.4, 49.4, -125.0, -66.9], // contiguous US
    [51.0, 71.4, -180.0, -129.9], // Alaska
    [18.8, 22.3, -160.3, -154.7], // Hawaii
    [17.9, 18.6, -67.3, -65.6], // Puerto Rico
    [17.6, 18.5, -65.1, -64.5], // US Virgin Islands
    [13.2, 13.7, 144.6, 145.0], // Guam
    [-14.6, -14.1, -171.1, -169.4], // American Samoa
  ];
  return boxes.some(
    ([minLat, maxLat, minLng, maxLng]) =>
      lat >= minLat && lat <= maxLat && lng >= minLng && lng <= maxLng,
  );
}

/** The points URL for a coordinate pair, as api.weather.gov expects it. */
export function nwsPointsUrl(lat: number, lng: number): string {
  return (
    'https://api.weather.gov/points/' + lat.toFixed(4) + ',' + lng.toFixed(4)
  );
}

export interface NwsGridEndpoints {
  /** Daily forecast URL (periods of day and night halves). */
  forecast: string;
  /** Hourly forecast URL (one hour periods). */
  forecastHourly: string;
}

/**
 * The grid forecast endpoints out of a points response, or null when
 * the response does not carry them (a point outside the served area
 * answers with an error body, which lands here as null).
 */
export function nwsGridEndpoints(json: unknown): NwsGridEndpoints | null {
  if (typeof json !== 'object' || json === null) return null;
  const props = (json as { properties?: unknown }).properties;
  if (typeof props !== 'object' || props === null) return null;
  const p = props as { forecast?: unknown; forecastHourly?: unknown };
  if (typeof p.forecast !== 'string' || typeof p.forecastHourly !== 'string') {
    return null;
  }
  return { forecast: p.forecast, forecastHourly: p.forecastHourly };
}

interface NwsPeriod {
  name?: unknown;
  startTime?: unknown;
  isDaytime?: unknown;
  temperature?: unknown;
  shortForecast?: unknown;
  probabilityOfPrecipitation?: unknown;
}

function periodsOf(json: unknown): NwsPeriod[] | null {
  if (typeof json !== 'object' || json === null) return null;
  const props = (json as { properties?: unknown }).properties;
  if (typeof props !== 'object' || props === null) return null;
  const periods = (props as { periods?: unknown }).periods;
  if (!Array.isArray(periods)) return null;
  return periods as NwsPeriod[];
}

/**
 * The app's condition label for an NWS short forecast phrase. The
 * phrases are the service's own words ("Sunny", "Chance Rain
 * Showers", "Snow Likely"); the mapping lands them in the label
 * vocabulary the weather swap machinery already reads
 * (core/weather-swap.ts forecastContextWeather). An unrecognized
 * phrase maps to null, and a day whose phrases cannot be read gets
 * no forecast rather than a stretched label. Precipitation is
 * checked before cloud words so "Partly Cloudy with Rain" is rain.
 */
export function nwsConditionLabel(shortForecast: string): string | null {
  const text = shortForecast.toLowerCase();
  if (text.includes('thunder')) {
    return text.includes('hail') ? 'Storms with hail' : 'Thunderstorms';
  }
  if (text.includes('snow') || text.includes('blizzard') || text.includes('flurr')) {
    return 'Snow';
  }
  if (
    text.includes('rain') ||
    text.includes('shower') ||
    text.includes('drizzle')
  ) {
    return text.includes('drizzle') && !text.includes('rain') && !text.includes('shower')
      ? 'Drizzle'
      : 'Rain';
  }
  if (text.includes('fog') || text.includes('haze')) return 'Fog';
  if (text.includes('overcast') || text.includes('cloudy')) {
    return text === 'overcast' || text.includes('mostly cloudy')
      ? 'Overcast'
      : 'Partly cloudy';
  }
  if (text.includes('clear') || text.includes('sunny')) {
    return text.includes('mostly') ? 'Mostly clear' : 'Clear';
  }
  return null;
}

function fahrenheitToCelsius(f: number): number {
  return ((f - 32) * 5) / 9;
}

function periodLocalDate(period: NwsPeriod): string | null {
  if (typeof period.startTime !== 'string') return null;
  // The start time carries the grid's local offset; its date part is
  // the local date the period belongs to.
  const date = period.startTime.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

/**
 * One date's DailyForecast out of an NWS daily forecast response.
 * The response's periods alternate day and night halves; the day's
 * high is its daytime period's temperature, the low its night
 * period's, and the label comes from the daytime period when one
 * exists, else the night's. Temperatures arrive in Fahrenheit and
 * are converted. Null when the date has no period, a needed
 * temperature is missing, or the phrase has no label: the forecast
 * is absent rather than fabricated.
 */
export function forecastFromNws(
  json: unknown,
  place: string,
  date: string,
): DailyForecast | null {
  const periods = periodsOf(json);
  if (periods === null) return null;
  const dayPeriods = periods.filter((p) => periodLocalDate(p) === date);
  if (dayPeriods.length === 0) return null;
  const daytime = dayPeriods.find((p) => p.isDaytime === true) ?? null;
  const nighttime = dayPeriods.find((p) => p.isDaytime === false) ?? null;
  const tempOf = (p: NwsPeriod | null): number | null =>
    p !== null && typeof p.temperature === 'number' && Number.isFinite(p.temperature)
      ? p.temperature
      : null;
  const highF = tempOf(daytime) ?? tempOf(nighttime);
  const lowF = tempOf(nighttime) ?? tempOf(daytime);
  if (highF === null || lowF === null) return null;
  const phraseSource = daytime ?? nighttime;
  const phrase =
    phraseSource !== null && typeof phraseSource.shortForecast === 'string'
      ? phraseSource.shortForecast
      : null;
  if (phrase === null) return null;
  const label = nwsConditionLabel(phrase);
  if (label === null) return null;
  return {
    date,
    place,
    highC: fahrenheitToCelsius(Math.max(highF, lowF)),
    lowC: fahrenheitToCelsius(Math.min(highF, lowF)),
    // DailyForecast.weatherCode is the Open-Meteo WMO vocabulary;
    // NWS has no such code. -1 marks "no WMO code" honestly rather
    // than inventing one; every consumer reads the label.
    weatherCode: -1,
    label,
  };
}

/**
 * One date's hourly precipitation probabilities out of an NWS hourly
 * forecast response, in the pivot snapshot's shape
 * (core/forecast.ts HourlyPrecipPoint). Periods are one hour each;
 * the probability is the period's probabilityOfPrecipitation value
 * (a percent). A period whose value is null is skipped: a missing
 * hour is no evidence, never a zero. Null when no period for the
 * date carries a value.
 */
export function hourlyPrecipFromNws(
  json: unknown,
  date: string,
): HourlyPrecipPoint[] | null {
  const periods = periodsOf(json);
  if (periods === null) return null;
  const points: HourlyPrecipPoint[] = [];
  for (const p of periods) {
    if (periodLocalDate(p) !== date) continue;
    if (typeof p.startTime !== 'string') continue;
    const hm = /T(\d{2}):(\d{2})/.exec(p.startTime.slice(10));
    if (!hm) continue;
    const pop = p.probabilityOfPrecipitation;
    if (typeof pop !== 'object' || pop === null) continue;
    const value = (pop as { value?: unknown }).value;
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    points.push({
      startMin: Number(hm[1]) * 60 + Number(hm[2]),
      probability: Math.min(1, Math.max(0, value / 100)),
    });
  }
  points.sort((a, b) => a.startMin - b.startMin);
  return points.length > 0 ? points : null;
}
