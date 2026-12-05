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

- Tests: `npx vitest run` (about 5,176 tests, 366 files, all passing on Dec 4, 2026)
- Types: `npx tsc --noEmit` (strict, clean at import)
- Build: `npm run build`

## Handoff scope: cleanup pass only

Everything the archived UI spec marked BUILT or PARTIAL is implemented and tested. The takeover work is a cleanup and polish pass: the build log residuals, the architecture decision below (see also `docs/decisions/0001-schema-shape.md`), and store submission steps. It is NOT a build from scratch. The content plan lives in `docs/content-atlas.md`.

## What is built vs spec only

Built and tested: the data model; derive (day times, gaps, capacity); IANA timezone core; tier 1 confirmation parser (flights, stays, trains and events drafted) plus a Supabase edge function draft for cloud parsing; store interface with memory and SQLite (sql.js to IndexedDB) engines; repo layer; vault (IndexedDB blob store, separate from the SQLite dump); checks core and today mount; in trip search; bench ranking with conditions and weather seam; branch compare and resolve; reflow v2 (bookings never move); leave by calculator with travel time seam; cost rollups; ICS calendar export; day templates; share sanitizer (allowlist, fails closed); tomorrow pack manifest; evening recap core; Wrapped stats core; export editions core (family, safety buddy, print essentials) with the cross review privacy fixes applied; the offline survival guide (phrase packs for Thailand, Cambodia, Vietnam, India, with phrasesForPlace city resolution) and its Essentials screen; recap, Wrapped, and tomorrow pack screens; the direction D components (Next card, journey day view, swap deck, type aware expansions) wired into the Today view alongside the phase 1 list; the full Southeast Asia reference trip as fixture data (23 days in src/data/fixture-part1/2/3.ts); a basic UI shell wiring the built modules (today, trip, checks, share, vault, search, wrapped, essentials, exports); Capacitor config with notify and locate services behind interfaces; codemagic.yaml.

Drafts, NOT wired and NOT applied anywhere: `src/services/auth.ts`, `supabase-client.ts`, `supabase-store.ts` (leg 2 sync), and `supabase/schema.sql` (leg 1 hardened schema). Nothing has been applied to the live Supabase project.

Spec only (designed, not coded): the full D3 visual rebuild of Today and the other screens (the four direction D components exist and are mounted, but the phase 1 shell still carries the old list under them; the spec's build order step 1 is the real Today rebuild); in app ticket rendering and the wallet view; the infographic edition; the itinerary builder; photos on items and the album builder; just in time surfacing; the generated readiness checklist; learn the trip; tonight near you; group trips; disruption reflow; bank connection; import routes beyond paste and parse. Known component gaps include journey hero photo source, path curvature, backpacker animation, and the emergency contacts store.

## Added Dec 4 to 5 (after the handoff text above)

Five palettes as an app setting (`src/ui/theme-settings.ts`, token blocks in `src/style.css`); a map that is recoloured per palette with a three density bottom sheet (peek strip, half list, full day; `src/ui/sheet-drag.ts`, `src/ui/day-list.ts`); an import hub with a documented JSON format (`docs/import-format.md`, `src/parse/itinerary-json.ts`, `src/parse/apply-plan.ts`) whose prompt makes the traveler's own AI the recommended path (documents and plain text are beta) and also asks the AI for destination knowledge, stored as AI written Guide notes; the Guide (trip level notes, local only, `src/core/guide.ts`); booking ticket number and paid with, cost ranges, Backup plans; Settings, Your data (erase this device, delete synced data); provider build variables (`.env.example`). The model changes (GuideNote, ticketNumber, paidWith, costMaxAmount, GuideNote.source) are deliberate and tested. Tests: about 5,350, all passing on Dec 5. Place photos found by the traveler's AI (`src/services/commons-photos.ts`): Commons file links in notes, downloaded only on a tap, licence and credit read from Commons, kept in Cache Storage; `PhotoRecord` gained optional `credit`, `license`, `sourceUrl`, `cacheKey` (a deliberate, tested change).

## Navigation (Dec 5)

Five tabs: Today, Itinerary (route `/trip/:id`), Wallet (route `/kit`: Documents and the ticket wallet, Essentials, Money), Explore (route `/highlights`: Saved ideas, Find new, Learn, Guide), Trip (companions, Checklist and Packing, memories, share, settings). Every older route still works; `tabBar`, `planStrip` (Explore), `kitStrip` (Wallet) and `tripStrip` in `src/ui/app.ts` are presentation over them. No per item star filter: it would need a new model field.

## Schema shape and booking fields (settled)

The schema shape conflict is settled: see `docs/decisions/0001-schema-shape.md` (ACCEPTED Nov 28, 2026; the app model's client generated string ids and plain string `createdBy` are the truth, and remote records ride in a payload). `BookingDetails` already stores the train and event fields the parser extracts (`serviceNumber`, `fromName`, `toName`, `venue`, `coach`, `seat`, `section`, `row`), and `tests/booking-train-event-fields.test.ts` pins parse, storage round trip, and exclusion from share and export editions. Parsers can emit empty strings for fields a source does not state; treat `''` as empty. What remains is wiring leg 2 sync (`src/services/supabase-store.ts`, still a draft, nothing applied to the live project), then the UI rebuild. Work plan and who builds what: `docs/next-iteration-plan-2026-12-04.md`.

## Rules

- Never write the owner's name, email or any personal detail anywhere: not in code, docs, tests, fixtures, comments, commit messages or branch names. Say "the owner". `scripts/scan-personal.sh` enforces a committed hashed denylist (`scripts/denylist.sha256`) on every run, in CI and locally; run `bash scripts/install-hooks.sh` once per clone so a push is blocked on a hit. Never remove or skip that tier.

- No rebuild rule: all logic lives in the portable web layer; every native capability sits behind an owned interface (see src/services/capabilities.ts, notify and locate Capacitor implementations). No wrapper specific quirks in core code.
- Bookings never move in reflow; they are only ever flagged with their cutoffs.
- The share sanitizer is an allowlist that fails closed; never widen it casually.
- No model weights in the app. Parsing is tiered: rules on device, on device model later (phase 2), cloud edge function as the last tier.
- Every feature lands as its own module with tests; app.ts changes stay at one import and one mount per feature.
- The app name is Improv Itinerary and the bundle id is com.improvitinerary.app (both decided Nov 28, 2026). Internal storage identifiers deliberately keep the old working name so existing local data is not orphaned: the daybench Supabase schema, the daybench and daybench-vault IndexedDB databases, the daybench auth storage key and sync state key, and the ICS UID domain.
