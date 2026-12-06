# Offline map tiles

Two separate tile sources, never mixed.

- Online map: `VITE_TILE_URL` and `VITE_TILE_ATTRIBUTION`. Draws the live map one tile at a time.
- Offline packs: `VITE_OFFLINE_TILE_URL` and `VITE_OFFLINE_TILE_ATTRIBUTION`. The only server a pack downloads from. It must be a provider whose terms allow storing tiles ahead of time, with an https XYZ template and a credit. It never falls back to the online source.

Rules in `src/core/tile-policy.ts`: the OpenStreetMap servers (`tile.openstreetmap.org`, `tile.openstreetmap.de`) are on the no-bulk list and are refused as an offline source. With no valid offline source a pack is the no bulk variant: trip, places and documents, no tiles, with a plain note on the Offline pack card. Nothing is fetched.

On the map: with a connection the whole map is live. Offline, the whole map is the pack's tiles (a missing tile stays blank, it does not fall back to the live source) and the pack's credit replaces the live one.

Open for Orion: choose a provider that allows offline storage (or self host tiles) and set the two offline variables in both workflows. Until then packs carry no tiles.
