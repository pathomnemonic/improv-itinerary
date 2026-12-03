// Compliant weather: the app's provider serves US days from the
// National Weather Service (public domain, free, no key) and shows
// nothing anywhere else, because no commercially usable keyless
// source is wired for other countries and Open-Meteo's hosted free
// tier bars commercial use. The negative control is the routing
// itself: a Lisbon day must come back null and must never be asked
// of any source, while a US day maps the NWS response onto the same
// DailyForecast shape the weather swap machinery consumes.

import { it as test } from 'vitest';
import assert from 'node:assert/strict';
import {
  forecastFromNws,
  hourlyPrecipFromNws,
  isUsCoordinates,
  nwsConditionLabel,
  nwsGridEndpoints,
} from '../src/core/nws-forecast';
import { countryForPlace } from '../src/core/forecast';
import { forecastContextWeather } from '../src/core/weather-swap';
import { NwsForecastProvider, type FetchLike } from '../src/services/weather';

const POINTS_BODY = {
  properties: {
    forecast: 'https://api.weather.gov/gridpoints/OKX/33,37/forecast',
    forecastHourly: 'https://api.weather.gov/gridpoints/OKX/33,37/forecast/hourly',
  },
};

function dailyBody(): unknown {
  return {
    properties: {
      periods: [
        {
          name: 'Saturday',
          startTime: '2027-05-15T06:00:00-04:00',
          isDaytime: true,
          temperature: 77,
          shortForecast: 'Chance Rain Showers',
        },
        {
          name: 'Saturday Night',
          startTime: '2027-05-15T18:00:00-04:00',
          isDaytime: false,
          temperature: 59,
          shortForecast: 'Chance Rain Showers',
        },
      ],
    },
  };
}

function hourlyBody(): unknown {
  return {
    properties: {
      periods: [
        {
          startTime: '2027-05-15T14:00:00-04:00',
          probabilityOfPrecipitation: { value: 40 },
        },
        {
          startTime: '2027-05-15T15:00:00-04:00',
          probabilityOfPrecipitation: { value: null },
        },
        {
          startTime: '2027-05-15T16:00:00-04:00',
          probabilityOfPrecipitation: { value: 85 },
        },
      ],
    },
  };
}

function fakeFetch(calls: string[]): FetchLike {
  return async (url: string) => {
    calls.push(url);
    if (url.includes('/points/')) {
      return { ok: true, json: async () => POINTS_BODY };
    }
    if (url.includes('/forecast/hourly')) {
      return { ok: true, json: async () => hourlyBody() };
    }
    if (url.includes('/forecast')) {
      return { ok: true, json: async () => dailyBody() };
    }
    return { ok: false, json: async () => null };
  };
}

test('country resolution: catalog places carry their country', () => {
  assert.equal(countryForPlace('New York City'), 'United States');
  assert.equal(countryForPlace('Lisbon'), 'Portugal');
  assert.equal(countryForPlace('Bangkok arrival'), 'Thailand');
  assert.equal(countryForPlace('Atlantis'), null);
});

test('US coverage boxes: CONUS, Alaska, Hawaii in; Lisbon out', () => {
  assert.equal(isUsCoordinates(40.7, -74.0), true);
  assert.equal(isUsCoordinates(61.2, -149.9), true);
  assert.equal(isUsCoordinates(21.3, -157.8), true);
  assert.equal(isUsCoordinates(38.7, -9.1), false);
});

test('NWS mapping: day and night periods become one DailyForecast', () => {
  const forecast = forecastFromNws(dailyBody(), 'New York City', '2027-05-15');
  assert.ok(forecast);
  assert.equal(forecast.label, 'Rain');
  assert.equal(Math.round(forecast.highC), 25);
  assert.equal(Math.round(forecast.lowC), 15);
  assert.equal(forecast.date, '2027-05-15');
  // The weather swap machinery reads this shape: rain is adverse.
  assert.equal(forecastContextWeather(forecast), 'rain');
  // A date with no period is absent, never fabricated.
  assert.equal(forecastFromNws(dailyBody(), 'New York City', '2027-05-16'), null);
  assert.equal(forecastFromNws(null, 'New York City', '2027-05-15'), null);
  assert.equal(forecastFromNws({}, 'New York City', '2027-05-15'), null);
});

test('NWS labels: phrases land in the app vocabulary or nowhere', () => {
  assert.equal(nwsConditionLabel('Sunny'), 'Clear');
  assert.equal(nwsConditionLabel('Mostly Cloudy'), 'Overcast');
  assert.equal(nwsConditionLabel('Snow Likely'), 'Snow');
  assert.equal(nwsConditionLabel('Thunderstorms'), 'Thunderstorms');
  assert.equal(nwsConditionLabel('Areas of Fog'), 'Fog');
  assert.equal(nwsConditionLabel('Something Unheard Of'), null);
});

test('NWS hourly: percents become fractions, null hours skipped', () => {
  const points = hourlyPrecipFromNws(hourlyBody(), '2027-05-15');
  assert.deepEqual(points, [
    { startMin: 840, probability: 0.4 },
    { startMin: 960, probability: 0.85 },
  ]);
  assert.equal(hourlyPrecipFromNws({}, '2027-05-15'), null);
});

test('grid endpoints: parsed from points, null on an error body', () => {
  assert.deepEqual(nwsGridEndpoints(POINTS_BODY), {
    forecast: 'https://api.weather.gov/gridpoints/OKX/33,37/forecast',
    forecastHourly: 'https://api.weather.gov/gridpoints/OKX/33,37/forecast/hourly',
  });
  assert.equal(nwsGridEndpoints({ title: 'Not Found' }), null);
});

test('provider: a US day is served from NWS, cached on the second ask', async () => {
  const calls: string[] = [];
  const provider = new NwsForecastProvider(fakeFetch(calls));
  const forecast = await provider.forecastFor('New York City', '2027-05-15');
  assert.ok(forecast);
  assert.equal(forecast.label, 'Rain');
  assert.ok(calls.some((u) => u.startsWith('https://api.weather.gov/points/')));
  assert.ok(calls.every((u) => !u.includes('open-meteo')));
  const before = calls.length;
  const again = await provider.forecastFor('New York City', '2027-05-15');
  assert.deepEqual(again, forecast);
  assert.equal(calls.length, before);
  const snapshot = await provider.hourlyPrecipFor('New York City', '2027-05-15');
  assert.ok(snapshot);
  assert.equal(snapshot.hours.length, 2);
});

test('provider negative control: a non US day is null and never fetched', async () => {
  const calls: string[] = [];
  const provider = new NwsForecastProvider(fakeFetch(calls));
  assert.equal(await provider.forecastFor('Lisbon', '2027-05-15'), null);
  assert.equal(await provider.hourlyPrecipFor('Lisbon', '2027-05-15'), null);
  assert.equal(await provider.forecastFor('Bangkok', '2027-05-15'), null);
  // No source was asked at all: absence, not a wrong source.
  assert.deepEqual(calls, []);
});

test('provider: a failing fetch resolves to null, never a fabrication', async () => {
  const failing: FetchLike = async () => {
    throw new Error('offline');
  };
  const provider = new NwsForecastProvider(failing);
  assert.equal(await provider.forecastFor('New York City', '2027-05-15'), null);
});
