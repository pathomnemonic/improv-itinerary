# Launch list, Dec 21, 2026

Everything below is to be done before the Dec 27 trip. There is no post trip window (owner ruling, confirmed by Orion). The list is written so it can be bundled from this file.

## How to read it

- **Owner column.** `Mine` is kept by the design and gesture side (Claude): the work needs judging in the rendered app, real touch input, the data model, privacy, or a spec only I have the context for. `Fleet` is Orion's to bundle and hand to the fleet; Orion settles, tests, verifies and lands and authors nothing. Where an item has both halves, the line says which half is which. The native half of any item is always `Fleet`.
- **Specs.** For every `Fleet` item the spec comes from me (`docs/specs/<id>.md`), written as the bundle is wanted. Items with a settled design already in the tree say so.
- **Rules that apply to every item.** Examples and fixtures are generic and fictional, never modelled on a real person's trip. `src/core/types.ts` is the data model truth; a new field is a deliberate, tested change made once. No rebuild rule: native capabilities sit behind owned interfaces. Bookings never move in reflow. The share sanitizer stays an allowlist that fails closed. Every gesture has a mouse and keyboard equivalent. Every motion has a reduced motion version. Every UI slice is judged at phone (320 to 430), tablet (about 820) and desktop (1440). `tests/design-ratchet.test.ts` and `tests/no-unbuilt-copy.test.ts` still apply.
- **Free to run (cost review, Orion).** Nothing on the list may cost money to run. Realtime presence is throttled (one update per 2 to 5 seconds, only while the shared screen is open, ephemeral, never rows). Data work uses open data and the traveler's own corrections only. Every map feature draws from the app's own self hosted Protomaps tiles on Cloudflare R2's free tier, never the public OSM tile server. See `docs/specs/fleet-specs-batch-2.md` F15 and F21.
- **Landing rule.** Nothing lands without tests passing, the privacy scan clean, route smoke and the gesture smoke green, and baselines refreshed where the picture deliberately changed. Launch sign-off stays withheld until the device, native, purchase and store items are confirmed by their owners.
- **Device gates are release gates, not build gates.** Nothing waits on a device check to be built. The fog of war build goes ahead now, with the build 18 device check and the real phone battery proof carried as release gates: they decide whether the feature ships, not whether it is built. The same holds for every native item: build first, prove on the phone when the build reaches it. Fog shows counts only, no percentages. The battery design is about 4 percent a day with a hard 5 percent ceiling proven on a real phone before ship.

## 0. Held audit restructures (now unheld, before Dec 27)

These are the audit items previously held until after the trip. Their number is the audit's own, not the swing numbers below.

| Id | Item | Owner | Where it sits |
|---|---|---|---|
| Audit A3 | Drag arbitration on the day surface (one rule for scroll, pull down, row drag and swipe) | Mine | Resolved by Swing A1; do together with it |
| Audit A4 | Day surface snap heights (glance, list, detail) | Mine | Swing A1 |
| Audit B1 | Stop editor as a sheet instead of inline | Mine | Swing A2 |
| Audit B6 | Import review as its own screen | Mine | Swing A2 |
| Audit B7 | Settings groups as pushed screens | Mine | Swing A2 |
| Audit B9 | Action sheets for daypart, how it counts, photo source | Mine | Swing A2 |
| Tap in experience | Tap in at a stop (arrive confirmation) | Mine, native half Fleet | Pairs with Swing C6 and Delight stamp |
| Fog of war | Counts only fog on the map | Fleet, design Mine | Build now; the device check and battery proof are release gates |

## 0b. Older open items folded into the swings

Earlier to do items still open are covered here, not duplicated: lock screen and home widgets, Live Activity and Dynamic Island, actionable notifications, watch taps, and Siri and Assistant shortcuts fold into A3, C8, C9 and D9 (native halves Fleet). Several swings below have a first version already shipped (mascot voice, desktop detail pane, shared element transitions, ticket wallet stack, city tint); the swing means taking that version the rest of the way, and the spec for each says what exists today.

## 1. Swings A (structure)

| Id | Item | Owner |
|---|---|---|
| A1 | One day canvas with the map always behind it: three snap heights (glance, list, detail), one drag arbitration, same gesture vocabulary on Today, Plan day and Journey. | Mine |
| A2 | Replace inline editing with sheets and pushed screens (Audit B1, B6, B7, B9). Real back behaviour. | Mine |
| A3 | A "now" layer that works with the app closed: one glance card design shared by lock screen widgets, Live Activity, watch and the top of Today. | Design Mine; widgets, Live Activity, watch Fleet |
| A4 | Mascot as the single voice with a point of view: heads up cards, moment cards, toasts and banners under one narrator and one pose language. | Mine |
| A5 | Full three pane planner on wide screens: days left, timeline middle, place or editor right, keyboard first. | Mine |
| A6 | Real touch gesture harness in CI: every gesture through real touch input in Chromium at phone and tablet widths. Done Dec 21: `tools/gesture-smoke.mjs` drives 16 checks (swipe rows, time slider, day swipe, pinch, fold, hold a card, hold to confirm and the earlier set) and `tests/gesture-smoke-coverage.test.ts` fails if a listed gesture has no check. It found the Today header day swipe being cancelled by the browser on a real finger (fixed with `touch-action: pan-y`). | Mine (CI wiring Fleet) |

## 2. Swings B (beauty)

| Id | Item | Owner |
|---|---|---|
| B1 | Airmail and paper travel material taken all the way: Wallet as a pass stack with grain and perforation, Itinerary as a folded map, Today as a luggage tag, tilt responsive shadows. | Mine |
| B2 | Signature typeface and very large numerals; check licensing and offline bundling; tokens in `docs/design-language.md`. | Mine |
| B3 | City personalities: skyline mark, texture, time of day light, arrival ceremony. | Mine; content Fleet from my spec |
| B4 | The journey path as a living thing: draws itself, the backpacker walks it against the clock, a delay stretches it. | Mine |
| B5 | One spring system with weight, stretch and linked haptics. | Mine |
| B6 | Shared element transitions: a stop card expands into its detail while the map flies to its pin. | Mine |
| B7 | Radical reduction on Today: the next thing, when to leave and where, everything else a quiet peek away. | Mine |
| B8 | Trip becomes a keepsake as you go: each finished day draws a page of a living trip book. | Fleet from spec; look Mine |
| B9 | Sound and haptic design: a small consistent set, silent by default. | Design Mine; native Fleet |
| Spike | Signature Today screen (B7, B6, B4, B2 together), judged at phone, tablet and desktop, then its language rolled across the app. | Mine |

## 3. Swings C (gestures, motion, native feel, permissions)

| Id | Item | Owner |
|---|---|---|
| C1 | One gesture language, one handed by design: bottom third actions, flick to complete or push later, pick up and drop onto a day chip, the map, the bench or the bin. | Mine |
| C2 | Interruptible gesture driven motion, predictive back, sheets with real detents, reduced motion variant of every animation. | Mine; native back Fleet |
| C3 | Time of day sky lit by the destination sun, scroll linked headers, ten second "preview my day" map flythrough. | Mine |
| C4 | Native feel pass: collapsing large titles, system materials, Dynamic Type, edge to edge, native context menus, drag and drop in from other apps, alternate app icons. | Web half Mine; native half Fleet |
| C5 | Camera as a feature: scan a boarding pass into the wallet, point at a sign for on device translation, arrow overlay toward the next stop. | Web Mine; plugins Fleet |
| C6 | Location that earns its keep: arrival moment, auto complete a stop, leave now from real position, optional breadcrumb. Honours the battery and fog rulings. | Logic Mine; native Fleet |
| C7 | Photos: match chosen photos to stops on device. No microphone work (owner ruling, Dec 21). | Web Mine; plugins Fleet |
| C8 | Sensors and system surfaces: tilt peek, face down Quiet mode, real step counts, QR brightness and wake lock, Wallet passes, quick tile, NFC share, Siri and Assistant shortcuts. | Web Mine; native Fleet |
| C9 | Notifications as a product: actions beyond Open today, time sensitive only for real leave by moments, grouping, quiet hours by time zone. Builds on E1. | Design Mine; native Fleet |
| C10 | Trust first permissions center: ask in context with the value shown first, a degraded mode on decline, one place listing what is on and a one tap off. Build this before C5 to C8. | Web Mine; native Fleet |

## 4. Swings D (kept)

| Id | Item | Owner |
|---|---|---|
| D4 | Generated identity per trip: palette, illustration style, type pairing, cover art and sound from the trip's places and photos; contrast guaranteed. | Mine |
| D5 | Context adaptive layout: walking, waiting, evening, planning; always overridable and shows why. | Mine |
| D6 | Live shared trip space: presence, reactions, nudges, live cursors on desktop, conflict free merges, opt in location sharing. | Backend Fleet; UI Mine |
| D8 | The nightly trip film made on device; shareable or printable. | Mine; native encoder if needed Fleet |
| D9 | Beyond the phone screen: one glance card on every surface. Same as A3, taken further (car, glasses, e-ink). | Fleet from my design |
| D10 | Trip passport and collection layer: a stamp per arrival, milestones, counts only. | Mine |

## 5. Non UI ideas (kept)

| Id | Item | Owner |
|---|---|---|
| Lost phone | Restore tickets and plan on a borrowed phone using a printed recovery card; encrypted file in existing free storage. | Backend Fleet; flow Mine |
| Missed check in | Opt in safety net to a chosen contact; free delivery channel only (email or push, no SMS); needs the owner's privacy sign off first. | Backend Fleet; flow Mine |
| Trip proof drill | Pre trip drill for airplane mode, dead battery, lost phone, missed connection; per trip "works offline" statement. | Mine |
| Self healing data | Detect stale hours, moved venues, changed prices; free resources only (open map data, the traveler's own corrections, last verified dates). | Pipeline Fleet; flow Mine |

## 6. Beauty ideas (kept)

| Id | Item | Owner |
|---|---|---|
| Tilt ticket | Pass catches the light with foil, grain and emboss from device orientation; still version; pointer hover on desktop. | Mine |
| Handwritten layer | Draw on any stop, ticket or map; ink stays with the trip. | Mine |
| Stickers and tape | Drag stamps, tape and tags onto a day, postcard or film. | Mine |
| Living glance cards | Sun arc, leave by ring and route sparkline drawn on device. | Web Mine; native Fleet |
| Peek everywhere | One hold to preview system for stops, tickets, people and places. | Mine |
| Teaching empty states | Empty screens as tiny interactive demos. | Fleet from spec |
| Offline map art | Hand drawn, watercolor or blueprint styles from downloaded tiles. | Mine |
| One thumb entry pad | Custom pad for time, numbers and places. | Mine |
| Haptic maps | Directions felt in the pocket as distinct patterns. | Patterns Mine; native Fleet |
| Weather you can see | Rain on glass, snow edge, heat shimmer from the forecast already fetched. | Mine |
| Accessibility as a signature | Large text, contrast, reduced motion and screen reader modes designed with full craft. | Mine |

## 7. Delight ideas (kept)

| Id | Item | Owner |
|---|---|---|
| Stamp that lands | A passport stamp presses into the page on arrival: ink bleed, paper dent, one soft thump. | Mine |
| Pass that tears | A used boarding pass tears and the stub falls away; the torn pass stays in the wallet. | Mine |
| Swinging luggage tag | Today header is a hanging tag that sways with device motion. | Mine |
| Self writing postcard | Day's route drawn as handwriting on a postcard with a weather illustration. | Mine |
| Feelable compass | Brass needle with inertia toward the next stop, light haptic when aligned. | Web Mine; sensor Fleet |
| Window seat view | Porthole with the flight curve across a globe, schedule based. | Fleet from spec |
| Ink that dries | Notes appear as wet ink and darken as they dry. | Mine |
| Day as film roll | Scrub the trip film as a strip of frames with grain and sprocket holes. | Mine |
| Folding map | The Itinerary opens like a paper map along its creases. | Mine |
| Wax seal | Sharing presses a wax seal on the envelope; the recipient breaks it with a drag. Share sanitizer unchanged. | Mine |
| Keepsake you can hold | Trip book laid out as a printable zine with fold lines and a cover from the trip identity. | Fleet from spec |

## 8. Already settled elsewhere

- Data packs slice 1 is landed (main 8c466090); hosting and the signed pack pipeline are Orion's and running.
- Native halves already specified: `docs/native/ecosystem-specs.md`.
- Open audit leftovers (M10 cross zone day ordering loop, L6, L8) stay Mine.

## 9. Suggested order, so the fleet and the design side do not collide

1. A6 harness and C10 permissions center first; everything gesture or permission shaped builds on them.
2. Fleet burst one, in parallel: every Fleet only item, every native half whose spec already exists, backend pieces (lost phone, missed check in, shared space), the device test farm and performance budget, free tier cost reviews.
3. Mine in parallel: the Today spike (B7, B6, B4, B2), then A1 and C1 and C2, then A2, A4, A5, then the beauty and delight items in the order of how often a traveler sees them.
4. Anything touching `types.ts` is made once, early, by me, so the fleet never invents a field.
