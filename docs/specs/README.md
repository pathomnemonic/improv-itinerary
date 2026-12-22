# Specs index (Dec 22, 2026)

Every launch-list item that needed a spec has one. B8 is `B8-keepsake-pages.md`, written Dec 21 and already built and landed from it (`src/core/trip-book.ts`, `src/ui/trip-book-pages.ts`, `tests/trip-book-pages.test.ts`). This index says where each spec is and what is built, so nothing reads as outstanding when it is not. "Built" is from the tree, not from memory.

| Item | Spec | Web half | Native or backend half |
|---|---|---|---|
| B3 city content | `B3-city-content.md` | Built | none |
| B8 keepsake pages | `B8-keepsake-pages.md` | Built, landed | none |
| Keepsake zine | `keepsake-zine.md` | Built (`zine-layout`, `zine-print`) | none |
| Teaching empty states | `teaching-empty-states.md` | Built (`ui/empty-demos.ts`) | none |
| Window seat view | `window-seat-view.md` | Built (`ui/window-seat.ts`) | none |
| D9 glance card | `D9-glance-design.md` | Built (`core/glance-card.ts`) | Native surfaces: F6 |
| F1 fog of war | `fleet-specs-batch-1.md` | Built (`core/fog-grid.ts`, `ui/fog-layer.ts`) | Release gates: device check, battery proof |
| F2 permissions, native | `fleet-specs-batch-1.md` | Built (registry, center, ask) | `PermissionsPort` native: Fleet |
| F3 lost phone, F4 missed check in, F5 self healing | `fleet-specs-batch-1.md`, `../ideas-specs-2026-12-21.md` | Not built | Backend and owner privacy decision |
| F6 widgets and glance, native | `fleet-specs-batch-1.md`, `../native/ecosystem-specs.md` | Data contract built | Native: Fleet |
| F7 device farm, F8 cost review | `fleet-specs-batch-1.md` | n/a | Orion |
| F9 tap in, F10 camera, F11 photos, F12 sensors, F13 notifications, F14 haptics | `fleet-specs-batch-2.md` | Web halves built (photo match, face down, quiet hours, haptic language) | Plugins: Fleet |
| F15 shared trip space | `fleet-specs-batch-2.md` | Built (reactions, nudges, presence) | Backend tables live; two device check open |
| F16 nightly film encoder | `fleet-specs-batch-2.md` | Built (`core/film-roll.ts`) | Native encoder if needed |
| F17 to F19 | `fleet-specs-batch-2.md` | Built | none |
| F20 release gates, F21 open map data | `fleet-specs-batch-2.md` | n/a | Orion |
| Marks (handwriting, stickers, stamps, tape) | `../ideas-specs-2026-12-21.md` | Built, synced | Migrations applied by Orion |
| Native ecosystem (#133 to #138) | `../native/ecosystem-specs.md` | Contracts built | Native: Fleet |

The batch files hold F1 to F21 in two documents rather than one file each. Splitting them is mechanical; say so if the fleet wants one file per item.
