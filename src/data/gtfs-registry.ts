// Registry of cities whose transit agency publishes a free, keyless
// GTFS static feed as a direct zip download. Small on purpose: a city
// belongs here only when the feed URL is a real published one, because
// a wrong URL would read as a broken feature instead of no coverage.
// A city with no entry has no transit legs in the app, and that
// absence is the graceful state, never a guess at schedules.

export interface GtfsFeedSource {
  city: string;
  country: string;
  agency: string;
  feedUrl: string;
  licenseNote: string;
  /** Approximate zip size in MB, for feeds large enough to need a longer download allowance. */
  approxMb?: number;
}

export const GTFS_FEEDS: GtfsFeedSource[] = [
  {
    city: 'New York City',
    country: 'United States',
    agency: 'MTA',
    feedUrl: 'https://rrgtfsfeeds.s3.amazonaws.com/gtfs.zip',
    licenseNote:
      'Published openly by the MTA for reuse; no key or registration required.',
  },
  {
    city: 'Boston',
    country: 'United States',
    agency: 'MBTA',
    feedUrl: 'https://cdn.mbta.com/MBTA_GTFS.zip',
    licenseNote:
      'Published openly by the MBTA for reuse; no key or registration required.',
  },
  {
    city: 'Chicago',
    country: 'United States',
    agency: 'CTA',
    feedUrl: 'https://www.transitchicago.com/downloads/sch_data/google_transit.zip',
    licenseNote:
      'Published openly by the CTA for reuse; no key or registration required.',
  },
  {
    city: 'Amsterdam',
    country: 'Netherlands',
    agency: 'GVB',
    feedUrl:
      'https://replaqmcwynrxclunkck.supabase.co/storage/v1/object/public/transit-feeds/gtfs-amsterdam.zip',
    licenseNote:
      'GVB services only, from an open national timetable extract the project hosts and re-uploads roughly weekly; timetables can lag the live service by days.',
    approxMb: 17,
  },
  {
    city: 'Oslo',
    country: 'Norway',
    agency: 'Ruter',
    feedUrl:
      'https://replaqmcwynrxclunkck.supabase.co/storage/v1/object/public/transit-feeds/gtfs-oslo.zip',
    licenseNote:
      'Ruter regional timetable extract the project hosts and re-uploads roughly weekly; timetables can lag the live service by days.',
    approxMb: 42,
  },
  {
    city: 'Helsinki',
    country: 'Finland',
    agency: 'HSL',
    feedUrl: 'https://infopalvelut.storage.hsldev.com/gtfs/hsl.zip',
    licenseNote:
      'HSL open data under Creative Commons BY 4.0; no key or registration required.',
    approxMb: 88,
  },
];

/**
 * The feed source for a catalog city name, matched case insensitively,
 * or null when the city has no openly published feed in the registry.
 */
export function gtfsFeedForCity(city: string): GtfsFeedSource | null {
  const wanted = city.trim().toLowerCase();
  if (wanted === '') return null;
  for (const entry of GTFS_FEEDS) {
    if (entry.city.toLowerCase() === wanted) return entry;
  }
  return null;
}
