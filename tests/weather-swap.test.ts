// Weather swap proposals (vision gap 6): an adverse forecast
// proposes swapping an outdoor anchor for an indoor bench idea that
// fits the same slot. All data fictional; the catalog titles used
// are the app's own catalog entries (Belém Tower is outdoor,
// Jerónimos Monastery and the National Tile Museum are indoor).
import { describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import type { DailyForecast } from '../src/core/forecast';
import {
  forecastContextWeather,
  planWeatherSwaps,
  type WeatherSwapProposal,
} from '../src/core/weather-swap';
import {
  buildWeatherSwapReview,
  CHANGE_REVIEW_APPLIED_LINE,
  CHANGE_REVIEW_PROPOSED_LINE,
} from '../src/core/change-review';

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-05-10', title: 'Lisbon', note: '' };

function forecast(over: Partial<DailyForecast> = {}): DailyForecast {
  return {
    date: '2027-05-10',
    place: 'Lisbon',
    highC: 18,
    lowC: 12,
    weatherCode: 61,
    label: 'Rain',
    ...over,
  };
}

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-05-01T00:00:00.000Z',
    ...over,
  };
}

const dryAnchor = (over: Partial<Item> = {}): Item =>
  item({
    id: 'harbor',
    kind: 'anchor',
    title: 'Harbor Walk',
    startMin: 600,
    endMin: 720,
    sortOrder: 1,
    conditions: { weather: 'dry' },
    ...over,
  });

const rainBench = (over: Partial<Item> = {}): Item =>
  item({
    id: 'workshop',
    kind: 'bench',
    title: 'Tile Workshop',
    durationMin: 60,
    sortOrder: 5,
    conditions: { weather: 'rain' },
    ...over,
  });

describe('forecastContextWeather', () => {
  it('maps every precipitation label to the adverse rain bucket', () => {
    for (const label of ['Rain', 'Drizzle', 'Thunderstorms', 'Storms with hail', 'Snow']) {
      expect(forecastContextWeather(forecast({ label }))).toBe('rain');
    }
  });

  it('maps non precipitation labels to null: no swap reason', () => {
    for (const label of ['Clear', 'Mostly clear', 'Partly cloudy', 'Overcast', 'Fog']) {
      expect(forecastContextWeather(forecast({ label }))).toBeNull();
    }
  });
});

describe('planWeatherSwaps', () => {
  it('proposes the indoor bench idea for an outdoor anchor that needs dry weather', () => {
    const proposals = planWeatherSwaps({ day, items: [dryAnchor(), rainBench()], forecast: forecast() });
    expect(proposals).toHaveLength(1);
    const p = proposals[0];
    expect(p.dayId).toBe('day_1');
    expect(p.outdoorItemId).toBe('harbor');
    expect(p.alternativeItemId).toBe('workshop');
    expect(p.startMin).toBe(600);
    expect(p.endMin).toBe(720);
    expect(p.forecastLabel).toBe('Rain');
    expect(p.line).toBe(
      'Rain is forecast: Harbor Walk is an outdoor plan, and Tile Workshop is indoors and fits the same time, 10:00 AM to 12:00 PM.',
    );
  });

  it('uses catalog evidence both ways: an outdoor catalog anchor and an indoor catalog bench idea', () => {
    const items = [
      item({ id: 'tower', kind: 'anchor', title: 'Belém Tower', startMin: 540, endMin: 660, sortOrder: 1 }),
      item({ id: 'monastery', kind: 'bench', title: 'Jerónimos Monastery', durationMin: 90, sortOrder: 2 }),
    ];
    const proposals = planWeatherSwaps({ day, items, forecast: forecast() });
    expect(proposals).toHaveLength(1);
    expect(proposals[0].outdoorItemId).toBe('tower');
    expect(proposals[0].alternativeItemId).toBe('monastery');
    expect(proposals[0].startMin).toBe(540);
    expect(proposals[0].endMin).toBe(660);
  });

  it('ranks a known rain ready fit ahead of a catalog indoor idea whose bench verdict is unknown', () => {
    const items = [
      dryAnchor(),
      item({ id: 'tiles', kind: 'bench', title: 'National Tile Museum', durationMin: 60, sortOrder: 2 }),
      rainBench({ sortOrder: 9 }),
    ];
    const proposals = planWeatherSwaps({ day, items, forecast: forecast() });
    expect(proposals).toHaveLength(1);
    expect(proposals[0].alternativeItemId).toBe('workshop');
  });

  it('proposes nothing on a clear forecast', () => {
    const proposals = planWeatherSwaps({
      day,
      items: [dryAnchor(), rainBench()],
      forecast: forecast({ label: 'Clear', weatherCode: 0 }),
    });
    expect(proposals).toEqual([]);
  });

  it('proposes nothing when the forecast is for another date', () => {
    const proposals = planWeatherSwaps({
      day,
      items: [dryAnchor(), rainBench()],
      forecast: forecast({ date: '2027-05-11' }),
    });
    expect(proposals).toEqual([]);
  });

  it('proposes nothing when the only indoor alternative is too long for the slot', () => {
    const items = [
      dryAnchor({ startMin: 600, endMin: 660 }),
      rainBench({ durationMin: 120 }),
    ];
    expect(planWeatherSwaps({ day, items, forecast: forecast() })).toEqual([]);
  });

  it('proposes one alternative at most once, for the earliest outdoor item in day order', () => {
    const items = [
      dryAnchor({ id: 'later', title: 'Later Walk', startMin: 840, endMin: 960, sortOrder: 0 }),
      dryAnchor(),
      rainBench(),
    ];
    const proposals = planWeatherSwaps({ day, items, forecast: forecast() });
    expect(proposals).toHaveLength(1);
    expect(proposals[0].outdoorItemId).toBe('harbor');
    expect(proposals[0].alternativeItemId).toBe('workshop');
  });

  it('caps the day at two proposals even with three outdoor items and three alternatives', () => {
    const items = [
      dryAnchor(),
      dryAnchor({ id: 'garden', title: 'Hill Garden Walk', startMin: 780, endMin: 900, sortOrder: 2 }),
      dryAnchor({ id: 'market', title: 'Open Market', startMin: 960, endMin: 1080, sortOrder: 3 }),
      rainBench(),
      rainBench({ id: 'cafe', title: 'Rainy Day Cafe', sortOrder: 6 }),
      rainBench({ id: 'gallery', title: 'Cellar Gallery', sortOrder: 7 }),
    ];
    const proposals = planWeatherSwaps({ day, items, forecast: forecast() });
    expect(proposals).toHaveLength(2);
    expect(proposals.map((p) => p.outdoorItemId)).toEqual(['harbor', 'garden']);
    expect(new Set(proposals.map((p) => p.alternativeItemId)).size).toBe(2);
  });

  it('never proposes a booking, even with outdoor evidence', () => {
    const items = [
      item({
        id: 'tour',
        kind: 'booking',
        title: 'Belém Tower',
        startMin: 600,
        endMin: 720,
        sortOrder: 1,
        conditions: { weather: 'dry' },
        booking: { subtype: 'tour', provider: 'Sample Tours', reference: 'SAMPLE-1', address: '', cutoffs: [] },
      }),
      rainBench(),
    ];
    expect(planWeatherSwaps({ day, items, forecast: forecast() })).toEqual([]);
  });

  it('treats unknown evidence as unknown: no conditions and no catalog match is not at risk', () => {
    const items = [
      item({ id: 'mystery', kind: 'anchor', title: 'Mystery Stop', startMin: 600, endMin: 720, sortOrder: 1 }),
      rainBench(),
    ];
    expect(planWeatherSwaps({ day, items, forecast: forecast() })).toEqual([]);
  });

  it('does not treat a bench idea with unknown indoor evidence as an alternative', () => {
    const items = [
      dryAnchor(),
      item({ id: 'mystery-bench', kind: 'bench', title: 'Mystery Idea', durationMin: 60, sortOrder: 5 }),
    ];
    expect(planWeatherSwaps({ day, items, forecast: forecast() })).toEqual([]);
  });

  it('ignores dropped and done items on both sides', () => {
    const items = [
      dryAnchor({ status: 'dropped' }),
      dryAnchor({ id: 'garden', title: 'Hill Garden Walk', startMin: 780, endMin: 900, sortOrder: 2 }),
      rainBench({ status: 'done' }),
      rainBench({ id: 'cafe', title: 'Rainy Day Cafe', sortOrder: 6 }),
    ];
    const proposals = planWeatherSwaps({ day, items, forecast: forecast() });
    expect(proposals).toHaveLength(1);
    expect(proposals[0].outdoorItemId).toBe('garden');
    expect(proposals[0].alternativeItemId).toBe('cafe');
  });

  it('is pure: the inputs are unchanged', () => {
    const items = [dryAnchor(), rainBench()];
    const f = forecast();
    const before = JSON.stringify({ day, items, forecast: f });
    planWeatherSwaps({ day, items, forecast: f });
    expect(JSON.stringify({ day, items, forecast: f })).toBe(before);
  });
});

describe('buildWeatherSwapReview', () => {
  function proposal(over: Partial<WeatherSwapProposal> = {}): WeatherSwapProposal {
    return {
      dayId: 'day_1',
      outdoorItemId: 'harbor',
      outdoorTitle: 'Harbor Walk',
      alternativeItemId: 'workshop',
      alternativeTitle: 'Tile Workshop',
      startMin: 600,
      endMin: 720,
      forecastLabel: 'Rain',
      line: 'Rain is forecast: Harbor Walk is an outdoor plan, and Tile Workshop is indoors and fits the same time, 10:00 AM to 12:00 PM.',
      ...over,
    };
  }

  it('builds the standard proposed and applied review shape', () => {
    const review = buildWeatherSwapReview({ proposal: proposal() });
    expect(review.kind).toBe('weather-swap');
    expect(review.proposedStateLine).toBe(CHANGE_REVIEW_PROPOSED_LINE);
    expect(review.appliedStateLine).toBe(CHANGE_REVIEW_APPLIED_LINE);
    expect(review.summaryLine).not.toContain('\n');
    expect(review.summaryLine).toContain('Rain is forecast');
    expect(review.summaryLine).toContain('Harbor Walk');
    expect(review.summaryLine).toContain('Tile Workshop');
    expect(review.moves).toEqual([
      {
        itemId: 'workshop',
        title: 'Tile Workshop',
        line: 'Tile Workshop moves from the bench into 10:00 AM to 12:00 PM, the time Harbor Walk held.',
      },
    ]);
    expect(review.removals).toEqual([
      {
        itemId: 'harbor',
        title: 'Harbor Walk',
        line: "Harbor Walk leaves today's plan and goes back to the bench.",
        reason: 'Rain is forecast and this is an outdoor plan. It stays on the bench for a drier day.',
      },
    ]);
    expect(review.staysPut).toEqual([]);
    // The proposal line is stated once, as the note, not repeated
    // verbatim in the summary.
    expect(review.notes).toEqual([proposal().line]);
    expect(review.summaryLine).not.toBe(proposal().line);
  });

  it('uses the actual forecast label when it is not Rain', () => {
    const snow = proposal({
      forecastLabel: 'Snow',
      line: 'Snow is forecast: Harbor Walk is an outdoor plan, and Tile Workshop is indoors and fits the same time, 10:00 AM to 12:00 PM.',
    });
    const review = buildWeatherSwapReview({ proposal: snow });
    expect(review.summaryLine).toContain('Snow is forecast');
    expect(review.removals[0].reason).toBe(
      'Snow is forecast and this is an outdoor plan. It stays on the bench for a drier day.',
    );
    expect(review.notes).toEqual([snow.line]);
  });
});
