# Store listing and review notes (revised for resubmission, Package 6)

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
- A bench of ideas for when a slot opens up, ranked by the day's forecast and
  how full the day already is.
- Checks with deadlines, a packing list, and an offline guide for money, SIM,
  health and safety in 25 countries, with your own AI filling in the rest.
- Works fully offline. Your trips stay on your device unless you turn sync on.
- A documents vault with encryption at rest and a biometric gate.
- Share a clean view of your trip without booking references.
- Six named colour schemes plus auto, from warm paper to true black.
- Improv Pro unlocks cloud reading: when neither the built-in rules nor an
  on-device model can read a pasted confirmation, cloud reading sends just that
  text to a cloud model to try again. The client is wired; if the server side
  is not yet configured the attempt returns no result. Pro is available as a
  monthly or annual subscription through the App Store.

## Keywords (Apple, 100)

itinerary,trip planner,travel,offline,flights,journey,packing,bookings,vacation

## Apple review notes

- No account is needed to use the app. Accounts are open to anyone with an
  email address. They are not restricted, not pre-approved, and not limited
  to any organization. The app is a general consumer travel planner, not built for a specific business or organization.
- Sync and sign in are optional. The app works fully offline with no account.
- A demo trip is available from Home so the reviewer can see every screen
  without creating an account. On a fresh install the onboarding offers
  "Look around with a sample trip", which loads a populated Lisbon demo trip
  and walks the tabs. Alternatively, from the Home screen's empty state,
  the same button is available.
- A demo account with an active Pro subscription is to be supplied by the
  owner in the App Review information fields in App Store Connect (NOT
  VERIFIED, owner side).
- Improv Pro is the app's one subscription offering. It unlocks cloud reading
  of pasted confirmations. It is sold only through Apple In-App Purchase, with
  two products in the "Improv Pro" subscription group:
  com.improvitinerary.app.pro.monthly and
  com.improvitinerary.app.pro.annual.
  These products are to be created by the owner in App Store Connect (NOT
  VERIFIED, owner side).
  No external purchase links or website subscription paths exist in the app.
- Restore purchases is available on the upgrade card and is always visible
  when the card is shown, whether the traveler is signed in or not.
- The app is a web app in a Capacitor shell with native notifications,
  location (only to suggest nearby places and compute leave-by times), screen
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
| Purchases | Subscription status (active, plan, expiry) linked to the account for entitlement; collected through Apple In-App Purchase; app functionality |

Third party services contacted on use are listed in `public/privacy.html`.

## Google Play data safety

Same answers as above. Data is encrypted in transit; users can request
deletion (in app, Settings, Your data). Data is not shared with third parties
for advertising.

## Assets to produce (needs a device)

Screenshots at 6.7 inch and 6.1 inch iPhone, a 12.9 inch iPad if tablets are
supported, and Android phone; use the seeded Lisbon trip, Lagoon and Sand.
Icons exist in `public/` (`icon-1024.png`).
