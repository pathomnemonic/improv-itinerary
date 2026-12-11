# Store listing and review notes (draft, Dec 5, 2026)

## Name and subtitle

Improv Itinerary. Subtitle (30 chars): "Trips that bend, not break".

## Short description (Play, 80)

A trip planner that keeps working offline and reworks your day when plans shift.

## Full description

Improv Itinerary keeps your whole trip in one calm place: flights, stays and
plans on a single timeline in each place's own time zone, with the gaps left
honest. When a flight slips or the weather turns, it shows you the reworked
day before anything moves. Bookings never move.

- Plan your way: paste a confirmation, build a day by hand, or bring a plan you
  already have. Use your own AI with our prompt for the most accurate import.
- Journey view and a map that fits the day, with the route in view.
- A bench of ideas for when a slot opens up, ranked by the day's forecast and how full the day already is.
- Checks with deadlines, a packing list, and an offline guide for money, SIM,
  health and safety in 25 countries, with your own AI filling in the rest.
- Works fully offline. Your trips stay on your device unless you turn sync on.
- A documents vault with encryption at rest and a biometric gate.
- Share a clean view of your trip without booking references.
- Five colour schemes, from warm paper to true black.

## Keywords (Apple, 100)

itinerary,trip planner,travel,offline,flights,journey,packing,bookings,vacation

## Apple review notes

- No account is needed to use the app. Sync and sign in are optional.
- A demo trip is available from Home so the reviewer can see every screen.
- The app is a web app in a Capacitor shell with native notifications,
  location (only to suggest nearby places and compute leave by times), screen
  wake lock, haptics, biometric unlock of the documents vault, and Home screen
  widgets. It works fully offline, which is the reason for the architecture.
- Account deletion: Settings, Your data.

## Privacy label answers (confirm against the final build)

| Question | Answer |
|---|---|
| Data used to track you | None |
| Contact info (email) | Collected only when the traveler signs in; linked to the account; app functionality |
| User content (trips, notes, photos) | Trips sync only if sync is on; documents and photos never leave the device |
| Identifiers | User id when signed in; no advertising id |
| Usage data, diagnostics | None collected automatically. Error log stays on the device; sent only when the traveler attaches it to feedback |
| Location | Approximate/precise location used on device only; coordinates of places (not the device position) go to the map, routing and weather services |
| Purchases | Pro subscription (monthly and yearly) bought through Apple or Google. Purchase history is collected: a transaction id or purchase token plus the account id goes to our server to confirm and record the entitlement; linked to the account; app functionality; not used for tracking |

Replan with AI (the cloud helper, off until the server keys are live): sends the times, lengths and place names of one day to our server and on to Google or Groq when the traveler taps Replan with AI. Declare it as user content (other user content), not linked to identity beyond the account, app functionality, not tracking.

Third party services contacted on use are listed in `public/privacy.html`.

## Google Play data safety

Same answers as above. Purchases: declare Purchase history under Financial info (Pro subscription, confirmed with Google Play). Data is encrypted in transit; users can request
deletion (in app, Settings, Your data). Data is not shared with third parties
for advertising.

## Assets to produce (needs a device)

Screenshots at 6.7 inch and 6.1 inch iPhone, a 12.9 inch iPad if tablets are
supported, and Android phone; use the seeded Lisbon trip, Lagoon and Sand.
Icons exist in `public/` (`icon-1024.png`).
