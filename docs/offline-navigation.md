# Step by step walking guide (offline)

Route `#/trip/:id/go/:itemId`, opened from "Step by step, works offline" in a stop's detail.

- The leg between the previous stop (or the device position for a first stop) and this stop is routed once on the free OSRM foot profile with turn by turn steps, and kept in the device's route cache (`src/services/day-route.ts`). After one visit with a connection it opens with no signal.
- Follow me reads the position every 5 seconds, only after the tap. Next turn, distance to it, distance and minutes left, a rough-position note when accuracy is poor (`src/core/navigation.ts`, `src/ui/navigate.ts`).
- Off route needs two fixes in a row beyond 50 m (wider when the position is rough). It offers Recalculate, which needs a connection and says so if it fails.
- Not built: a map inside the guide, voice, rerouting without a connection, tiles along the route (see `docs/offline-tiles.md`: no free source allows saving tiles yet).
