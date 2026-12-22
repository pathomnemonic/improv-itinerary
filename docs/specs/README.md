# Specs index (Dec 22, 2026; the four B and D specs (teaching empty states, window seat, zine, D9) carry an As built section)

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

F1 to F21 now also have one file each (`F<n>-<name>.md`, below), extracted from the batch files; the batches keep the shared rules in their headers, so read a batch header once. If a per-item file and its batch ever differ, the batch is the original and the item file should be brought back in line.

- `F1-fog-of-war-counts-only.md`: Fog of war (counts only)
- `F2-permissions-center-native-halves-c10.md`: Permissions center, native halves (C10)
- `F3-lost-phone-restore-backend.md`: Lost phone restore, backend
- `F4-missed-check-in-backend-opt-in.md`: Missed check in, backend (opt in)
- `F5-self-healing-data-pipeline.md`: Self healing data, pipeline
- `F6-native-halves-for-the-glance-card-and-wi.md`: Native halves for the glance card and widgets (A3, D9, living glance)
- `F7-device-test-farm-and-performance-budget.md`: Device test farm and performance budget
- `F8-free-tier-cost-review.md`: Free tier cost review
- `F9-tap-in-at-a-stop-audit-item-and-arrival-.md`: Tap in at a stop (audit item) and Arrival moment (C6 native half)
- `F10-camera-and-scanning-plugins-c5.md`: Camera and scanning plugins (C5)
- `F11-photos-plugin-c7.md`: Photos plugin (C7)
- `F12-sensors-and-system-surfaces-c8.md`: Sensors and system surfaces (C8)
- `F13-notifications-as-a-product-c9.md`: Notifications as a product (C9)
- `F14-haptics-and-sound-b9-haptic-maps-delight.md`: Haptics and sound (B9, haptic maps, delight pieces)
- `F15-shared-trip-space-backend-d6.md`: Shared trip space backend (D6)
- `F16-the-nightly-trip-film-encoder-d8.md`: The nightly trip film encoder (D8)
- `F17-city-personality-content-b3.md`: City personality content (B3)
- `F18-trip-book-pages-and-the-printable-zine-b.md`: Trip book pages and the printable zine (B8, keepsake)
- `F19-teaching-empty-states-and-the-window-sea.md`: Teaching empty states and the window seat view
- `F20-release-gate-list-the-fleet-carries-nati.md`: Release gate list the fleet carries (native)
- `F21-map-tiles-and-open-data-only-rule-from-t.md`: Map tiles and open data only (rule from the cost review, applies to fog, C3, folding map, offline map art)

