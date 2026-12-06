// The one place that lists live transit feeds. Every entry is an open
// GTFS Realtime feed that needs no account and no key (checked when it was
// added; nothing paid, nothing that asks to register). A city with no entry
// simply has no live line: the app falls back to the scheduled one and says
// so. To add a city, add one entry here and nothing else.
//
// `web` says whether a browser may read the feed directly (the server sends
// an open cross-origin header). When false the feed is read only in the
// native app, which is not bound by that rule; on the web the app shows the
// scheduled line instead of failing.

export interface LiveFeedSource {
  /** Catalog city name, as the static registry and the itinerary spell it. */
  city: string;
  country: string;
  agency: string;
  tripUpdatesUrl: string;
  alertsUrl: string | null;
  web: boolean;
  /** Extra request headers some open feeds ask for to identify the client. */
  headers?: Record<string, string>;
  licenseNote: string;
}

export const LIVE_FEEDS: LiveFeedSource[] = [
  {
    city: 'Boston',
    country: 'United States',
    agency: 'MBTA',
    tripUpdatesUrl: 'https://cdn.mbta.com/realtime/TripUpdates.pb',
    alertsUrl: 'https://cdn.mbta.com/realtime/Alerts.pb',
    web: false,
    licenseNote: 'Published openly by the MBTA; no key or registration required.',
  },
  {
    city: 'New York City',
    country: 'United States',
    agency: 'MTA subway',
    tripUpdatesUrl: 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs',
    alertsUrl: null,
    web: true,
    licenseNote: 'Published openly by the MTA; no key or registration required.',
  },
  {
    city: 'Helsinki',
    country: 'Finland',
    agency: 'HSL',
    tripUpdatesUrl: 'https://realtime.hsl.fi/realtime/trip-updates/v2/hsl',
    alertsUrl: null,
    web: false,
    licenseNote: 'Open data from HSL under a Creative Commons licence; no key required.',
  },
  {
    city: 'Amsterdam',
    country: 'Netherlands',
    agency: 'OVapi (Dutch public transport)',
    tripUpdatesUrl: 'https://gtfs.ovapi.nl/nl/tripUpdates.pb',
    alertsUrl: null,
    web: false,
    licenseNote: 'Open data from the Dutch transport operators via OVapi; no key required.',
  },
  {
    city: 'Oslo',
    country: 'Norway',
    agency: 'Entur',
    tripUpdatesUrl: 'https://api.entur.io/realtime/v1/gtfs-rt/trip-updates',
    alertsUrl: 'https://api.entur.io/realtime/v1/gtfs-rt/alerts',
    // Its client header makes a browser send a preflight we have not seen
    // answered, so the web build leaves it to the native app.
    web: false,
    headers: { 'ET-Client-Name': 'improv-itinerary' },
    licenseNote: 'Open data from Entur under the Norwegian Licence for Open Government Data; no key required.',
  },
];

export function liveFeedForCity(city: string): LiveFeedSource | null {
  const wanted = city.trim().toLowerCase();
  if (!wanted) return null;
  return LIVE_FEEDS.find((f) => f.city.toLowerCase() === wanted) ?? null;
}
