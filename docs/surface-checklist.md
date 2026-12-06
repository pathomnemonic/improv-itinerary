# Surface checklist: what a change must also touch

A change to the product is not done until each surface below has been looked at.
`tests/surface-sync.test.ts` enforces the parts a machine can check; the rest is
this list. Say in the commit which surfaces were touched or why none needed it.

| Surface | Where | Look at it when |
|---|---|---|
| AI prompts | `src/parse/itinerary-json.ts` (RULES, example), `src/parse/ai-prompt.ts`, `src/parse/trip-brief.ts` | A field, item kind or screen changes what the AI should send (ideas, dates, ranks, places, guide notes). |
| Import docs | `docs/import-format.md` | Anything in the prompt or reader changes. |
| Tutorial | `src/ui/sample-tour.ts`, `src/ui/onboarding.ts` | A tab, a gesture or a main control changes. |
| Watch companion | `src/core/watch.ts`, `docs/watch-companion.md` | What Today shows (blocks, phases, ideas, leave by) changes. |
| Wrapped and recap | `src/core/wrapped.ts`, `src/core/recap.ts` | A new kind of data (photos, places, money) exists to be counted. |
| Exports and print | `src/core/editions.ts`, `src/core/share.ts`, `src/ui/print-editions.ts` (the branded paper sheet: lost phone, essentials, complete, pick) | A new field exists: decide in or out of each edition. Allowlist fails closed. |
| Essentials | `src/ui/essentials-safety.ts`, the country picker in `renderEssentials` | A country or place gets its own page, or a country gains entry rules. |
| Money | `src/ui/money-chart.ts`, `src/core/money.ts` | A cost field or item kind is added: the chart groups by booking subtype. |
| Wrapped story deck | `storyCards` in `src/ui/wrapped.ts` | A new stat is worth a card of its own. |
| Share links | `SHARE_INACTIVE_NOTE`, `SHARE_LOCAL_ONLY_LINE` in `src/ui/app.ts` | Online sharing is switched on: the local only wording must go. |
| Your profile (Settings) | `src/ui/profile.ts`, Settings card, import brief passport pre-fill | `tests/profile.test.ts` |
| Traveler avatar | `src/ui/avatar.ts`, `avatar-picker.ts`, `mascotGlyph(pose, look)`, `#/traveler` first-run screen, Settings card | `tests/avatar.test.ts`. A new pose or hat must draw for every look. |
| Family link | `src/core/family-link.ts`, `src/ui/family-builder.ts`, `family-view.ts`, routes `#/f/<payload>` and `#/trip/:id/family` | `tests/family-link.test.ts`. Any new Item field shown to family needs the share allowlist, the scan, and the viewer validator updated together. |

- Calendar file: Trip tab card "Put it on your calendar" (`export-calendar`, services/calendar-export.ts). A live subscribe link needs hosting (Orion).
- Update prompt: `src/ui/update-check.ts` reads `version.json` (emitted by vite.config.ts) and offers Refresh; needs the host to serve version.json uncached.
- Marker popups: `data-tip` + `src/ui/tip.ts` (the Fixed lock).

- Adjust my day: the hero button on Today (`src/ui/adjust-day.ts`, `core/adjust-day.ts`). Proposes a revised day (moves, skips, what stays, why, travel and buffers), applies with one undo. Items carry `timeFlex` and `importance` (model change Dec 6 2026); the AI prompt and `docs/import-format.md` ask for `flex` and `matters`; the opened stop has "How it counts".

- Saved places files (`src/parse/places-file.ts`): Google Takeout GeoJSON, list CSV, KML and GPX in the import hub's "Open a file". Documented in `docs/import-format.md`. No new UI.
- Adjust my day, ease reasons ("It is raining", "I am tired") and the late minutes stepper; pacing scales the travel allowance.

- Adjust my day, opening days: a stop whose own wording says "closed Mondays" is flagged and skipped first (`src/core/closed-days.ts`). Walking times come from map routing when reachable (`routed`), else a straight line estimate.

- Skip habits (`src/core/skip-habits.ts`): device-local word tallies from skips and finished stops; a tie break in Adjust my day's skip order only. Shown as one line in Settings with "Forget this". Never synced or shared.
- Adjust my day review has a collapsed "The whole day after this" list.

- Adjust my day, "I found something to do": adds a stop at a time, skips what it clashes with, never moves a booking; one undo puts it back to Backup plans.

- Stop editor: every stop has an Edit pencil (name, start, end, notes) saved with one undo. Before this, existing stops could not be renamed or retimed.
- Wallet tab shows the soonest ticket passes first when the vault is unlocked and the trip has tickets.
- `tools/audit-all-sizes.sh` runs the design audit at 390, 390 with 200% text, 820 and 1440.
- Weather ambience: on Today and on the Itinerary day in view, a faint sky layer (rain, sun, snow, fog, storm) sits behind the content from the day's forecast, never catches a tap, and is off with reduced motion or calm mode. The traveler gains a jacket (cold or snow), an umbrella (rain) or sweat drops (hot). No new AI prompt or tour text needed.
- Location sharing: Today's Share status button opens a sheet (how long, how exact, who) that builds a snapshot link and message with no backend; the button names the moment (late, heading out, back) and reads "Sharing location" while on. Recipients open `#/l/<payload>`. Live updates are a relay seam for Orion (`docs/location-sharing.md`). The AI prompt, tour and watch need no change.
- Energy budget: Today shows "Energy N of budget" with a bar under Adjust my day (budget follows the pacing setting: 85, 100, 115). The score comes from walking, early starts, little rest between stops, long days, and stops marked high energy (`conditions.energy`). A heavy day offers "Make this day lighter" (also a chip in Adjust my day), which skips the least important stops until the day is comfortable and names easy ideas to swap in; other Adjust proposals warn when they leave a day heavy. AI prompt already asks for `energy`; no tour or watch change.
- Arrival mode: reaching a new city (the itinerary's arrival time passes, or location is on and the device is in a trip city it was not in) sends one notification and shows a card stack at `#/trip/:id/arrive` (pay and cash, getting from here, getting online, a first good meal, safety), plus a dismissible Today banner. Built from Essentials, the dish and place catalogs and the traveler's Guide notes, so it works offline; AI-written Guide lines are labeled. On native builds upcoming arrivals are scheduled as local notifications. Tour and AI prompt unchanged.
