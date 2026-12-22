# Window seat view (flight days)

A small porthole on a flight booking that shows the flight as a curved line across a stylised globe, with progress by the schedule. Schedule only: no live tracking, no network.

## Data
From `src/data/airports.ts` (`iata`, and add a `lat` and `lon` per airport in that file, a data addition, not a model change), the flight booking's from and to IATA codes and its depart and arrive times with time zones (existing booking fields; if either airport is not in the table, the view does not render).

## Build
- `src/core/great-circle.ts` (new, pure): `arcPoints(a, b, n)` returning n+1 `{lat, lon}` along the great circle (slerp), `bearingAt(a, b, t)`, and `progress(departISO, arriveISO, nowISO)` clamped 0 to 1 (before departure 0, after arrival 1). Handle antipodal points (return a straight meridian) and identical points (return a single point).
- `src/core/globe-projection.ts` (new, pure): orthographic projection `project(lat, lon, center)` to `{x, y, visible}` in a unit disc; centre the globe on the arc midpoint.
- `src/ui/window-seat.ts` (new): `mountWindowSeat(host, flight)`, an SVG: a disc (the globe), faint graticule lines every 30 degrees, a dotted arc, a small plane glyph at `progress`, two dots with IATA labels. Visible side only (points behind the disc are skipped).
- Where it shows: on the flight's pass in the wallet sheet and on Today while that flight is in progress, one mount each. Mine to place; you build the component and the mount points get one line each in `src/ui/app.ts` and `src/ui/wallet-deck.ts` (flag if those files are open in your branch).

## Rules
No network. No ticket number, seat or reference in the view. Plane glyph moves once a minute at most; no animation loop. Reduced motion: no motion at all (static progress). SVG text via `textContent`. Tokens only; I write `.window-seat*` rules in `src/style.css`.

## Proof
`tests/great-circle.test.ts`: known pairs (distance and midpoint within tolerance), antipodal, identical, date line crossing, progress clamping. `tests/window-seat.test.ts` jsdom: renders for a known pair, does not render for an unknown IATA, textContent only. I judge it in the browser at three widths.

## As built (Dec 22)
- `src/core/great-circle.ts` (`arcPoints`, `bearingAt`, `progress`), `src/core/globe-projection.ts` (`project`), `src/ui/window-seat.ts` (`mountWindowSeat(host, flight)` with `{fromCode, toCode, departureUtc, arrivalUtc}`, returns a handle with `destroy`). `lat` and `lon` were added to all 29 entries in `src/data/airports.ts` (a data addition, no model change).
- Two mounts, as specced: the flight's pass in the wallet deck (`ui/wallet-deck.ts`) and Today's flight detail only while the flight is in the air (`ui/app.ts`, departure at or before now and arrival after). An airport not in the table, or a missing departure or arrival time, renders nothing.
- Rules held and pinned in `tests/window-seat.test.ts`: no network, map library or animation frame in the source; the clock timer is 60 seconds or slower; reduced motion sets no timer; a planted ticket number, seat or reference never appears; labels by `textContent`; no arc point behind the disc on a long flight. Maths in `tests/great-circle.test.ts`; settlement fixes in `tests/window-seat-settlement.test.ts`.
- Viewed in a browser when built and settled. Progress is by schedule only, so it is not a live position; the copy never says it is.
- Positions cover about 140 airports now: the 29 cards plus `src/data/airport-coords.ts` (position only, no advice; a card's position wins). A flight to any other airport still shows no window; adding more is a data task.
