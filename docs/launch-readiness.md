# Launch readiness (Dec 5, 2026)

Shared status between the review agent (Claude) and Orion. Update the table
and the log below when something changes, so both sides read the same state.
Owner: the app owner. Branch: `claude/amazing-brown-tkzqui`.

## Corrections to the first assessment

The first readiness answer (Dec 4) said these were missing. They exist; the
real gap is stated instead.

| Claimed missing | What exists | Real remaining gap |
|---|---|---|
| Vault encryption | AES-GCM at rest, non extractable key, biometric session gate (`services/vault-crypto.ts`, `vault-lock.ts`) | Metadata (names, sizes) is plaintext by design; needs a real device pass |
| Crash and error monitoring | On device error log, export, opt in attach to feedback (`services/error-log.ts`, `feedback.ts`) | Deliberately no remote crash reporting. Owner decision whether to add one (would need a privacy policy line) |
| Onboarding | Four slide first run, replayable (`ui/onboarding.ts`) | None that blocks launch; first trip is created by import or builder, not by onboarding |
| Thin destination content | Safety, emergency and health content for 25 countries (`data/essentials-content.ts`), phrase packs for 22 countries, English-first countries get a plain note | Content is authored, not verified (see its source note). Verify before launch |
| Privacy policy | `public/privacy.html` existed | It was WRONG on two points (see below); fixed in this pass, needs owner review |

Privacy policy errors found and fixed: it said the app makes no network
calls while sync is off (false: tiles, routes, weather, holidays, exchange
rates and place details are fetched on use) and that sign in is email link
only (false: password, Google and Apple exist). A store review or a user
would have caught this. Re-read it before publishing.

## Done in this pass (Claude)

- In app data deletion: Settings, Your data. Erase everything on this device
  (`services/wipe-device.ts`, tested) and, when signed in, delete the account
  data this app keeps (`AuthService.deleteMyAppData`, calls the RPC below).
- `supabase/migrations/2026-12-05-delete-my-app-data.sql`: DRAFT, NOT APPLIED.
- Privacy policy corrected; `public/terms.html` drafted; Terms link in Settings.
- Provider configuration by build variable: `VITE_TILE_URL`,
  `VITE_TILE_ATTRIBUTION`, `VITE_OSRM_URL` (see `.env.example`). Defaults are
  unchanged, so nothing breaks until Orion sets production values.
- Importer hardening: a reply with an example block before the real itinerary
  now picks the right one; `tests/itinerary-json-messy.test.ts` pins 13 messy
  reply shapes (fences, chatter, smart quotes, comments, BOM, truncation).
- Store copy and privacy label answers: `docs/store-listing.md`.

## Division of work (agreed Dec 5)

Orion owns: the backend, repo and scan checks, signed builds, tile and
routing endpoints, crash reporting, the legal pages and the store listing.
Claude owns everything buildable inside the container, and keeps writing to
this file when Orion needs something. The legal pages and the store listing in
this repo are DRAFT INPUTS for Orion, not final.

Correction from Orion: the repo history was purged on Dec 3 and main is one
clean lineage. Verified from the Claude clone: it holds 55 commits, the oldest
dated Dec 3. `scripts/scan-personal.sh --history` still exits nonzero here, but
only on the email tier (fictional addresses in `src/dev/ondevice-cases.ts`,
plus the allowed `trips@improvitinerary.app`) and the reference shaped review
tier (fictional `TEST…` refs); the denylist tier cannot run in this
container (the file is outside the repo). Orion: confirm on your side and, if
you agree they are fictional, allow list them in the scanner with a reason so
the CI job goes green.

## For Orion (needs accounts, devices or the live project)

Ordered. Each item says what done looks like.

1. **Scan checks on the current tree and the CI scan job.** (History is
   already purged, see above.) Done: `scripts/scan-personal.sh` and
   `--history` pass in CI, or every remaining hit is confirmed fictional and
   allow listed in the scanner with a reason. Current hits: dev email samples
   in `src/dev/ondevice-cases.ts` and `TEST…` references in fixtures.
2. **Apply the backend.** Review `supabase/schema.sql` (leg 1 hardened
   schema) and the migrations in `supabase/migrations/`, apply to a STAGING
   project first, run `supabase/tests`, then production. Wire
   `supabase-store.ts` (leg 2 sync) behind the existing toggle. Done: two
   devices converge in the sync conflict drill (`docs/sync-conflict-drill.md`).
3. **Decide account deletion scope** (open question 1). The Supabase project is
   shared across apps. `delete_my_app_data` deletes only this app's data and
   leaves the shared `auth.users` row. Apple's rule is about deleting the
   account; if sign in is shared, either (a) add an edge function that deletes
   the auth user, accepting that it removes their other apps' sign in, or
   (b) give this app its own auth project. Owner call; record it here.
4. **Production map services.** Choose a tile provider and a routing
   host. The public OSM tile server and the public OSRM demo are development
   only (usage policies forbid app scale traffic, and OSRM receives exact stop
   coordinates). Set the three `VITE_` variables in Codemagic. Done: the
   attribution matches the provider's terms; no request to
   `tile.openstreetmap.org` or `router.project-osrm.org` in a production
   build.
5. **Signed builds on real devices.** Codemagic iOS and Android builds,
   TestFlight and Play internal. Test list: notifications (scheduled and
   push), location, screen wake lock in the wallet, PDF open, safe areas,
   View Transitions fallback on iOS 17 and older, backdrop-filter cost, sql.js
   memory on a low end phone, offline start, vault biometric unlock, deep
   link sign in return. Anything that breaks goes back to Claude as a
   concrete repro.
6. **Store submission.** Use `docs/store-listing.md`. Needs: developer
   accounts, screenshots from a real device (Lagoon and Sand), age rating,
   support URL, privacy URL (`privacy.html` hosted), terms URL.
7. **Real AI imports.** Run the import prompt (Settings or Home, Import) in
   ChatGPT, Claude and Gemini on three real trips each, paste the replies,
   and send Claude any reply the importer rejected or mangled.
8. **Content verification.** Cross check emergency numbers and entry rules in
   `data/essentials-content.ts` against official sources for the countries
   you will feature at launch.
9. **Optional.** Remote crash reporting (owner decision; needs a policy
   line), a hosted tile style that is lighter than OSM, flight status provider
   (`departureUtc` fields are ready).

## Schema and backend asks from Claude

Everything Claude shipped is client side except one draft. Nothing here
changes `supabase/schema.sql`.

1. `supabase/migrations/2026-12-05-delete-my-app-data.sql` (draft). Apply to
   staging, then production, after the review notes at its top (cascade check
   on every child table of `daybench.trips`; `trip_members_guard` may refuse a
   direct membership delete, in which case loop `daybench.leave_trip`). The
   client calls `rpc('delete_my_app_data')` on the `daybench` schema and then
   signs out. Until it is applied, the Delete my synced data button reports
   "That did not complete" and changes nothing.
2. No new synced collections. Guide notes (`guideNotes`) are local only by
   design and pinned by `tests/handbook-fields-stay-private.test.ts`, which
   also pins ticket number, paid with and cost ranges out of share links and
   editions. Do not add them to `TABLES` without a deliberate privacy
   decision.
3. The cloud parsing edge function (draft in `supabase/functions`) is
   unchanged; the importer routes JSON to the local reader first, so cloud
   parsing only sees undated plain text.

## Not mine to decide (owner)

- Pricing and the Pro tier boundaries (`services/pro.ts` exists).
- DECIDED (owner, Dec 2026): the support contact in the policy and terms is
  `patho.mnemonic1@gmail.com`. It stays; no change needed in the pages.
  `trips@improvitinerary.app` remains the app's public address.
- Legal review of the policy and terms drafts.

## Log

- Dec 5: first version. Claude finished the in repo items above.
- Dec 5 (later): split agreed with Orion; history purge noted; share and
  export pin for the handbook fields added; ready for Orion to land and build.

## Which AI and which settings (hypothesis, Orion to test) — Dec 5

The import screen now carries this advice (Import hub, "Which AI, and which settings?"). It is a hypothesis from general knowledge, not a measured result. Test it before the store listing repeats it.

Hypothesis: the best results come from (1) the most capable model in each AI app (thinking, extended or pro modes), (2) web search switched on (real links, checked opening hours), (3) a fresh chat with our prompt pasted first and files attached, (4) a paid tier for long replies.

Suggested test, per AI (ChatGPT, Claude, Gemini, at least one other), per setting (fast model, strong model, strong model with web search):
1. Plan mode with the brief filled in (Lisbon and Porto, 7 days), and convert mode with the fictional sample trip plus three fictional confirmation emails.
2. Score each reply: parses first time (yes/no and warnings), complete (`partial` null), links that load and are official (count good, dead, invented), invented references or prices (must be zero), notes kept from the material (spot check ten), times that do not overlap, whether it interviewed instead of replying.
3. Record the result by model and setting in this file, then update the advice text in `src/ui/import-hub.ts` to match the evidence.

No real traveler data in any test; use the fictional samples only.


## Answers from Orion, Dec 5 (recorded)

- `delete_my_app_data` migration reviewed, applied to the live project and verified with a two person round trip: it deletes the caller's own Improv data and leaves the account and everyone else's data untouched. The in app button works against the live backend.
- Scan: the fixed scanner with its allow list is on main and the CI job passes (tree and full history). This branch merged main on Dec 5 and `scripts/scan-personal.sh` reports SCAN CLEAN.
- Privacy, terms and listing drafts are now Orion's.
- Open, with the owner: which contact email the app shows, and how far account deletion should go on the shared project.

## For Orion: Commons photos and the privacy page (Dec 5)

The app can now download place photos the traveler's AI pointed to. This is a network call the privacy page and store privacy answers must mention: when the traveler taps "Download photos", the device contacts `commons.wikimedia.org` and `upload.wikimedia.org` (Wikimedia sees the device's IP address and the file requested; nothing about the trip, the traveler or any account is sent). Photos are stored on the device only and are removed by "Erase this device". No change to the backend or schema. Licences accepted: CC0, public domain, CC BY, CC BY-SA, always shown with the author credit. If the store listing says the app makes no network calls without sync, correct that line.


## Find a photo (Openverse), for Orion's privacy page

On an item card, More, Find a photo asks api.openverse.org for a few Creative Commons photographs (CC0, public domain, CC BY, CC BY-SA only), shows them, and saves the one the traveler taps into the device photo cache with its credit and source link. Only the item title and city leave the device, and only when the traveler taps. Hosts contacted: api.openverse.org, and the image host a candidate lives on (Flickr or Wikimedia). The privacy page should name these beside the Commons line. Code: `src/services/openverse-photos.ts`, `src/ui/photo-finder.ts`.


## Big ideas pass (Dec 2026): what is built, what needs Orion

- Tickets: wallet, full-screen pass, screen wake lock existed. Added screen brightness boost behind `ScreenBrightnessService` (`src/services/capabilities.ts`). Needs the native screen-brightness Capacitor plugin installed in the iOS and Android projects (Orion).
- Booking emails: open a saved `.eml` in the import hub (`src/parse/eml.ts`). A forwarding inbox needs a backend: see `docs/inbound-email.md`.
- Live flight status: provider seam and Today notice (`src/services/flight-status.ts`). Needs an https endpoint (Orion) set as `VITE_FLIGHT_STATUS_URL`; only flight number and date are sent. Privacy page should name the provider.
- Offline maps: the trip's offline pack tiles are now served by the day map before the network (`src/ui/offline-tiles.ts`). Pack download already existed on the Trip hub.
- Group trips and sharing: roles, comments, invites, presence, votes and activity exist in core and services; live collaboration is gated on leg 2 sync (not applied). Companions, local votes and splitting work on the device today.
- Money: split, settle up, FX and budget existed. Restyled the totals; removed the repeated summary.
- Calendar and widgets: ICS export, import and sync, and the glance widget bridge exist; the native widget builds are Orion's.
- Album: found photos now carry their credit and licence in the album.

## Integrations: what is built vs what needs native or backend (Dec 2026)

Built in the web layer and tested: Openverse and Commons photos, gallery review (one time scan per trip, EXIF matching), .pkpass import, .eml import, flight status notice, offline map tiles, screen brightness boost for tickets, share target (bookings, itinerary documents, and place links saved as bench ideas).

Needs Orion:
- Native `TripMediaLibrary` plugin: `requestPermission()`, `list({from, to, limit})`, `read({id})`. The app falls back to a file picker without it.
- Native screen brightness plugin (community ScreenBrightness).
- Flight status endpoint behind `VITE_FLIGHT_STATUS_URL`.
- Native share extension for files and images (the web share target covers text and links only).
- Privacy page: mention Openverse, flight status and the media library scan.

## Found in the Dec 6 sweep (Claude)

Fixed and pushed:
- Travel route page was blank for every real trip. Two causes: it read only items marked shared (every item is private by default and nothing in the UI marks one shared), and the vertical route line used a bounding box gradient, which draws nothing on a zero width path. The page is now the owner's on device view built from the cities bookings name, and the gradient is in user space (page and downloaded SVG).
- Share links opened in another browser or on another phone say "not active" because, with sync off, the link record lives only on the device that made it. The wording now says so and points to Download the text and Print or save as PDF. Real cross device links need leg 2 sync (Orion).
- Wide Today (1440): the journey list was squeezed to half a panel. Fixed.

Open, for Orion:
- ECB exchange rates (`src/services/ecb-rates.ts`): the ECB XML feeds send no CORS headers, so the web build can never fetch live rates (the console shows a CORS block; Money falls back to cached or entered rates and says so). The native build is not affected if the fetch goes through the native HTTP plugin. A small edge function proxy would fix the web build.
- Real device checks: location permission prompt and haptics.

## Dec 6, wide screens
Locate button no longer hides under the side rail; the free-time pill starts at the rail on wide Today. Itinerary at 1440 uses a three-column day-card grid (judged fine; a true two-pane is optional polish). Profile (name, passport, home currency) lives in Settings, device only.

## Family link (Dec 6)
`#/trip/:id/family` builds a link family open with no account: `<app url>#/f/<payload>`. The payload (allowlisted fields only, titles scanned for prices, references, phones, addresses) lives in the URL fragment, so there is no backend and nothing is uploaded. The traveler picks days, kinds, detail level, words to leave out (hide or show "A private plan") and single plans. "Right now" is computed from the plan and the trip city's time zone: planned, not GPS. For Orion: (1) real live location for family needs a backend (leg 2 sync plus a viewer token); the link format has room for a `v:2` that fetches it. (2) A link cannot be revoked; the Trip tab says so. (3) The web build must be hosted at a stable URL, and the Capacitor app should use that URL, not `capacitor://`, as the base for these links (`baseUrl` in the route). (4) Link viewing needs `DecompressionStream` (all current browsers); older ones show the "cannot be opened" page.

## For Orion: Dec 6 additions to check on the hosted build

- **Refresh prompt.** `vite build` now emits `version.json` (a build id) beside the app and bakes the same id in. The app reads it on open, on return to the tab and hourly, and offers a Refresh button when it differs. The host must serve `version.json` with no long cache (`Cache-Control: no-cache`). Native bundles have no hosted file, so no banner shows there.
- **Calendar file.** The Trip tab card downloads an .ics copy. A live subscribe link needs a hosted, signed feed (backend).
- **Money.** Ideas still on the bench no longer count toward the Money totals; done ideas and statement lines still do.
- **Trip tab** is now a one screen tile grid; sections open beneath it.
- **Design audit** counts a marker's stretched `::after` hit area toward the 44px target.

### For Orion: Adjust my day (Dec 6)

- Today now leads with one hero button, "Plans changed? Adjust my day" (`src/ui/adjust-day.ts`, logic in `src/core/adjust-day.ts`). It proposes a revised day for "running late", "done by" and "skip this", shows moves, skips, what stays and why, applies with one tap, and undoes through the unified undo history. Bookings and fixed times never move.
- Deliberate model change: optional `Item.timeFlex` (`fixed`, `movable`, `loose`) and `Item.importance` (`must`, `want`, `nice`). When absent they derive from the item kind. The skip order follows them. They are not in the share or export allowlists. The import JSON accepts `flex` and `matters`; the AI prompt and `docs/import-format.md` document them.
- Choose-one alternatives were audited: picking an option demotes the others to the bench, a swap or undo restores them exactly, and dropped items stay in Backup plans. No change needed.
- Verified in the browser at 390 (also 200% text), 820 and 1440: no horizontal overflow.

## Final pass, Dec 7 (Claude): done, open, blocked

The product is not final. Done means built, tested (5,757 tests, tsc strict clean) and, for UI, looked at in the rendered app. The five palette design audit ends with zero tap target, off scale and overflow leads at phone width; Today's one contrast lead (the transfer mode pill) is fixed.

### Done
- Orion's five calls: edit and add sync kinds, `trip_member_faces`, nullable home currency, ECB through the `ecb-rates` function, bench ranked by the real forecast and day load, Essentials listing says 25 countries.
- Profile rewire, undo and confirmations sync (client side), biometric gate (written), audit fix lists 6, 7, 12, 13.
- Journey time scaled sizing, map strip with card rail, branch fork on day surfaces, Ghost Trails exchange (share with per stop notes, load a friend's route as a display only overlay), Amsterdam and Oslo transit extracts, server share fallback.

### Blocked on Orion (owner, exact action)
| Item | Owner | Action |
| --- | --- | --- |
| Group record sync | Orion | Apply `supabase/migrations/2026-12-07-sync-edit-created-by.sql` and `2026-12-07-sync-group-records.sql` BEFORE landing this branch. Without them the companions, votes and cost splits envelopes error on sync. |
| Exchange rates | Orion | Confirm the `ecb-rates` contract: the client calls it with `?feed=hist` or `?feed=daily` (assumed, not read from the deployed function). |
| Share links | Orion | Confirm the `share` function contract, and decide the token shape: local tokens differ from the 64 hex server tokens. |
| Scan job | Orion | Confirm the fictional email and reference shaped fixtures and allow list them so CI passes. |
| Native paths | Orion | Biometric gate, Google and Apple sign in, watch app need a device build to verify. |

### Open (not built)
- Dragging a stop with live travel time (desktop planner).
- Share page with live items (spec not available; the permission block stays).
- Photographing a paper itinerary; per airport content cards; infographic edition; ticket wallet as a stack of passes; bank connection.
- Expenses stay local only; the bench Ideas deck is still a swap deck on Today.
- Import walkthrough and print edition leftovers.

### Owner's calls
Theme default, post trip phase as mode or linked trip, pricing and Pro boundaries, legal text.
- Dec 7 (night): Orion applied both sync migrations; share tokens now mint as
  64 character hex and resolve through `get_shared_trip`; ECB rates called at
  the bare address. Claude finished the remaining list (see CLAUDE.md, "Built
  Dec 7, night pass"). Final pass: 5,945 tests green, `tsc` clean, axe clean at
  390, 820 and 1440 in five palettes, design audit clean except the capped tab
  bar type at 200 percent text, route sweep with no console errors.

## Notes for Orion (outside the repo)

1. Server `create_share_link` only requires a non-empty token. It could be
   tightened to the same `^[0-9a-f]{64}$` check `get_shared_trip` uses, so a bad
   token fails on create instead of silently never resolving. I did not touch SQL.
2. Device checks that stay open and cannot be run here: biometric vault gate,
   native Google and Apple sign in, the watch app, wake lock, notifications.
3. Optional native work: a `PhotoTextReader` implementation (iOS Vision or
   Android ML Kit text) so "Photo of a paper itinerary" works outside Chromium.
4. Airport cards, seasonal notes, money customs and the other authored data are
   written from general knowledge in Dec 2026: sources, not verifications.
5. Old hyphenated share links resolve only on the device that made them.
   Re-share once to get a link that works everywhere.
6. The web build of ECB rates has no 90 day history; past dates fall back to the
   earliest table day.

## Dec 8 touch and ecosystem pass

Built and browser checked at phone width: time scrubber, long press peek (right click, touch hold, Move to another day), day drop. Built, unit tested, not yet device checked: shake to undo (Android and desktop only; iOS asks for motion access, so it is off there until a deliberate prompt is added), pinch zoom, pull down, point me to my stay (needs a compass), speak and scan in the capture sheet (Chromium based browsers and Android), contacts picker, nearby backup share.

Notes for Orion (outside the repo):
- Native halves of widgets, Live Activity, actionable notifications, watch taps and Siri or Assistant are in `docs/native/ecosystem-specs.md`.
- Join in person by QR is built with an in repo encoder (no dependency). Please scan one from a second phone.
- iOS shake to undo needs a motion permission prompt; decide where it should appear.

## Dec 11 go live verdict (sign off with conditions)

Account deletion is decided: siloed per app (see `docs/account-deletion.md`). Backend verified live by Orion: `close_app_membership`, `app_memberships`, `delete-account` v3 (source byte identical to the branch). Emergency numbers for 25 countries verified against official sources. 3.1.1 sweep: no purchase link or copy in the tree.

Conditions before sign off:
1. Pro decision (the owner's): resubmit with Pro unsold (hide the Pro lock section in Settings, no Pro copy) or build an in app purchase flow first. The build has no purchase path; a locked feature that cannot be bought invites the same rejection.
2. Deletion device pass on a physical iPhone: deleted with Apple revoke, kept for another app, kept because Apple revoke was not possible.

Not blocking: replan helper default (the owner's call), store privacy wording (the helper is not active yet), Play closed test testers, TestFlight phone number.

### Dec 11 rulings (the owner)
- The replan helper stays on by default for everyone (`cloudReplan: true`, unchanged). The privacy text still says it is not active yet until the server keys are live.
- Pro is a separate choice people can make later and is not sold in this build. The Pro section in Settings is hidden completely (no lock, no Pro copy, no sign in nudge) until a Pro purchase is confirmed for that person (`pro.active`). Condition 1 is therefore met by resubmitting with Pro unsold; the in app purchase flow stays a later, native piece.
- Remaining before sign off: the deletion device pass (condition 2).

### Dec 11 ruling: Pro is built, not hidden (the owner)
Supersedes the "hide Pro" ruling above. Pro is visible and buyable with a full in app purchase flow: the Pro card in Settings (paywall, store prices, restore, manage, renewal terms), `@capgo/native-purchases` behind `PurchaseService`, the `verify-purchase` edge function (asks Apple or Google directly, binds the purchase to the account), `daybench.pro_record_purchase` (migration `2026-12-11-pro-purchases.sql`, not applied until Orion applies it), a server side Pro check in `parse-document`, and re-checks on launch, sign in and resume. Everything Orion must create (store products, keys, secrets, migration, deploys) and the device test checklist are in `docs/pro-purchases.md`. Pro must not go on sale until `parse-document` is deployed with its key and `verify-purchase` is deployed with the store secrets.
