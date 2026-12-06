# Live transit

Open GTFS Realtime feeds that need no account and no key feed the transit line under a day, and a long delay feeds Adjust my day.

- Registry: `src/data/transit-live-registry.ts`, the only list. Add a city by adding one entry. Paid or key feeds are out by rule.
- Decoder: `src/core/gtfs-rt.ts`, a small protobuf reader (trip updates and alerts). Checked against a real MBTA feed. Bad bytes give an empty feed, never an error.
- Service: `src/services/transit-live.ts`. One answer per leg: live (next departures, stated delay, named alerts) or timetable with the reason, shown in plain words.
- A live line needs two things: a live feed and a timetable leg from `src/data/gtfs-registry.ts` for the same city. Today both exist for Boston and New York City only. Helsinki, Amsterdam and Oslo have live feeds but no timetable leg yet, so they show nothing until a static feed is added.
- Web or phone: Boston, Helsinki, Amsterdam and Oslo feeds send no open cross-origin header (or need a client header), so only the native build reads them; the web build shows "Timetable only: live times load in the phone app." New York City works on the web.
- Replanning: an agency stated delay of 10 minutes or more raises the "running behind" figure in Adjust my day for that day. A delay is never guessed from times alone. The figure is set when the Itinerary view has loaded the day's transit legs.

Needs Orion: a small CORS proxy (or edge function) would let the web build read the native-only feeds; static feeds for Helsinki, Amsterdam and Oslo; real-device check.
