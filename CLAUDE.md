# Improv Itinerary

## Privacy state (updated Dec 5, 2026, read first)

The repo was briefly public on Nov 28 and its early history held the owner's real trip data. Orion purged that history on Dec 3: main is a single clean lineage and the old branches are gone. The working tree uses fictional samples. `scripts/scan-personal.sh` still reports email shaped and reference shaped strings in the dev fixtures (all fictional); Orion owns confirming them and allow listing them so the CI scan job passes. The repo stays PRIVATE. Never change visibility, and run the scanner before every push. Sample and test data are fictional, always. The launch checklist, who owns what, and the open decisions are in `docs/launch-readiness.md`.

A travel itinerary app: anchors, bookings, and a bench of optional Ideas; decision branches scoped to blocks of a day; derived day times; checks with deadlines; a documents vault; a sanitized share view. Web app in a Capacitor wrapper, shared Supabase backend (schema per app), Codemagic builds.

## Start here

- The internal working documents (`UI-SPEC.md`, `BUILDLOG.md`, `docs/panel/`, `docs/traceability.md`, `mockups/`) were removed from this repo on Dec 3, 2026 because they carried the owner's real trip and name; they live in an archive outside the repo. The confirmed UI direction they held: journey path day view, card deck swap slots, the walking backpacker, progress fills, type aware expansions, ticket wallet, Essentials, export editions, the itinerary builder. `mockups/ui-direction-d3.html` was the current visual direction (D and D2 superseded).
- `docs/design-language.md` is the design truth for all UI: color roles, type, space, shape, motion, and the anatomy every screen is built from. Read it before building or changing any UI, and check a slice with `tools/design-audit.mjs` (it measures the rendered app; the unit tests only read the stylesheet). `docs/orion-major-fixes-2026-12-03.md` is the open list of larger fixes. `docs/watch-companion.md` is the watch companion decision, design and fleet build list (core in `src/core/watch.ts`; native watch app not built).
- `src/core/types.ts` is the data model truth. Do not invent fields; models have repeatedly tried. If a feature needs a new field, that is a deliberate model change, made once, in types.ts, with tests updated.

## Standing priority: the UI

The owner's standing criterion (Dec 4, 2026): the UI must be the most beautiful, stunning and intuitive it can possibly be. It outranks feature count. Every UI slice is judged in the rendered app (screenshots at phone size, at 200% text, with a tired thumb), not by tests alone, and the commit says what was looked at. When a screen is merely correct, keep going.

## Standing requirement: every screen size and input

The app is built phone first, but it must work well on tablets and computers too, with touch, mouse and keyboard. Every UI slice is judged at phone (320 to 430), tablet (about 820) and desktop (1440) widths. Wide screens use the space (side navigation, two panes) instead of a centered phone column. Every gesture (swipe, drag, long press) has a mouse and keyboard equivalent; hover and focus states exist. Orion's native build is not the only target: the web build is a product too.

## Commands

- Tests: `npx vitest run` (about 5,830 tests, 483 files, all passing on Dec 7, 2026)
- Types: `npx tsc --noEmit` (strict, clean)
- Build: `npm run build`
- Privacy scan: `bash scripts/scan-personal.sh` before every push

## Current state (Dec 7, 2026; rewritten from the tree, not from the old handoff)

**Handoff scope is over.** The cleanup pass is done and the work is now a specification audit and fix list run with Orion (who lands branches onto main, owns the backend, CI, signed builds, legal pages and the store listing). Open items live in `docs/launch-readiness.md`, `docs/orion-major-fixes-2026-12-03.md` and `docs/next-iteration-plan-2026-12-04.md`.

**Sync and backend.** Wired, not drafts: `src/services/supabase-store.ts` (envelope sync for trips, days, branches, items, checks, events, companions, votes, cost splits), `src/services/relational-sync.ts` (undo entries and field confirmations, own rows only), `src/services/profile-service.ts` (the account profile in `daybench.profiles`, last edit wins, local copy is only the signed out fallback and offline cache), `src/services/collaboration.ts` (members, invites, comments, presence; off when the sync toggle is off), `src/services/auth.ts` (magic link, password, Google, Apple; native plugins added). Local only by design: photos, expenses, recaps, packing, guide notes, emergency contacts, settings. Schema changes are SQL files in `supabase/migrations/` that Orion applies; a migration in the repo is NOT applied until Orion says so. `docs/relational-sync.md`, `docs/profile-account.md`, `docs/sync-conflict-drill.md` describe the rules.

**Schema shape.** Settled in `docs/decisions/0001-schema-shape.md`: client generated string ids and plain string `createdBy` are the truth, remote records ride in a payload. `src/core/types.ts` is still the data model truth; a new field is a deliberate, tested model change.

**Tiered parsing.** Tier 1 is deterministic rules on device (`src/parse/tier1.ts`). Tier 2 is an on device model behind one interface (`src/services/parse.ts`, `ondevice-ai.ts`, `bundled-model*.ts`): the phone's own model when it has one, or a small model the traveler chose to download. Tier 3 is the `parse-document` edge function, only for text the earlier tiers could not read, only online, only with Pro. The recommended import is the traveler's own AI with the documented JSON format (`docs/import-format.md`). Nothing a model returns is applied directly: it is grounded against the pasted text and lands in the review queue.

**Maps.** MapLibre with OpenFreeMap tiles (`src/ui/day-map-maplibre.ts`, `src/services/ofm.ts`), Leaflet as fallback; offline packs download OpenFreeMap tiles on a tap and serve them through the `ofm://` protocol. Routing and weather are behind owned interfaces; the bench is ranked by the day's real forecast and day load (`src/core/bench-context.ts`).

**Navigation and onboarding.** Five tabs: Today, Itinerary (`/trip/:id`), Wallet (`/kit`), Explore (`/highlights`), Trip. Onboarding is four slides (`ui/onboarding.ts`: plan, when plans shift, the bench, where things live), replayable.

**Content.** Offline Essentials for 25 countries (`src/data/essentials-content.ts`, each with its own source line, written Dec 2026, a source and not a verification); phrase packs for 22 countries (plus a plain note for English-first countries, and a shared gazetteer in `src/data/gazetteer.ts` so a city or airport finds its country; `tests/content-coverage.test.ts` guards the invariants); transit schedules for NYC, Boston, Chicago, Amsterdam (GVB) and Oslo (Ruter) from hosted extracts, live feeds elsewhere (`src/data/gtfs-registry.ts`).

**Built Dec 7 (browser checked at phone width).** Time scaled Journey sizing, the map strip with card rail, the branch fork on day surfaces, and the Ghost Trails exchange (share a route with per stop notes as text, load a friend's route as a display only ghost overlay; `src/core/trail-exchange.ts`, `src/ui/trail-exchange-view.ts`).

**Built Dec 7, later (browser checked).** Shared gazetteer (`src/data/gazetteer.ts`) so city, airport and country spellings resolve the same in Essentials, phrases, Learn, readiness and Wrapped; phrase packs for 22 countries and a plain "English is widely used" note for English-first ones; an Essentials card naming destinations with no offline guide (`uncoveredForTrip`); time aware greeting on Today (`core/greeting.ts`); city by city offline readiness on the Trip tab (`core/city-readiness.ts`); Itinerary opens on today for a trip under way; a day finished moment (`core/day-wrap.ts`, mascot plus confetti, once per day); a 21 day, five city fictional sample for the harness (`data/fixture-long-trip.ts`, seeded by `tools/seed/seed.ts`, not in the first run samples).

**Built Dec 7, fun and home pass (browser checked).** Energy question mark with an explainer and per traveler calibration (`ui/energy-help.ts`, a single multiplier in `core/energy.ts`, device local, limited to 0.2 to 5 times, warns that scores can pass the budget); home country (`core/home.ts`, Settings "Where is home?", guessed from the device language until chosen): a trip whose every destination is at home skips phrase packs, entry forms, passport and adapter packing, and US states and Canadian and Australian regions resolve in the gazetteer; postcards and awards recap (`core/postcards.ts`, Trip tab, Memories); celebration moments (`ui/moments.ts`: day done, day one, all packed, to-dos cleared); Surprise me roll in the free time picker; the walking backpacker hops when tapped. The ticket wallet is already a stack of passes with a full screen pass (`ui/wallet-deck.ts`).

**Built Dec 7, tuning and moments pass (browser checked).** Device local preferences (`core/prefs.ts`, Settings "Make it yours" in `ui/tuning-settings.ts`): 12 or 24 hour clock, km or miles, Celsius or Fahrenheit, walking pace, day start, wind down time, celebrations (full, quiet, off), greeting and Energy meter on or off, and per factor Energy weights in the Energy explainer; defaults reproduce the original behavior and "Put everything back" resets. In page moment cards (`ui/moments.ts`) replaced the toast and the Nice button; the day end card reads the day (`dayMood` in `core/day-wrap.ts`: went to plan, shuffled but fit, rolled with changes, big day, not the day you planned) and picks a mascot pose (seven now, with cheer and tired). The gazetteer now recognizes 190+ countries and territories; safety guides, phrases and entry rules stay authored per country, and uncovered ones show the "No offline guide yet" card.

**Not built (spec only).** photographing a paper itinerary; per airport content cards; dragging a stop with live travel time; share page with live items; in app ticket wallet stack; infographic edition; group trip polish beyond the above; bank connection. Native paths (biometric gate, Google and Apple sign in, watch app) are written but cannot be verified without a device build.

**Decisions that are the owner's, not yours.** The settled theme default; whether a post trip phase is a mode or a linked second trip; pricing and Pro boundaries; legal text.

## Rules

- Never write the owner's name, email or any personal detail anywhere: not in code, docs, tests, fixtures, comments, commit messages or branch names. Say "the owner". `scripts/scan-personal.sh` enforces a committed hashed denylist (`scripts/denylist.sha256`) on every run, in CI and locally; run `bash scripts/install-hooks.sh` once per clone so a push is blocked on a hit. Never remove or skip that tier.

- No rebuild rule: all logic lives in the portable web layer; every native capability sits behind an owned interface (see src/services/capabilities.ts, notify and locate Capacitor implementations). No wrapper specific quirks in core code.
- Bookings never move in reflow; they are only ever flagged with their cutoffs.
- The share sanitizer is an allowlist that fails closed; never widen it casually.
- No model weights in the app. Parsing is tiered: rules on device, on device model later (phase 2), cloud edge function as the last tier.
- Every feature lands as its own module with tests; app.ts changes stay at one import and one mount per feature.
- The app name is Improv Itinerary and the bundle id is com.improvitinerary.app (both decided Nov 28, 2026). Internal storage identifiers deliberately keep the old working name so existing local data is not orphaned: the daybench Supabase schema, the daybench and daybench-vault IndexedDB databases, the daybench auth storage key and sync state key, and the ICS UID domain.
