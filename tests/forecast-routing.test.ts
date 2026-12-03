// Geography routed forecast (Orion's ruling): the app serves
// travelers worldwide and the National Weather Service covers only
// the United States, so the app's provider is a composite. A US day
// is served by the NWS, a non US day by Open-Meteo, and a US day the
// NWS cannot answer falls back to Open-Meteo. The routing is pinned
// by which hosts the fake fetch is asked to call: no live network
// anywhere in this file.

import { it as test } from 'vitest';
import assert from 'node:assert/strict';
import { RoutedForecastProvider, type FetchLike } from '../src/services/weather';

const DATE = '2027-05-15';

const POINTS_BODY = {
  properties: {
    forecast: 'https://api.weather.gov/gridpoints/OKX/33,37/forecast',
    forecastHourly: 'https://api.weather.gov/gridpoints/OKX/33,37/forecast/hourly',
  },
};

function nwsDailyBody(): unknown {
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

function openMeteoBody(date: string): unknown {
  return {
    daily: {
      time: [date],
      weather_code: [0],
      temperature_2m_max: [31.4],
      temperature_2m_min: [24.6],
    },
  };
}

// One fake fetch for both hosts. NWS answers unless nwsDown is set;
// Open-Meteo always answers for the date the URL asks about.
function fakeFetch(calls: string[], options: { nwsDown?: boolean } = {}): FetchLike {
  return async (url: string) => {
    calls.push(url);
    if (url.includes('api.weather.gov')) {
      if (options.nwsDown) return { ok: false, json: async () => null };
      if (url.includes('/points/')) {
        return { ok: true, json: async () => POINTS_BODY };
      }
      if (url.includes('/forecast/hourly')) {
        return { ok: true, json: async () => ({ properties: { periods: [] } }) };
      }
      if (url.includes('/forecast')) {
        return { ok: true, json: async () => nwsDailyBody() };
      }
      return { ok: false, json: async () => null };
    }
    if (url.includes('api.open-meteo.com')) {
      const date = /start_date=(\d{4}-\d{2}-\d{2})/.exec(url)?.[1] ?? DATE;
      return { ok: true, json: async () => openMeteoBody(date) };
    }
    return { ok: false, json: async () => null };
  };
}

test('routing: a US day is served by the NWS and never asked of Open-Meteo', async () => {
  const calls: string[] = [];
  const provider = new RoutedForecastProvider(fakeFetch(calls));
  const forecast = await provider.forecastFor('New York City', DATE);
  assert.ok(forecast);
  assert.equal(forecast.label, 'Rain');
  assert.ok(calls.some((url) => url.includes('api.weather.gov')));
  assert.ok(!calls.some((url) => url.includes('api.open-meteo.com')));
});

test('routing: a non US day is served by Open-Meteo and never asked of the NWS', async () => {
  const calls: string[] = [];
  const provider = new RoutedForecastProvider(fakeFetch(calls));
  const forecast = await provider.forecastFor('Lisbon', DATE);
  assert.ok(forecast);
  assert.equal(forecast.label, 'Clear');
  assert.ok(calls.some((url) => url.includes('api.open-meteo.com')));
  assert.ok(!calls.some((url) => url.includes('api.weather.gov')));
});

test('routing: a US day the NWS cannot answer falls back to Open-Meteo', async () => {
  const calls: string[] = [];
  const provider = new RoutedForecastProvider(fakeFetch(calls, { nwsDown: true }));
  const forecast = await provider.forecastFor('New York City', DATE);
  assert.ok(forecast);
  assert.equal(forecast.label, 'Clear');
  assert.ok(calls.some((url) => url.includes('api.weather.gov')));
  assert.ok(calls.some((url) => url.includes('api.open-meteo.com')));
});
