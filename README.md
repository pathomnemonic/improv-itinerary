# Improv Itinerary

A travel itinerary organizer built around one idea: a day is a plan that can bend. The name is final (decided Nov 28, 2026); the bundle id is com.improvitinerary.app. Internal storage identifiers (the daybench Supabase schema and the local database names) keep the old working name so existing data is not orphaned.

## The model

Four item kinds carry every day.

* Anchor: a fixed item with a time.
* Bench: an optional item. Benching costs one tap and zero required fields. Conditions are optional and structured (weather, energy, day of week, plus a note).
* Booking: a structured reservation with a reference, an address, cutoffs, and, for flights, the carrier, the flight number, and the departure instant in UTC.
* Decision branch: two versions of a day or an evening, carried in parallel until the traveler picks one.

A day start and end are always derived from its timed items, never typed. A checks list collects what still needs verification, each with a deadline. An item event log records created, moved, promoted, demoted, dropped, and done from day one. Every item carries created by, visibility, and an optional cost and currency from day one.

## Run it

```
npm install
npm run dev
npm test
npm run build
```

Open the app, then choose "Load the Southeast Asia fixture" on the home screen to see a real trip in the model: three days converted in full from the source itinerary draft, with anchors, bench items with conditions, two decision branches, bookings, and checks.

## Layout

* `src/core` holds the data model, time helpers, and the derived day logic. Pure TypeScript, no framework.
* `src/services` holds the owned capability interfaces: store, parse, notify, and locate, plus the typed repository.
* `src/parse` holds the tier 1 deterministic parser and the code that applies parsed bookings to a trip.
* `src/ui` holds the vanilla TypeScript interface: trips, day cards, the today view, the checks list, and the share view.
* `src/data` holds the Southeast Asia fixture and its importer.
* `tests` holds the unit tests for derived times, the parser acceptance set, the fixture, and the stores.
* `supabase/schema.sql` holds the daybench schema for the shared Supabase project. It is for review only and has not been applied anywhere.

## Architecture rules in force

* All product logic lives in the portable web layer. Native capabilities sit behind the owned interfaces in `src/services`, one function signature each, so a Capacitor bridge later is a replaceable part.
* Local storage is SQLite through the store interface. The browser engine is sql.js; the exported database bytes persist in IndexedDB so a trip survives web data eviction as well as this phase allows.
* No model weights ship in the app. Parsing runs in tiers behind the parse interface: tier 1 rules, tier 2 the phone's own model through the native plugins in the tree (Android `OnDeviceAIPlugin.kt`, iOS `OnDeviceAIPlugin.swift`), and tier 3 cloud reading through the deployed `parse-document` function, which answers not configured until the Anthropic key is set.
* User facing strings live in `src/i18n/en.ts` from day one.

Internal working documents (build log, UI spec, panel design docs, mockups) are kept in an archive outside this repo.
