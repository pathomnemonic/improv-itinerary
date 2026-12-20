# Navigation audit, Package 6

Audit of every route in the dispatch chain of src/ui/app.ts render(), lines
1610 to 1835 and the continuation through the trip sub-routes. Each route is
listed in chain order with the screen it renders and whether it resolves.

The chain ends in a fallback `else` that renders Home. No unknown or unmatched hash can dead-end.

| # | Route pattern | Screen | Resolves |
|---|---|---|---|
| 1 | `#/welcome` | Onboarding walkthrough | Yes |
| 2 | `#/` (empty hash, fresh install, no trips) | Onboarding walkthrough | Yes |
| 3 | `#/` (empty hash, has trips) | Home (trip list) | Yes |
| 4 | `#/f/<payload>` | Family link viewer (standalone, no account needed) | Yes |
| 5 | `#/l/<payload>` | Location link viewer (standalone, no account needed) | Yes |
| 6 | `#/trip/:id/go/:stopId` | Navigate screen (directions to a stop) | Yes |
| 7 | `#/trip/:id/arrive` | Arrival mode card stack | Yes |
| 8 | `#/trip/:id/family` | Family builder | Yes |
| 9 | `#/traveler` | Traveler avatar picker (first run) | Yes |
| 10 | `#/glance` | Glance widget preview | Yes |
| 11 | `#/start` | Startup / new trip entry | Yes |
| 12 | `#/build` | Step-by-step trip builder | Yes |
| 13 | `#/settings` | Settings | Yes |
| 14 | `#/d/<snapshotId>` | Day snapshot viewer (shared day) | Yes |
| 15 | `#/share/<shareId>` | Shared trip viewer | Yes |
| 16 | `#/share-target` | Share target (OS share sheet receiver) | Yes |
| 17 | `#/trip/:id/today` | Today screen | Yes |
| 18 | `#/trip/:id/checks` | Checks and deadlines | Yes |
| 19 | `#/trip/:id/vault` | Documents vault | Yes |
| 20 | `#/trip/:id/wallet` | Wallet (ticket passes) | Yes |
| 21 | `#/trip/:id/wallet/:ticketId` | Wallet with a specific ticket | Yes |
| 22 | `#/trip/:id/postcards` | Postcards | Yes |
| 23 | `#/trip/:id/book` | Trip book | Yes |
| 24 | `#/trip/:id/wrapped` | Wrapped / year recap | Yes |
| 25 | `#/trip/:id/readiness/:family` | Readiness by family | Yes |
| 26 | `#/trip/:id/essentials` | Essentials (country guides) | Yes |
| 27 | `#/trip/:id/essentials/:country` | Essentials for a specific country | Yes |
| 28 | `#/trip/:id/exports` | Exports and print editions | Yes |
| 29 | `#/trip/:id/money` | Money chart | Yes |
| 30 | `#/trip/:id/album` | Album | Yes |
| 31 | `#/trip/:id/trails` | Trails | Yes |
| 32 | `#/trip/:id/learn` | Learn | Yes |
| 33 | `#/trip/:id/highlights` | Highlights | Yes |
| 34 | `#/trip/:id/discover` | Discover (backup ideas) | Yes |
| 35 | `#/trip/:id/packing` | Packing list | Yes |
| 36 | `#/trip/:id/import` | Add / import items | Yes |
| 37 | `#/trip/:id/guide` | Guide notes | Yes |
| 38 | `#/trip/:id/kit` | Kit | Yes |
| 39 | `#/trip/:id/trip` | Trip hub | Yes |
| 40 | `#/trip/:id/ticket/:ticketId` | Single ticket viewer | Yes |
| 41 | `#/trip/:id` (no sub-route) | Trip itinerary (main trip view) | Yes |
| 42 | Fallback (any unmatched hash) | Home | Yes |

Dead ends found: none. Every route dispatches to a render method that
produces a screen. The fallback renders Home for any unrecognized path.

No src/ui/app.ts change is required by this audit.
