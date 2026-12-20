# App Review cover note, Improv Itinerary resubmission

This note addresses the two rejection citations from the review of build 6
(submitted Dec 4, 2026, rejected with Unresolved Issues).

## Guideline 2.1, Performance, App Completeness

The reviewer's two questions:

1. Are accounts restricted or pre-approved? No. Accounts are open to anyone
   with an email address. Sign-in uses an emailed link, an email and password,
   or Sign in with Apple or Google. No approval, invitation, or organization
   membership is needed. An account is optional: the app works fully offline
   with no sign-in at all.

2. Is the app built for a specific business or organization? No. Improv
   Itinerary is a general consumer travel planner for anyone planning a trip.

What the reviewer sees on this build:

- On a fresh install the onboarding screen offers "Look around with a sample
  trip". Tapping it loads a populated Lisbon demo trip and walks the tabs
  with a guided pointer on each. The demo trip contains flights, hotels, day
  plans, ideas, checks, and a packing list, so every screen is populated.
- A demo account with an active Pro subscription is to be supplied by the
  owner in the App Review information fields in App Store Connect. NOT
  VERIFIED.
- Every navigation route in the app resolves to a screen. The routing chain
  ends in a fallback that renders Home; no route dead-ends. A full route audit
  is in docs/navigation-audit.md in the repo.
- Since build 6, Packages 1 through 5 have landed. Package 1 built the
  in-app purchase flow. Package 2 added the account profile. Package 3 added
  the day view. Package 4 added the real columns schema. Package 5 added the
  readiness layer. The reviewer now lands on a populated app with working
  screens behind every tappable element.
- No placeholder, stub, "coming soon", or "not implemented" feature state
  exists anywhere in the shipped source. No TODO or FIXME text ships.

## Guideline 3.1.1, In-App Purchase

The app contains no links, buttons, or marketing content directing users to
purchase a subscription on a website. A full search of the shipped source
finds zero occurrences of any Stripe checkout URL, ko-fi.com, or any other
external purchase path. The only "checkout" matches in the source are stay
check-out dates.

Improv Pro is sold only through Apple In-App Purchase. The two subscription
products are to be created by the owner in the "Improv Pro" subscription
group in App Store Connect (NOT VERIFIED):

- com.improvitinerary.app.pro.monthly (monthly)
- com.improvitinerary.app.pro.annual (annual)

The purchase flow: the upgrade card is reachable from Settings and at the
Pro-gated feature boundary. It shows the price, the period, and a purchase
button for each product. The restore purchases button is always visible on
the card, whether the traveler has Pro or not (App Review requirement). The
card carries the auto-renew disclosure text: payment is charged to the Apple
ID account at confirmation; the subscription renews unless cancelled at least
24 hours before the end of the current period; manage in device Settings.

On the web build the card says subscriptions are available on the iOS app and
shows no purchase button and no external link.

Pro gates exactly one feature: cloud reading (tier 3 cloud parsing of pasted
confirmations). The client side is wired so that a Pro traveler's pasted
confirmation that the on-device tiers cannot read invokes the parse-document
edge function on the server. If the server side is not yet configured the
attempt returns no result and nothing is lost. The server side deployment
state of that edge function and its model key configuration are owner side
steps, NOT VERIFIED from the repo. Trips, sync, and everything local are
ungated.

The following items depend on the owner and are pending:

- App Store Connect: create the two subscription products in the "Improv Pro"
  group. NOT VERIFIED.
- App Store Connect: supply the demo account with an active Pro subscription
  in the review information. NOT VERIFIED.
- Supabase: deploy the improv-iap-verify edge function and set its secrets
  (APPLE_IAP_ISSUER_ID, APPLE_IAP_KEY_ID, APPLE_IAP_PRIVATE_KEY). NOT
  VERIFIED.
- Supabase: deploy the parse-document edge function and configure its model
  key, or confirm it is already live. NOT VERIFIED.
- App Store Connect: add the Purchases data type to App Privacy. NOT
  VERIFIED.
- TestFlight: supply the beta review contact phone and fill the test
  information. NOT VERIFIED.
- Device: run the full manual walkthrough of every screen, the two-device
  sandbox IAP purchase and restore pass, and the owner's sign-off. NOT
  VERIFIED.
