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

The stale "four/five tabs" comments and the dead `item-more` and `planOverflowId` handlers named in the audit appendix are not swept yet; they go with the next change that touches the tab bar.
