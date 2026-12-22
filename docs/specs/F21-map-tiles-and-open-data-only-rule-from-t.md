# F21. Map tiles and open data only (rule from the cost review, applies to fog, C3, folding map, offline map art)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

Every map feature on the launch list draws from the app's own tile source: self hosted Protomaps on Cloudflare R2's free tier. No feature may call `tile.openstreetmap.org` or any metered places or geocoding service. Facts about today's code the fleet should fix as part of this:

- `src/ui/day-map.ts` falls back to `https://tile.openstreetmap.org/{z}/{x}/{y}.png` when `VITE_TILE_URL` is unset (the Leaflet path). Make the production build always set `VITE_TILE_URL` (and `VITE_TILE_ATTRIBUTION`) to the R2 Protomaps source, and make the fallback fail closed (a plain blank background with the attribution line) instead of reaching the public OSM server.
- `src/services/ofm.ts` and the MapLibre path use OpenFreeMap today; move them to the same R2 source once it is live, behind the same `ofm://` offline protocol, and keep the offline pack tests green.
- `src/parse/geocode.ts` uses the public Nominatim service; it has a strict usage policy (one request a second, no heavy use). Keep it rate limited and user initiated, or move to a self hosted source; say which in the cost review.
- `src/core/tile-policy.ts` stays as the guard: bulk downloads only from a host that allows them.
