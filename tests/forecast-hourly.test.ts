// The hourly precipitation mapping: Open-Meteo percents become
// 0..1 fractions on hour start minutes, hours the API leaves null
// are skipped (never invented), and a payload with no usable hour
// maps to null. The provider assembles the points into a snapshot
// stamped with the fetch time, and its hourly cache keeps its own
// fifteen minute TTL, so the pivot's settling rule can see
// distinct updates while a cached snapshot keeps its original
// fetch time.

import { hourlyPrecipFromOpenMeteo } from '../src/core/forecast';
import { OpenMeteoForecastProvider } from '../src/services/weather';
import { it as test } from 'vitest';
import assert from 'node:assert/strict';

test('mapping: percents to fractions on hour starts', () => {
  const points = hourlyPrecipFromOpenMeteo(
    {
      hourly: {
        time: ['2027-05-15T14:00', '2027-05-15T15:00', '2027-05-15T16:00'],
        precipitation_probability: [10, 65, 30],
      },
    },
    '2027-05-15',
  );
  assert.deepEqual(points, [
    { startMin: 840, probability: 0.1 },
    { startMin: 900, probability: 0.65 },
    { startMin: 960, probability: 0.3 },
  ]);
});

test('mapping: null hours are skipped and other days ignored', () => {
  const points = hourlyPrecipFromOpenMeteo(
    {
      hourly: {
        time: ['2027-05-14T23:00', '2027-05-15T14:00', '2027-05-15T15:00'],
        precipitation_probability: [90, null, 40],
      },
    },
    '2027-05-15',
  );
  assert.deepEqual(points, [{ startMin: 900, probability: 0.4 }]);
});

test('mapping: no usable hour maps to null', () => {
  assert.equal(
    hourlyPrecipFromOpenMeteo(
      { hourly: { time: ['2027-05-15T14:00'], precipitation_probability: [null] } },
      '2027-05-15',
    ),
    null,
  );
  assert.equal(hourlyPrecipFromOpenMeteo({}, '2027-05-15'), null);
  assert.equal(hourlyPrecipFromOpenMeteo(null, '2027-05-15'), null);
});

test('provider: the hourly cache serves the same snapshot inside its TTL', async () => {
  let fetches = 0;
  const provider = new OpenMeteoForecastProvider(async (url: string) => {
    fetches += 1;
    assert.match(url, /precipitation_probability/);
    return {
      ok: true,
      json: async () => ({
        hourly: {
          time: ['2027-05-15T14:00'],
          precipitation_probability: [25],
        },
      }),
    };
  });
  const first = await provider.hourlyPrecipFor('Bangkok', '2027-05-15');
  const second = await provider.hourlyPrecipFor('Bangkok', '2027-05-15');
  assert.ok(first);
  assert.deepEqual(first.hours, [{ startMin: 840, probability: 0.25 }]);
  assert.equal(fetches, 1);
  assert.equal(second?.fetchedAtISO, first.fetchedAtISO);
});
