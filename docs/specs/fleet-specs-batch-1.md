# Fleet specs, batch 1

For the Fleet items on `docs/launch-list-2026-12-21.md`. Each spec says what to build, where it lives, what it must not do, and how it is proven. A spec never adds a field to `src/core/types.ts`: if one needs a field, the spec names it as a request to me and the fleet waits on that single change, which I make first. All fixtures and examples are fictional and generic. Device checks are release gates, not build gates.

Every spec shares these rules: native capability behind an owned interface in `src/services/capabilities.ts` with a web fallback and a fake for tests; a test per behaviour; `bash scripts/scan-personal.sh` clean; no copy that says coming soon (`tests/no-unbuilt-copy.test.ts`); spacing and type on the existing tokens (`tests/design-ratchet.test.ts`).

---

## F1. Fog of war (counts only)

**What.** A map layer and a Trip tab line that show how much of a place the traveler has been to, as counts: "6 places in this city", "2 neighbourhoods". Never a percentage, a level, a streak or a bar. The map is lightly misted where nothing has been visited and clears where something has.

**Where.** New `src/core/fog.ts` (pure: stops and arrival events in, `{ places, areas }` per city out), new `src/ui/fog-layer.ts` (a MapLibre layer that draws the mist as a soft overlay; one function `mountFog(map, counts)`), one mount in the day map file, one line on the Trip tab. Visited is derived from what already exists: items marked done and arrival check-ins. No new stored field and no location history by default.

**Battery.** The default build adds no continuous location use. Any optional breadcrumb is a separate setting, off by default, sampled at most once every 5 minutes while moving and never while still, stopped by low battery. The design target is about 4 percent a day; the ceiling is 5 percent, proven on a real phone before ship (release gate).

**Must not.** Show a percentage or a rank. Upload visited places. Run in the background without the setting on.

**Proof.** Unit tests for `fog.ts` including empty, one city, many cities, a repeat visit counted once. Route smoke clean at phone, tablet, desktop. A baseline refresh for the Trip tab and day map if they change. Release gates: build 18 device check and the battery measurement.

---

## F2. Permissions center, native halves (C10)

**What.** The web side (mine) owns one registry of permissions and their copy. The native side supplies the real state and the request call for each.

**Interface (add to `src/services/capabilities.ts`).**

```
type PermissionName = 'camera' | 'location' | 'notifications' | 'photos' | 'microphone' | 'contacts' | 'motion' | 'calendar';
type PermissionState = 'granted' | 'denied' | 'prompt' | 'limited' | 'unavailable';
interface PermissionsPort {
  state(name: PermissionName): Promise<PermissionState>;
  request(name: PermissionName): Promise<PermissionState>;
  openSettings(): Promise<void>;
}
```

**Build.** A Capacitor implementation of `PermissionsPort` over the existing plugins, a web implementation over the Permissions API where it exists (`unavailable` where it does not), and a fake for tests. `limited` is iOS limited photo access and Android selected photos. `openSettings` deep links to the app's system settings page.

**Must not.** Request anything on app start or when the port is only queried. `state` never prompts.

**Proof.** Tests with the fake for each state transition; the Capacitor implementation compiled on Codemagic. Release gate: a real device walk through each prompt on iOS and Android.

---

## F3. Lost phone restore, backend

**What.** A traveler prints one recovery card (a code). On a borrowed phone they enter the code and get their trips and tickets back, decrypted only on the device.

**Backend.** One table `daybench.recovery_blobs` (id, owner, ciphertext, created) and two edge functions: `recovery-put` (signed in, stores one encrypted blob per user, replaces the old one) and `recovery-get` (by blob id plus a proof derived from the code; rate limited; returns ciphertext only). The key is derived from the code on device and never sent. Free tier only: one small row per user, no file storage service. Migration is a SQL file Orion applies; it is not applied until he says so.

**Client (mine).** The flow and the card. Fleet supplies the functions and the migration, with tests against a local Supabase if available or a fake.

**Must not.** Store plaintext. Return anything for a wrong proof except a uniform failure. Allow unlimited guesses.

---

## F4. Missed check in, backend (opt in)

**What.** A traveler picks one contact and a check in window. If they miss it, the contact gets one message with the last stop and today's plan.

**Backend.** A scheduled function that scans due check ins and sends through a free channel only: email via the existing provider's free tier or a web push to a contact who has the app. No SMS. The function sends nothing unless the traveler has turned the feature on and the contact has confirmed by link.

**Gate.** Needs the owner's sign off on the privacy copy before it ships. Build and test now; do not enable.

**Must not.** Send a location unless the traveler chose to include it. Fire on a stale device clock; use the server time.

---

## F5. Self healing data, pipeline

**What.** A script and a scheduled job that compare the bundled place hours and venue data against open map data and flag differences for review.

**Build.** `tools/enrich-place-hours*.mjs` already exist; extend them to produce a diff report (`docs/data-drift-report.md`, generated, never auto applied). Free sources only (open map data). A "last verified" date per entry is a request for me to add to the data files, not a model change.

**Free only.** Open data and the traveler's own corrections only. A metered places or reviews source is out: it would break the rule that nothing on the list may cost money to run. Say in the report which open source each field came from.

**Must not.** Overwrite data automatically or call a paid API.

---

## F6. Native halves for the glance card and widgets (A3, D9, living glance)

**What.** The web side draws one glance card (sun arc, leave by ring, route sparkline) to an image or SVG from a single function `renderGlance(state)`. Native supplies the surfaces: Android home and lock screen widget, iOS widget and Live Activity, watch complication, notification actions.

**Build.** Consume `renderGlance` output and `core/watch.ts` data (`docs/watch-companion.md`). Refresh through the existing WorkManager worker on Android and the iOS timeline provider. Same card on every surface; do not restyle it natively.

**Must not.** Poll location. Show a ticket number or any booking reference on a lock screen widget.

**Release gate.** Compiled on Codemagic; device check on both platforms.

---

## F7. Device test farm and performance budget

**What.** CI runs the route smoke, gesture smoke and visual baselines on a real mobile browser profile where possible, and fails when cold start, interaction time or battery regress against stored budgets.

**Build.** Add timing capture to `tools/route-smoke.mjs` (cold start under 1 second on the seeded app at a throttled CPU, each route interactive under 100 ms after load on the same throttle) with a committed budget file `tests/perf-budget.json`; fail on a regression above 20 percent. Battery stays a real phone measurement (release gate).

---

## F8. Free tier cost review

One page, `docs/cost-review.md`: for every item on the launch list, one line stating whether it costs anything to run, what, and the free tier limit it relies on. Anything that needs a paid service is flagged and not built until the owner decides.
