# Live transit

Open GTFS Realtime feeds that need no account and no key feed the transit line under a day, and a long delay feeds Adjust my day.

- Registry: `src/data/transit-live-registry.ts`, the only list. Add a city by adding one entry. Paid or key feeds are out by rule.
- Decoder: `src/core/gtfs-rt.ts`, a small protobuf reader (trip updates and alerts). Checked against a real MBTA feed. Bad bytes give an empty feed, never an error.
- Service: `src/services/transit-live.ts`. One answer per leg: live (next departures, stated delay, named alerts) or timetable with the reason, shown in plain words.
- A live line needs two things: a live feed in `src/data/transit-live-registry.ts` and a timetable leg from `src/data/gtfs-registry.ts` for the same city.

## City status

| City | Static feed | Live feed | Both legs paired |
|---|---|---|---|
| Boston | Yes (MBTA) | Yes (MBTA) | Yes |
| New York City | Yes (MTA) | Yes (MTA subway) | Yes |
| Chicago | Yes (CTA) | No | No (timetable only) |
| Amsterdam | Yes (GVB, project hosted extract) | Yes (OVapi) | Yes |
| Oslo | Yes (Ruter, project hosted extract) | Yes (Entur) | Yes |
| Helsinki | Yes (HSL, direct feed) | Yes (HSL) | Yes |

All five cities with both a static and a live entry (Boston, New York City, Amsterdam, Oslo, Helsinki) pair end to end in code: the city name matches between the two registries, and the leg builder finds both. No code fix was needed for any pairing; the static registry addition for Helsinki was the only gap.

- Web or phone: the phone app reads each agency feed directly. A browser reads it through the transit proxy (a Supabase edge function, `TRANSIT_PROXY_URL` in the registry file, override with `VITE_TRANSIT_PROXY_URL`, empty turns it off), which fetches only the exact registry addresses and caches for 45 seconds. With the proxy off, only feeds that allow browsers (New York City) load on the web; the rest show "Timetable only: live times load in the phone app."
- Replanning: an agency stated delay of 10 minutes or more raises the "running behind" figure in Adjust my day for that day. A delay is never guessed from times alone. The figure is set when the Itinerary view has loaded the day's transit legs.

Still open: a real device check for Helsinki, Amsterdam and Oslo live feeds.
