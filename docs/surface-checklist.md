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
| Exports and print | `src/core/editions.ts`, `src/core/share.ts` | A new field exists: decide in or out of each edition. Allowlist fails closed. |
| Essentials | `src/ui/essentials-safety.ts` | A country or place gets its own page. |
