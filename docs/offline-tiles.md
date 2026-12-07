# Offline map tiles

The map is MapLibre GL drawing OpenFreeMap vector tiles (`src/ui/day-map-maplibre.ts`, `src/services/ofm.ts`). Leaflet with raster tiles stays as the fallback when WebGL is unavailable.

Two tile sources, never mixed in one view.

- **Online map:** OpenFreeMap's `liberty` style, fetched through the `ofm://` protocol (`ofm://t/z/x/y` tiles from the network). Style, fonts and sprites are cached on first use in Cache Storage (`improv-ofm-v1`, `ofm://a/...`, cache first) so a map that was opened once draws labels offline. `VITE_TILE_URL` and `VITE_TILE_ATTRIBUTION` still configure the Leaflet fallback.
- **Offline packs:** OpenFreeMap tiles for the trip's cities, downloaded only when the traveler taps Download. OpenFreeMap's terms allow a traveler started offline download of a few thousand tiles (about 50 MB), so a pack stops at 45 MB (`OFFLINE_PACK_MAX_TILE_BYTES`) and fetches one tile at a time. Tiles are stored in the store's `settings` collection (device local, never synced) as base64 vector tile bytes. A tile that fails is skipped and counted: the pack records how many landed and never claims full coverage.

Offline, the whole map is the pack's tiles (a missing tile stays blank, it does not fall back to the network) and the pack's credit replaces the live one. Online, the whole map is live. The two are never mixed within one view.

Rules in `src/core/tile-policy.ts` still apply to any other source: the OpenStreetMap servers (`tile.openstreetmap.org`, `tile.openstreetmap.de`) are on the no-bulk list and are refused as an offline source. A pack built with no valid offline source is the no bulk variant: trip, places and documents, no tiles, with a plain note on the Offline pack card. With OpenFreeMap as the source this only happens when its style cannot be fetched (offline at build time).

Attribution: OpenFreeMap, OpenMapTiles and OpenStreetMap contributors stay visible in the map's attribution control, which has a 44px hit area.

Open for Orion: nothing blocks launch. If OpenFreeMap's terms or availability change, swap the source in `src/services/ofm.ts` (one constant block) and keep the 45 MB cap at the new provider's stated limit.
