# Run the bundled model parse score on a real device

The bundled model tier (services/bundled-model.ts) gives phones with
no system model a downloaded small model: Qwen3 0.6B, no think int4,
LiteRT-LM format, 347,251,840 bytes, Apache License 2.0. Nothing
about its speed or parse quality is known until it runs on hardware.
This document is the scoring run for that tier, the sibling of
run-on-device.md (which scores the system model tier).

No score exists until this runs on a phone. The build environment
has no Android SDK, no Java, and no Xcode, so the Android plugin
(BundledModelAIPlugin.kt) has never been compiled either. The first
build below is therefore two proofs at once: that the LiteRT-LM
integration compiles, and that the tier works end to end on a phone
without a system model.

## Pick the device honestly

Use a phone that has no system model: an Android phone where AICore
does not serve Gemini Nano (most mid range and older phones), with
at least 3 GB of RAM (below that the plugin reports unsupported by
design). Scoring this tier on a flagship with a system model proves
little about the phones it exists for. Record the device model, RAM,
and Android version with the result.

## Android steps

Prerequisites: Android Studio (or the Android SDK command line
tools) on a computer, USB debugging enabled on the phone.

1. In this worktree (or wherever this branch lands):
   `npm run build && npx cap sync android`
2. Build and install a debug build:
   `cd android && ./gradlew installDebug`
   This is the first compile of BundledModelAIPlugin.kt and of the
   LiteRT-LM dependency pinned in android/app/build.gradle
   (litertlm-android 0.16.1, pinned because later versions need a
   newer Kotlin than this project's 2.2). Any compile error here is
   a finding: record it verbatim in the result.
3. Open Improv Itinerary once normally and confirm it loads.
4. Go to Settings. The section "Reading pasted confirmations" should
   read not downloaded on this device. Confirm the stated size
   (347 MB) and the WiFi wording before tapping.
5. Connect the phone to WiFi and tap the download. Watch it end to
   end: progress moves, the checking step runs, and the section ends
   at ready. Record the wall clock time for the download and whether
   progress looked truthful. If the phone is on mobile data instead,
   the download must refuse with the WiFi message; that refusal is
   part of the test, so try it once before switching to WiFi if the
   phone has a SIM.
6. Run the score harness exactly as in run-on-device.md steps 4 to
   7 (`location.assign('/?ondevice-score=1')` in the WebView
   console). The harness drives the real tiered parser; with the
   system model absent and the bundled file ready, tier 2 answers
   are the bundled model's. Record per case timings as well as the
   score lines: on a slow phone, seconds per case is the usability
   verdict, not a footnote.
7. Also paste the two synthetic notes from
   tests/parse-bundled-model.test.ts by hand through the normal
   import box (the Nordhavn Air flight note and a stay note of your
   own making in the same plain letter shape) and record what the
   review queue shows.
8. Delete the model from Settings, confirm the section returns to
   not downloaded, and paste the flight note again: the outcome must
   be the plain could not parse message, byte identical to a build
   without this tier.
9. Copy the harness report and your notes into the feasibility
   record's results section, or a new dated file beside it.

## Reading the result

- The score compares against two baselines: the system tier's
  device score (run-on-device.md) and the tier 1 only baseline from
  the round 2 ingestion report (0 of the 10 in scope bookings
  correct). The bundled tier earns its 347 MB only if it lands
  clearly above the second and within sight of the first.
- A booking counts correct only when identity and every expected
  field match, exactly as the harness already scores.
- Watch for the context limit: the bundled model's KV cache is
  1,280 tokens, and the web layer chunks at 1,000 characters for
  that reason. A case that fails only on long texts, with replies
  that stop mid JSON, points at the chunk size, and the fix is a
  smaller chunk, recorded as such.
- Engine load time matters: the first parse after opening the app
  pays it. Record the first case's time separately.

## iOS

There is nothing to run yet. The iOS plugin reports unsupported in
this build because the LiteRT-LM Swift package has to be added to
the Xcode project on a Mac first (see the note at the top of
ios/App/App/BundledModelAIPlugin.swift). iPhones with Apple
Intelligence use the system tier; older iPhones keep the rules
parser and manual entry until that Mac step is done and this
document gains an iOS section from a real run.
