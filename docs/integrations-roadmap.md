# Integrations and connectors: what is done, what is not (Dec 6, 2026)

Read from the code, not from memory. "Seam" means the app calls an owned
interface and nothing real sits behind it yet. Nothing below needs a rebuild of
core logic; each item is a provider, an endpoint or a native plugin.

## Built and working in the web build (free, no keys)
Open-Meteo forecast (`services/weather.ts`), Nager.Date public holidays,
OSM/Overpass and Wikidata place facts (`place-enrichment.ts`), OSRM driving time
and OSM tiles (development only, see launch-readiness item 4), GTFS transit
feeds for registered cities, calendar feed import (ICS link, `calendar-sync.ts`),
`.eml` and `.pkpass` import, Wikimedia Commons photo links (`commons-photos.ts`),
Openverse photos, ICS export, the family link (no backend).

## Built behind a seam, nothing behind it yet
| Item | Seam | What it needs |
|---|---|---|
| Live flight status | `services/flight-status.ts`, `VITE_FLIGHT_STATUS_URL` | A provider endpoint (Orion). Only flight number and date leave the device. |
| Production tiles and routing | `VITE_TILE_URL`, `VITE_OSRM_URL` | Paid or self hosted providers; the public servers forbid app scale traffic. |
| Cross device sync and shared trips | `supabase-store.ts` (draft), `supabase/schema.sql` | Apply the schema to staging, wire leg 2. Also unlocks live location for family links and revocable links. |
| Push notifications to companions | `services/push-share.ts` | Backend outbox plus APNs/FCM keys. |
| Forwarded booking emails | `docs/inbound-email.md` | Inbound mail provider and an edge function. Not built. |
| Cloud parsing tier | `supabase/functions` draft | Deploy and a privacy line. |
| On device AI parse | `services/ondevice-ai.ts` | The native plugins (Apple Foundation Models, Gemini Nano). Android/iOS code is not written. |
| Photo library scan | `services/media-library.ts` | A native `TripMediaLibrary` plugin. |
| Native share inbox | `services/share-inbox.ts` | The share extension (iOS) and intent handler (Android). |
| Home screen widget and watch | `widget-bridge`, `watch-bridge.ts`, `docs/watch-companion.md` | All native code. None exists. |
| Wallet passes out (add to Apple/Google Wallet) | not started | Signing certificates and a pass server. Import of `.pkpass` exists. |
| Live exchange rates on web | `ecb-rates.ts` | The ECB files send no CORS headers: needs an edge function proxy. Works in the native build. |

## Not started
- **Booking and affiliate connectors** (Booking.com, Expedia, Tripadvisor, Viator, GetYourGuide): hotel and activity search and deep links. `docs/monetisation-evaluation.md` recommends not for launch (terms unverified). Without affiliate terms, plain outbound search links are the only safe option.
- **Ride and transit estimates** (Uber, Lyft, local taxi apps): a cost and time line for "airport to hotel". Needs each provider's API terms; deep links are free.
- **Gmail and Outlook inbox read**: pull confirmations straight from a mailbox. Needs OAuth and a privacy review; the traveler's own AI plus the JSON import is the current path and keeps mail off our servers.
- **Banks and card feeds** for the Money tab: out of scope for launch.
- **Disruption feeds** (strikes, airport closures), **visa and entry rule APIs** (the Essentials rules are authored, not live), **currency cards**, **eSIM sellers**, **travel insurance quotes**.
- **Remote crash reporting**: owner decision, needs a privacy line.
- **Accounts for family viewers**: deliberately none. The family link needs no account.

## Suggested order after launch
1. Sync and the backend (unlocks sharing, push, live family location).
2. Flight status provider (the seam is ready, small).
3. Production tiles/routing.
4. Inbound email (high delight, medium cost).
5. Native plugins: share inbox, photo library, widget, watch.
6. Affiliate/booking links, after terms are read.
