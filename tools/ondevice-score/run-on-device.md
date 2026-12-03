# Run the on device parse score on a real device

The harness (src/dev/ondevice-score.ts) runs the round 2 simulated
traveler corpus through the real tiered parser on the device, so tier
2 is answered by the phone's own model, and renders a plain text score
report into the page. It also stores the report on
`window.__ondeviceScoreResult` for copying out through the debugger.

No score exists until this runs on hardware. The spike environment
has no Android SDK, no Java, no Xcode, and no model; nothing in the
spike report claims a score.

Build the web assets for a device session with
`npm run build:ondevice`, never plain `npm run build`: the harness
is gated in src/main.ts behind the VITE_ONDEVICE_SCORE opt in,
which only the dev:ondevice and build:ondevice package scripts
set, so a production build excludes it entirely (neither bundled
nor reachable, whatever NODE_ENV the shell has exported). For a
local run, `npm run dev:ondevice` serves it the same way.
tests/dev-harness-guard.test.ts pins the production exclusion.

## What the run measures

- Model availability on that device, read first and printed at the
  top of the report.
- Per case: which tier answered, and per expected booking correct,
  wrong, or missed, plus unexpected bookings (precision).
- Scope: the 10 flight and stay bookings of the round 2 corpus. The
  other 12 bookings (helicopter and ferry legs, trains, transfers,
  events) are out of scope for the model tier by design and are never
  counted as failures.

## Android (Galaxy S25 Ultra)

Prerequisites: Android Studio (or the Android SDK command line tools)
on a computer, USB debugging enabled on the phone, and the phone's
AICore app up to date (Play Store: Android AICore). Gemini Nano
availability through the ML Kit Prompt API is a beta rollout: the
harness prints whatever the device reports, including downloadable or
unavailable, and that is a valid result to record.

1. In the spike worktree (or wherever this branch lands):
   `npm run build:ondevice && npx cap sync android`
2. Build and install a debug build:
   `cd android && ./gradlew installDebug`
   (or open the android folder in Android Studio and Run).
3. Open Improv Itinerary once normally and confirm it loads.
4. Attach Chrome remote debugging: on the computer, open
   `chrome://inspect`, find the app's WebView, click inspect.
5. In the WebView console, run:
   `location.assign('/?ondevice-score=1')`
   The app reloads into the harness instead of the normal UI.
6. Wait for the run to finish (11 cases, each may take seconds while
   the model works). The page shows the full report as plain text.
7. Copy the report: select the page text, or in the console run
   `copy(window.__ondeviceScoreResult)`, then paste it into the spike
   report's results section or a new dated file beside it.
8. To leave the harness, run `location.assign('/')` in the console or
   reinstall; the flag is only the URL, nothing is persisted.

## iOS (Apple Intelligence iPad or iPhone 15 Pro and later)

Prerequisites: a Mac with Xcode 26, the device on iOS 26 with Apple
Intelligence enabled (Settings, Apple Intelligence), and the app
signed for the device (a Codemagic build with the device registered,
or a local Xcode run).

1. `npm run build:ondevice && npx cap sync ios`
2. Open ios/App in Xcode 26, pick the device, Run. First build also
   settles whether the app target discovers OnDeviceAIPlugin (see the
   build note at the top of ios/App/App/OnDeviceAIPlugin.swift).
3. Open the app once normally and confirm it loads.
4. Attach Safari Web Inspector: on the Mac, Safari, Develop menu, the
   device, the app's page. (The device needs Web Inspector enabled:
   Settings, Safari, Advanced.)
5. In the inspector console, run:
   `location.assign('/?ondevice-score=1')`
6. Read and copy the report exactly as in the Android steps 6 and 7.

## Reading the result

- `Model availability: available` is the only state in which tier 2
  numbers mean anything. Any other state means the run scored tier 1
  alone, and the report says so on its last line.
- A booking counts correct only when identity and every expected
  field match. Wrong means the identity matched and a field differed;
  the differing fields are printed. Unexpected bookings are the
  precision signal: anything the pipeline produced that the corpus
  does not contain.
- Compare against the tier 1 only baseline from the round 2 ingestion
  report: 0 of the 10 in scope bookings correct (the Besqala stay
  imported with errors; the rest missed).
