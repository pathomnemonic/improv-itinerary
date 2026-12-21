# Mobile native interaction audit: response (Dec 21, 2026)

Response to `docs/mobile-native-audit-2026-12-20.md`. Only the items marked CLAUDE are covered here; the PANEL BUILDABLE items belong to the fleet and are untouched.

## Done and pushed (web layer, checked in Chromium at phone width)

| Id | What changed | How it was checked |
| --- | --- | --- |
| A8 | Re-tapping the active tab goes back to the top (smooth unless reduced motion). | Scrolled to 500, tapped the active tab, landed at 0. |
| D4 | Each history entry remembers its scroll; going back lands where you left, a fresh navigation starts at the top. | Scrolled to 700 on Plan, opened Wallet, Back restored 700; tab navigation landed at 0. |
| C9 | Exchange rate fields (rates, home currency, card fee) save on change; focus survives the re-render. The Save button stays. | Typed a home currency and a fee, Tab: both saved, focus moved to the next field. |
| C3 | The stop editor always offers a start time; for an untimed stop it is labelled optional, and keeps the stop's own length. | Source test only; the seeded sample has no untimed stop visible in the editor, so a hand check on a real untimed stop is still owed. |
| A9 | Touch and pen swipes anywhere on the Today body move a day. Maps, rails, swipe rows, the scrubber, sliders and controls keep their own drag; a mouse still swipes only from the header (a drag elsewhere selects text). | A pointer swipe on a body paragraph previewed the next day. |
| D3 | Tab changes already slid by direction; a day peek and Back to today now slide the same way through the same view transition. | Source test plus full suite; the slide itself needs eyes on a device. |

## Open, and why

- A5 (pull to refresh): Today's pull already opens Adjust my day. Giving it a second meaning needs an owner decision on which pull wins; not started.
- A3, A4 (reorder and touch retime): reorder drag and retime drag exist; arbitration on touch is a design call tied to the fleet's long press peek on Journey cards. Held until that lands, then one arbitration pass.
- B1, B6, B7, B9 (editor and import review as sheets or screens, Settings groups, action sheets): these restructure flows the fleet's sheet work also touches. Held to avoid two people editing the same handlers; will follow once their sheets are on main.
- C4, C5, E4 (Keyboard, photo picker, status bar and splash plugins), E2, E3, E5, E6, E11, E12, E13: native or device work. Handing to Orion with the audit's own wording as the spec; E5 (`viewport-fit=cover`) needs the device pass before it is switched on.

## Housekeeping noted

The stale tab-count comment and the dead `item-more` handler are swept (Dec 21). `planOverflowId` stays: the drop-confirm flow still uses it.

# Feature completeness audit: response (Dec 21, 2026)

Response to `docs/feature-completeness-audit-2026-12-20.md`, CLAUDE rows only. The PANEL BUILDABLE rows are the fleet's and are untouched.

## Corrections to the audit

- **Row 20 (structured coverage) is partly stale.** Tier 1 does store trains, events and ground transport: `applyParsedBooking` (`src/parse/apply.ts`) saves a `train` as a transport booking with service number, stations, coach and seat; `parseTransports` stores ferries, coaches, taxis, transfers and vehicle hire (mode `hire`, label, pickup and drop-off places); the `train-not-saved` review flag is defined but nothing raises it any more (`tests/parse-flags-fixes.test.ts` asserts it is absent). What is genuinely missing is narrower: a cruise has no structured fields (cabin, ship, embark and disembark ports), and a restaurant reservation has no party size. Both would be a deliberate `types.ts` change; I have not made it. Say if you want it, and I will do it once with parser, editor, allowlist and tests.
- **Row 69 (live flight status).** The client and function are built, `VITE_FLIGHT_STATUS_URL` is already set in both Codemagic workflows, and the app shows nothing on "unknown" by design. What blocks it is `AEROAPI_API_KEY` on the `flight-status` function, which is Orion's and the owner's. I did find and fix a real client bug on the way: carrier codes with a digit (B6, U2, 9W, 3K) were not stripped from the flight number, so the function rejected the query and those flights could never show a status. Tested in `tests/flight-status.test.ts`.

## Built

- **Row 54 (offline rerouting), the part that needs no router.** When the walking guide says you are off the route, it now also says which way the route lies and how far ("The route is 90 m to the south east"), computed from the saved line, so it works with no signal. Recalculating a new route still needs a connection and is unchanged. `src/core/route-return.ts`, `tests/route-return.test.ts`. A map inside the guide is not done.

## Not mine to build now (needs backend, keys or an owner call)

- Row 16 (forward a confirmation): needs the inbound mail provider, receiver function, token scheme and retention line; I agree it is the most valuable missing capture feature. When Orion has chosen the provider I can build the client inbox and the parse hand-off.
- Rows 70 and 85 (push dispatcher), 28 (hosted calendar feed), 89 (live location relay): backend dispatch and hosting, Orion's.
- Row 102 (cloud reading): waits on the owner's Anthropic key; no build.
- Rows 65 to 68, 101 (widgets, Live Activities, watch, voice intents, Android share and photo access): native, with the mobile audit's E-series.
- Rows 42, 99 and 100 (vault document reading, second language, three pane planner): programmes, not slices; none will land before Dec 27.
- Rows judged out of scope in the audit (reviews, social, marketplace, price tracking, loyalty, bank feeds and the like): I agree with each judgment as written.

## Update, Dec 21 (later)

- **H3 Forgot PIN:** needs a passing biometric check, or, with no biometrics, a signed in account; otherwise no reset. Caveat: the no-biometric case trusts the existing session, not a fresh sign in.
- **E12 text size:** Settings, Make it yours, has Standard, Large and Larger; checked at 320 px with no horizontal overflow.
- **Row 20, now built:** structured fields for every booking type (train, bus, ferry, cruise, car, taxi, transfer, event, restaurant, activity), table driven in `src/core/booking-fields.ts`; see `docs/import-format.md`.
- **Feedback `app_id`:** the client sends `app_id='improv'`. Apply the `app_id` migration before the `delete_my_app_data` change; rows written earlier have a null `app_id` and the scoped delete skips them.

## Update, Dec 21 (after the landing)

- **A5, pull down on Today (owner ruling):** opens Adjust my day on release only; the space the pull opens carries the label, past the threshold it reads "Release to open" with one tick, and releasing short or pulling back up closes it. `src/ui/pull-down.ts` keeps the fleet's damping and progress and uses touch events for input: the pointer event version never progressed or opened under touch in Chromium, because the browser cancels the pointer stream when it takes a vertical drag at the top of a page.
- **E1 caller side:** planned alerts carry a route to today's plan and a registered action type with one Open today button (`alert-actions`). Native behavior is unverified until a device build.
- **Wallpaper (F-N3, F-N10, F-N11, F-N6):** WebView freed on a stalled page, `setLockScreen` validates its input and resolves after the set, the daily job runs every 24 hours with UPDATE, `renderLifelineSvg` defaults dpr to 1. Kotlin not compiled in the sandbox; needs a Codemagic or device build.
- **CI:** the two PDF import worker tests were a real failure on the runner (worker path `/node_modules/...` under Vitest), fixed by `workerSource` in `src/services/pdf-extract.ts`. CI has no native build step, so no Kotlin or Swift is compiled there.
- **Held until after Dec 27 (owner's risk call, relayed by Orion):** A3, A4, B1, B6, B7, B9.
