// Home country: the one place a traveler does not need foreign-trip help. A trip whose every
// destination is at home (a road trip to Arkansas, a weekend in Chicago) gets no phrase packs, no
// entry forms, no passport and adapter packing. Pure apart from one module level value that the app
// sets at start (like the energy scale), so every surface agrees. With no home set nothing is hidden:
// an unknown home never removes content.

import { canonicalCountry, countryForPlace } from '../data/gazetteer';
import type { Trip } from './types';

let home: string | null = null;

export function getHomeCountry(): string | null {
  return home;
}

export function setHomeCountry(country: string | null): void {
  home = country ? (canonicalCountry(country) ?? null) : null;
}

/** A best guess from a locale tag such as "en-US", or null. Only the region part is read. */
export function homeFromLocale(tag: string | null | undefined): string | null {
  const region = /[-_]([A-Za-z]{2})\b/.exec(tag ?? '')?.[1]?.toUpperCase();
  if (!region) return null;
  const names: Record<string, string> = {
    US: 'United States', CA: 'Canada', GB: 'United Kingdom', AU: 'Australia', NZ: 'New Zealand', IE: 'Ireland',
    DE: 'Germany', FR: 'France', ES: 'Spain', IT: 'Italy', PT: 'Portugal', NL: 'Netherlands', MX: 'Mexico',
    BR: 'Brazil', IN: 'India', JP: 'Japan', ZA: 'South Africa', SG: 'Singapore',
  };
  const name = names[region];
  return name ? (canonicalCountry(name) ?? null) : null;
}

export function isHomePlace(place: string): boolean {
  if (!home) return false;
  const c = countryForPlace(place) ?? canonicalCountry(place);
  return c !== null && c !== undefined && c === home;
}

/** True when the trip has destinations and every one is at home. Unknown places keep it international. */
export function isDomesticTrip(trip: Pick<Trip, 'destinations'>): boolean {
  if (!home || trip.destinations.length === 0) return false;
  return trip.destinations.every(isHomePlace);
}

/** Packing labels for a trip at home: no passport or adapter, a photo ID instead. */
export function domesticPackingLabels(labels: readonly string[]): string[] {
  return labels
    .filter((l) => l !== 'Travel adapter')
    .map((l) => (l === 'Passport and travel documents' ? 'Photo ID and wallet' : l));
}

const HOME_KEY = 'improv-itinerary.home-country';

/** Read the saved home country, else guess from the device language. Called once at app start. */
export function loadHome(): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    const saved = store?.getItem(HOME_KEY);
    if (saved !== null && saved !== undefined) {
      // An empty string means the traveler chose "not set": hide nothing.
      setHomeCountry(saved === '' ? null : saved);
      return;
    }
  } catch {
    // Fall through to the locale guess.
  }
  const lang = (globalThis as { navigator?: { language?: string } }).navigator?.language;
  setHomeCountry(homeFromLocale(lang));
}

export function saveHome(country: string | null): void {
  setHomeCountry(country);
  try {
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(HOME_KEY, country ?? '');
  } catch {
    // Kept for this session only.
  }
}
