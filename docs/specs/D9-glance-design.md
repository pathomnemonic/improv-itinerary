# D9. One glance card on every surface (extends A3)

The single glance card design the native surfaces draw. The data contract already exists in `src/core/glance.ts` (one computation, `glanceFaceFor`, the freshness rule) and `src/core/watch.ts` (`WatchPlan`, `WatchFrame`, `watchHeadline`, `watchFaceAt`). This spec fixes how the card looks and how each surface asks for it, so every surface shows the same card.

## The card (what is on it, in order)
1. **Headline**: the next stop's title, one line, truncated with an ellipsis (existing `WATCH_TITLE_MAX` 40).
2. **When**: a large time, display scale ("12:00 PM" in the traveler's 12 or 24 hour choice), or a countdown ("in 12 min") when the leave by moment is within 60 minutes.
3. **Leave by ring**: a ring that fills as the leave by moment approaches; a plain line states it ("Leave by 11:48"). The words always carry the fact; the ring is decoration.
4. **Sun arc**: a thin arc with a dot for the sun's position at the stop's city (from `core/sun-times` or the existing time of day light code; if none, omit).
5. **Route sparkline**: the day's stops as dots on a slim line, the next one ringed.
Nothing else: no booking reference, no seat, no ticket, no address.

## Sizes
Small (headline, when), medium (adds ring and sun arc), large (adds sparkline), watch (headline, when, ring only), lock screen inline (single line `headline · when`). Each is a function of one `GlanceCardState`.

## Build (shared, web side, mine)
`src/core/glance-card.ts` (new, pure): `glanceCardState(frame: WatchFrame, prefs): GlanceCardState` and `renderGlanceSvg(state, size): string` returning an SVG string with no external references and no script, using fixed token values (`docs/design-language.md`) so a native surface can rasterise or embed it. I write this half; it is listed here so the fleet knows what to consume.

## Build (fleet, native)
Each surface renders `renderGlanceSvg(state, size)` through the owned interface (an SVG to image path that already exists for the wallpaper in `src/core/lifeline-svg.ts` and `WallpaperPlugin.kt`) and shows it; refresh on the same cadence as the existing worker; apply the freshness rule (`glanceFaceFor`) natively: on a date other than the card's date show the placeholder, never yesterday's stop.

## Rules
A card is never shown with stale data without saying so (the placeholder). No location is read to draw it. Tests for the native side compile on Codemagic; the web side has pure tests in `tests/glance-card.test.ts` (each size, 12 and 24 hour, leave by within and outside 60 minutes, no sun data, long title, empty day).

## As built (Dec 22): where it differs from the brief above
- The shared model is `src/core/glance-card.ts`: `glanceCardFor(glance, { nowMin, leaveInMin })` returns one `GlanceCard` (`tone` next, now, leave, done or idle; `kicker`, `headline`, `count`, `detail`, `progress` 0..1, `oneLine`). It is pure and takes the clock from the caller. The wording table per tone and the per-surface rules are in `docs/glance-card.md`. The web draws it with `src/ui/glance-card.ts` (`glanceCardHtml`).
- **No `renderGlanceSvg` was built.** Native surfaces draw the card natively from the `GlanceCard` fields (ring from `progress`, count and unit from `count`, `oneLine` for lock screen and complications), not from a web SVG string. That keeps the wording identical, because the words come from the model, and avoids rasterising on the phone. If a surface ever needs a bitmap, `renderGlanceSvg` is still the right seam; it is not owed today.
- The sun arc and the route sparkline are not part of `GlanceCard`. They exist as separate pure pieces: `src/core/sun-arc.ts` (`sunTimes`) and `src/core/day-strip.ts` (`dayStripFor`), drawn on Today (`ui/glance-strip.ts`). The medium and large native sizes may adopt them from those modules; the small, lock screen and watch sizes use only the ring, count and words.
- Held as specced: nothing on the card carries a booking reference, price, seat, ticket or address; the freshness rule (`glanceFaceFor`) shows the placeholder rather than yesterday's stop; no location is read to draw it; colour is never the only signal.
- Proof: `tests/glance-card.test.ts` (countdown, leave moment going loud, draining, hours past two, rest states, no invented numbers or exclamations), `tests/glance-card-ui.test.ts`, widget fixes in `tests/glance-widget-fixes.test.ts` and `tests/glance-widget-plist.test.ts`.
- Not verified: every native surface (widgets, Live Activity, watch) is specified and not built or device-checked; the fleet's native half is F6.
