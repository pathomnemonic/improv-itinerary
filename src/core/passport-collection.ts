// The passport collection: every place the traveler has actually stayed, across all their trips,
// grouped by country. Derived from the plans (nothing stored); only stays that have started count,
// so a trip still to come is not a stamp yet. Pure.

import { postcardsFor, type Postcard } from './postcards';
import type { Day, Item } from './types';

export interface PassportPlace {
  city: string;
  hue: number;
  firstDate: string;
  nights: number;
  trips: number;
}

export interface PassportCountry {
  country: string;
  firstDate: string;
  places: PassportPlace[];
}

export interface PassportCollection {
  countries: PassportCountry[];
  totals: { countries: number; places: number; nights: number; trips: number };
}

export interface PassportTripInput {
  days: readonly Day[];
  items: readonly Item[];
}

const ELSEWHERE = 'Other places';

export function collectPassport(trips: readonly PassportTripInput[], todayISO: string): PassportCollection {
  const byCountry = new Map<string, Map<string, PassportPlace>>();
  let tripsCounted = 0;
  let nights = 0;
  for (const t of trips) {
    const cards: Postcard[] = postcardsFor(t.days, t.items).filter((p) => p.firstDate <= todayISO);
    if (cards.length === 0) continue;
    tripsCounted++;
    for (const c of cards) {
      nights += c.nights;
      const country = c.country ?? ELSEWHERE;
      const places = byCountry.get(country) ?? new Map<string, PassportPlace>();
      byCountry.set(country, places);
      const key = c.city.trim().toLowerCase();
      const have = places.get(key);
      if (have) {
        have.nights += c.nights;
        have.trips += 1;
        if (c.firstDate < have.firstDate) have.firstDate = c.firstDate;
      } else {
        places.set(key, { city: c.city, hue: c.hue, firstDate: c.firstDate, nights: c.nights, trips: 1 });
      }
    }
  }
  const countries: PassportCountry[] = [...byCountry.entries()].map(([country, m]) => {
    const places = [...m.values()].sort((a, b) => a.firstDate.localeCompare(b.firstDate) || a.city.localeCompare(b.city));
    return { country, firstDate: places[0].firstDate, places };
  });
  countries.sort((a, b) => {
    if (a.country === ELSEWHERE) return 1;
    if (b.country === ELSEWHERE) return -1;
    return a.firstDate.localeCompare(b.firstDate) || a.country.localeCompare(b.country);
  });
  const realCountries = countries.filter((c) => c.country !== ELSEWHERE).length;
  return {
    countries,
    totals: { countries: realCountries, places: countries.reduce((n, c) => n + c.places.length, 0), nights, trips: tripsCounted },
  };
}
