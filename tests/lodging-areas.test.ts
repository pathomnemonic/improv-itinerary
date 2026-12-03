import { describe, it, expect } from 'vitest';
import { PLACE_CANDIDATES } from '../src/data/places';
import {
  LODGING_AREAS,
  browseStaysUrl,
  lodgingAreaForCity,
} from '../src/data/lodging-areas';
import { buildItinerary, type BuilderInput } from '../src/core/builder';
import { lodgingBlockHtml } from '../src/ui/builder-lodging';

function counterIds(): (prefix: string) => string {
  let n = 0;
  return (prefix: string) => prefix + '_' + (n += 1);
}

function baseInput(patch: Partial<BuilderInput>): BuilderInput {
  return {
    title: 'Test trip',
    createdBy: 'tester',
    createdAtISO: '2027-01-01T00:00:00.000Z',
    startDate: '2027-03-12',
    cities: [{ city: 'Lisbon', country: 'Portugal', nights: 1 }],
    picks: [],
    dishes: [],
    makeId: counterIds(),
    ...patch,
  };
}

function catalogCities(): { city: string; country: string }[] {
  const seen: { city: string; country: string }[] = [];
  for (const c of PLACE_CANDIDATES) {
    if (!seen.some((x) => x.city === c.city)) {
      seen.push({ city: c.city, country: c.country });
    }
  }
  return seen;
}

describe('lodging area catalog', () => {
  it('covers every city in the places catalog exactly once, with no extras', () => {
    const cities = catalogCities();
    expect(cities.length).toBe(26);
    for (const { city, country } of cities) {
      const matches = LODGING_AREAS.filter((a) => a.city === city);
      expect(matches.length, city).toBe(1);
      expect(matches[0].country, city).toBe(country);
      expect(lodgingAreaForCity(city)?.city).toBe(city);
    }
    expect(LODGING_AREAS.length).toBe(cities.length);
  });

  it('keeps every entry to general guidance: named area, one line why, what it is near, no prices or named hotels', () => {
    for (const area of LODGING_AREAS) {
      expect(area.areaName.trim().length, area.city).toBeGreaterThan(0);
      expect(area.why.trim().length, area.city).toBeGreaterThan(0);
      expect(area.why, area.city).not.toContain('\n');
      expect(area.near.trim().length, area.city).toBeGreaterThan(0);
      const all = area.areaName + ' ' + area.why + ' ' + area.near;
      expect(all, area.city).not.toMatch(/[$€£¥]/);
      expect(all, area.city).not.toMatch(/per night|nightly|price|costs? \d/i);
      expect(area.areaName, area.city).not.toMatch(/hotel|hostel|resort|inn\b/i);
    }
  });
});

describe('browse stays link', () => {
  it('builds a booking search URL for the area and city', () => {
    const url = browseStaysUrl('Baixa and Chiado', 'Lisbon');
    expect(url.startsWith('https://www.booking.com/searchresults.html?ss=')).toBe(true);
    expect(url).toContain(encodeURIComponent('Baixa and Chiado, Lisbon'));
  });
});

describe('builder lodging record', () => {
  it('records the suggested area for each city on the result, chosen or not', () => {
    const lisbon = lodgingAreaForCity('Lisbon')!;
    const result = buildItinerary(
      baseInput({
        cities: [
          { city: 'Lisbon', country: 'Portugal', nights: 2, homeBase: { areaName: lisbon.areaName } },
          { city: 'Kyoto', country: 'Japan', nights: 2 },
        ],
      }),
    );
    expect(result.lodging.length).toBe(2);
    expect(result.lodging[0].city).toBe('Lisbon');
    expect(result.lodging[0].suggestion?.areaName).toBe(lisbon.areaName);
    expect(result.lodging[0].homeBaseAreaName).toBe(lisbon.areaName);
    expect(result.lodging[1].city).toBe('Kyoto');
    expect(result.lodging[1].suggestion?.areaName).toBe(lodgingAreaForCity('Kyoto')!.areaName);
    expect(result.lodging[1].homeBaseAreaName).toBeNull();
  });

  it('carries the suggestion why line in the home base anchor notes when the suggested area is chosen', () => {
    const lisbon = lodgingAreaForCity('Lisbon')!;
    const result = buildItinerary(
      baseInput({
        cities: [
          { city: 'Lisbon', country: 'Portugal', nights: 1, homeBase: { areaName: lisbon.areaName } },
        ],
      }),
    );
    const base = result.items.find((i) => i.title === lisbon.areaName);
    expect(base).toBeDefined();
    expect(base!.notes).toContain(lisbon.why);
    // A traveler chosen area that is not the suggestion keeps plain notes.
    const custom = buildItinerary(
      baseInput({
        cities: [
          { city: 'Lisbon', country: 'Portugal', nights: 1, homeBase: { areaName: 'Graça' } },
        ],
      }),
    );
    const customBase = custom.items.find((i) => i.title === 'Graça');
    expect(customBase!.notes).toBe('Home base in Lisbon.');
  });
});

describe('rendered lodging step', () => {
  it('shows the suggested area, its why line, and the browse stays link for a city', () => {
    const kyoto = lodgingAreaForCity('Kyoto')!;
    const html = lodgingBlockHtml('Kyoto', 'Japan');
    expect(html).toContain('data-city-lodging="Kyoto"');
    expect(html).toContain('Best area to stay: ' + kyoto.areaName);
    expect(html).toContain(kyoto.why);
    expect(html).toContain('Near: ' + kyoto.near);
    expect(html).toContain('name="homebase-Kyoto"');
    expect(html).toContain('value="' + kyoto.areaName + '"');
    expect(html).toContain(
      'href="' + browseStaysUrl(kyoto.areaName, 'Kyoto') + '"',
    );
    expect(html).toContain('Browse stays in ' + kyoto.areaName);
    expect(html).toContain('add the reservation here');
  });

  it('renders a usable block for a city with no catalog suggestion', () => {
    const html = lodgingBlockHtml('Nowhere', 'Nowhereland');
    expect(html).toContain('data-city-lodging="Nowhere"');
    expect(html).toContain('No area guide for this city yet.');
    expect(html).toContain('Browse stays in Nowhere');
  });
});
