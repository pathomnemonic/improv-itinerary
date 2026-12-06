# Monetisation: affiliate links (TripAdvisor and similar), evaluation

Status: evaluation only, nothing built. The owner decides. Written Dec 6, 2026.
Program terms, commission rates and approval rules below are NOT verified; check
the provider's current partner terms before relying on any of it.

## The idea

When the app shows a place, hotel or tour (Explore, Saved ideas, the Info tiles),
offer a link to the provider's page that carries the app's affiliate id. A
booking made after the tap pays the app a commission. The traveler pays nothing
extra.

## What fits the product

- The app already has outbound tiles (Directions, Tickets, Website). An affiliate
  link is one more outbound link, no new screen.
- Value to the traveler is real when it is a booking they were going to make.

## What fights the product

1. Privacy posture: the app is local first and says nothing leaves the device.
   An affiliate link is an outbound request that can carry an id and a referrer.
   It must carry no trip data, no dates, no names, nothing but the place's own
   public page. Never build links from private notes.
2. Trust: a ranked list that earns money from what ranks first is a conflict of
   interest. Ranking (`src/core/idea-suggest.ts`, the AI rank) must never depend
   on whether an affiliate link exists.
3. Disclosure: affiliate links must be labelled where they appear ("We may earn a
   commission"). Local rules (for example FTC guidance in the US, the UK ASA,
   EU consumer rules) require it.
4. Program fit: affiliate programs usually require an approved publisher account
   and may restrict app and offline use or link caching. The app stores place
   data offline, so cached links could go stale or break terms.
5. Store review: Apple and Google both scrutinise apps that open third party
   booking flows; in app purchase rules do not cover travel bookings, but the
   listing must describe the links honestly.

## Recommendation

Do not build it for launch. If the owner wants it later:

- Off by default, one setting: "Support the app: use partner links".
- Links only on place and hotel pages, labelled, opening the system browser.
- No personal data in the URL; a fixed partner id only.
- No effect on any ranking, ordering or the AI prompt.
- Add to `docs/surface-checklist.md` (Info tiles) and the privacy copy if built.

Alternatives with less friction: a one time paid unlock for export editions or
Wrapped sharing, or a tip jar. Neither touches the privacy story.
