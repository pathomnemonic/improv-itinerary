# Fleet specs, batch 2

Completes the Fleet items on `docs/launch-list-2026-12-21.md` that batch 1 (`fleet-specs-batch-1.md`) did not cover. The same shared rules apply: native capability behind an owned interface in `src/services/` with a web fallback and a test fake; no new field in `src/core/types.ts` (ask me, I make it once, early); fictional fixtures; scan clean; no unbuilt copy; tokens only. Device checks are release gates, not build gates. Where a native half depends on the permissions port from F2, build against the port, not the plugin.

Each item names the owned interface to add, what the web side (mine) will call, and the proof.

---

## F9. Tap in at a stop (audit item) and Arrival moment (C6 native half)

**Interface.** `ArrivalPort { watch(stops: {id: string; lat: number; lon: number; radiusM: number}[], onArrive: (id: string) => void): () => void }`. Native supplies OS geofences (Android geofencing client, iOS region monitoring), not a location polling loop. At most 20 regions active, nearest first, re-armed on app foreground and on stop changes.

**Behaviour.** Entering a region calls `onArrive` once per stop per day. The web side (mine) turns that into the stamp, the Today moment and auto complete. Tap in is the manual path: the same callback from a button.

**Battery.** Geofences only, no continuous GPS. Part of the 4 percent a day budget; measured on a real phone (release gate).

**Must not.** Upload a location. Register regions for stops the traveler has marked done or dropped. Request background location until the permissions center asks in context.

---

## F10. Camera and scanning plugins (C5)

**Interface.** `ScannerPort { scanDocument(): Promise<{ image: Blob; corners?: number[] } | null>; scanCode(): Promise<{ format: string; text: string } | null> }` and `LiveTextPort { readFrame(image: Blob): Promise<{ text: string; boxes: {text: string; x: number; y: number; w: number; h: number}[] }> }`.

**Build.** ML Kit document scanner and text recognition on Android, VisionKit and Vision on iOS, a file input plus the existing web copy-text path on web. Everything on device. The sign translate view (mine) calls `readFrame` and the phrase packs; no network.

**Must not.** Send an image anywhere. Keep a frame after the call returns.

---

## F11. Photos and microphone plugins (C7)

**Interface.** `PhotoLibraryPort { pick(opts: { multiple: boolean }): Promise<PickedPhoto[]>; recent(opts: { sinceISO: string; limit: number }): Promise<PickedPhoto[]> }` where `PickedPhoto` is `{ id, takenAtISO?, lat?, lon?, getBlob(): Promise<Blob> }`; `SpeechPort { listen(opts: { locale: string }): Promise<{ text: string }>; record(): { stop(): Promise<{ audio: Blob; seconds: number }> } }`.

**Build.** The system photo picker (limited access by default; no full library permission unless the traveler asks for it), the platform speech recognizer set to on device where it exists, a plain recorder for voice notes. `media-library.ts` already exists; extend it, do not duplicate it.

**Must not.** Read the whole library. Send audio off device. Keep recordings outside the vault folder.

---

## F12. Sensors and system surfaces (C8)

**Interfaces.**
- `MotionPort { orientation(cb): () => void; stepsToday(): Promise<number | null>; faceDown(cb): () => void }`. Includes the iOS motion permission request through the permissions port (this unblocks the tilt sheen on iPhones).
- `WalletPassPort { add(pkpassOrJwt: Blob | string): Promise<boolean> }` for Apple Wallet and Google Wallet. Passes come from `core/wallet.ts` data; the pass carries no more than the booking title, time and the code the traveler already holds.
- `QuickActionPort { register(actions: {id: string; title: string}[]): void; onAction(cb: (id: string) => void): () => void }` for Android quick settings tile, iOS home screen quick actions, and Siri and Assistant shortcuts ("What's next?", "Where's my hotel?"). The web side answers from `core/watch.ts`.
- `NfcPort { shareText(text: string): Promise<boolean>; readText(): Promise<string | null> }` for the tap to share path (same payload as the existing nearby share).

**Release gates.** Each of these needs a real phone. Build against fakes first.

---

## F13. Notifications as a product (C9)

**Build.** Extend `notify-capacitor.ts` and `alert-dispatch.ts` (E1). Action ids: `alert-open-today` (exists), `alert-running-late`, `alert-skip`, `alert-navigate`. Each action calls back into the web layer with `{ route, actionId }`; the web layer (mine) decides the effect. Android channels per trip, iOS thread identifier per trip, interruption level time sensitive only for `leaveNow` alerts and critical never. Quiet hours: the web layer passes a window in the stop's own time zone; native only schedules.

**Proof.** Extend `tests/notify-capacitor.test.ts` and `tests/alert-dispatch.test.ts`; compile on Codemagic.

---

## F14. Haptics and sound (B9, haptic maps, delight pieces)

**Build.** Add to the haptic language (`core/haptic-language.ts`, mine to define the patterns): `turnLeft`, `turnRight`, `arrived`, `stampLand`, `tearPass`. Native plays them with the Core Haptics engine (iOS) and `VibrationEffect` waveforms (Android) behind the existing `playHaptic`. Sound: `SoundPort { play(name: 'leaveNow' | 'arrived'): void }`, off by default, bundled short files under 40 KB each, honours the silent switch and the Quiet mode setting passed from the web layer. I will supply the patterns and the two sound files or the brief for them.

---

## F15. Shared trip space backend (D6)

**Build.** A presence channel per trip over Supabase Realtime (the free tier allows it): `presence` carries `{ memberId, name, color, lastStopId?, lat?, lon? }`, with `lat` and `lon` only present when that member has switched on location sharing for this trip. Reactions and nudges are rows in an existing collaboration table or one new table `daybench.trip_reactions (trip_id, item_id, member_id, kind, created_at)`; migration is a SQL file Orion applies on his own say. Conflict free merging: last writer wins per field with the field confirmations already in `relational-sync.ts`; do not add a CRDT library.

**Throttle (from the free tier cost review).** Supabase Free allows 200 concurrent Realtime connections and 2 million messages a month. So: presence and cursor updates are sent at most once per 2 to 5 seconds (default 3), only while the shared screen is open, as ephemeral broadcast, never written as rows. Unsubscribe from the channel when the screen closes or the app backgrounds. Reactions and nudges are rare, durable events and may be rows. Add a test that a burst of 100 local movements produces at most one broadcast per throttle window.

**Must not.** Broadcast location by default. Keep presence after the last member leaves for more than 60 seconds.

**Cost.** One realtime channel per open trip; stay inside the free tier's concurrent connection limit and say how many travelers that supports in `docs/cost-review.md`.

---

## F16. The nightly trip film encoder (D8)

**Build.** `FilmEncoderPort { encode(frames: Blob[], opts: { fps: number; audio?: Blob }): Promise<Blob> }`. Web: MediaRecorder on a canvas stream. Native: MediaCodec and AVAssetWriter if the web path is too slow on a mid range phone; decide on a measurement and record it. The frames come from a web renderer (mine). Output under 20 MB for a ten second film, H.264, 1080 by 1920.

**Must not.** Upload the film. Run while the phone is below 20 percent battery or off charger unless the traveler taps Make now.

---

## F17. City personality content (B3)

**Build.** Data work, no new model field: for each city already in `src/data/` add a skyline or landmark mark as a single hand drawn SVG path (viewBox 0 0 120 40, stroke only), a two color accent pair that passes contrast on all five palettes, and one texture token name from a fixed list I supply (`tile`, `waves`, `grid`, `brick`, `dunes`, `none`). Put them in a new file `src/data/city-marks.ts` keyed by the existing gazetteer city key. I review each mark in the rendered app before it lands.

---

## F18. Trip book pages and the printable zine (B8, keepsake)

**Build.** Extend `core/trip-book.ts` with `pageForDay(dayId)` returning the structure for one day page (route points, up to 4 chosen photos, weather line, the traveler's one line), and a zine layout function that places 8 pages on one letter or A4 sheet with fold lines for a single fold and cut booklet. Print CSS under `@media print` on the existing route `/trip/:id/book`. I supply the look (cover from the trip identity, page furniture). Tests: page count, ordering, empty day, missing photos.

---

## F19. Teaching empty states and the window seat view

**Build.** Two self contained UI components from a design I will attach as a short spec each when you pick them up. Empty states: five screens, one tiny interactive demo each, no coach marks. Window seat: an SVG globe with a great circle arc between two airports from `data/airports.ts`, progress by schedule time only. Both judged in the rendered app by me before landing.

---

## F20. Release gate list the fleet carries (native)

For every native item above, a release gate row in `docs/device-checklist.md` stating what to press on a real phone and what pass looks like. Orion adds them as each item lands; nothing ships to the store until its row is ticked by the owner.

---

## F21. Map tiles and open data only (rule from the cost review, applies to fog, C3, folding map, offline map art)

Every map feature on the launch list draws from the app's own tile source: self hosted Protomaps on Cloudflare R2's free tier. No feature may call `tile.openstreetmap.org` or any metered places or geocoding service. Facts about today's code the fleet should fix as part of this:

- `src/ui/day-map.ts` falls back to `https://tile.openstreetmap.org/{z}/{x}/{y}.png` when `VITE_TILE_URL` is unset (the Leaflet path). Make the production build always set `VITE_TILE_URL` (and `VITE_TILE_ATTRIBUTION`) to the R2 Protomaps source, and make the fallback fail closed (a plain blank background with the attribution line) instead of reaching the public OSM server.
- `src/services/ofm.ts` and the MapLibre path use OpenFreeMap today; move them to the same R2 source once it is live, behind the same `ofm://` offline protocol, and keep the offline pack tests green.
- `src/parse/geocode.ts` uses the public Nominatim service; it has a strict usage policy (one request a second, no heavy use). Keep it rate limited and user initiated, or move to a self hosted source; say which in the cost review.
- `src/core/tile-policy.ts` stays as the guard: bulk downloads only from a host that allows them.
