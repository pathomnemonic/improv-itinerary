# Native and ecosystem specs for Orion's builds (Dec 7, 2026)

Everything here needs a device build. The web layer already exposes the data; this
file says exactly what the native side must read, build and check. Nothing below
is verified on a device. None of it needs a change to `src/core/types.ts`.

## 1. Home and lock screen widgets (task 133)

Data: `glance.json` written by `src/services/widget-bridge.ts` (`GLANCE_FILE_NAME`,
`GlancePayload` in `src/core/glance.ts`: `version`, `generatedAtISO`, `glance`).
The widget cannot run web code, so it reimplements `glanceFaceFor` (documented in
the header of `glance.ts`): show the placeholder when `generatedAtISO` is not today.

Build:
- iOS: a WidgetKit extension in the App Group container reading `glance.json`.
  Small: next stop title and time. Medium: next stop plus the one after. Lock
  screen accessory: next stop time only.
- Android: a Glance app widget reading the same file from app storage.
- Refresh: the web layer republishes on every render; ask the OS to reload the
  timeline after each write, and at the next block start.

Device checks: widget updates after an edit in the app; stale file shows the
placeholder, never yesterday's plan as today's; no booking reference appears.

## 2. Live Activity and Dynamic Island (task 134)

Data: `watchFaceAt(plan, nowMs)` in `src/core/watch.ts` returns a frame with
`phase`, `targetUtc` and `targetKind` ('leave' | 'start' | 'end'). The same plan is
written by `src/services/watch-bridge.ts`.

Build (iOS 16.1+): a Live Activity started when a frame has `targetKind === 'leave'`
within 60 minutes. Payload: `title` (next block, max 40 characters, already
trimmed by `WATCH_TITLE_MAX`), `targetUtc`, `targetKind`. Render a native timer
counting down to `targetUtc` ("Leave in 12 min") so no push is needed per second.
End the activity at `targetUtc` or when the block is done.
Android: an ongoing notification with a chronometer on the same fields.

Device checks: countdown keeps running with the app closed; activity ends when
the plan changes; nothing sensitive on the lock screen when the user turned off
lock screen previews.

## 3. Actionable notifications (task 135)

Where: the notify seam, `src/services/notify-capacitor.ts`, and
`src/services/alert-dispatch.ts` for what to say and when.

Actions on a leave-by notification: Running late, Snooze 10, Done.
- Running late: open the app at `#/trip/<tripId>/today?late=1`; the web layer opens
  Adjust my day with the delay prefilled. It never moves a booking.
- Snooze 10: reschedule the same notification 10 minutes later; no app launch.
- Done: mark the item done through a background task that opens the local store
  and calls the same repo method as the Done button, then updates the glance file.

Device checks: all three work with the phone locked and the app killed; Done
survives a relaunch; Snooze fires once.

## 4. Watch taps (task 136)

Data: the same watch plan. Haptic words (see `src/core/haptic-language.ts`):
`leaveNow` three firm taps at the leave moment; `arrival` rising tick, tick, press;
`done` one press. Turn by turn: one tap right turn, two taps left turn is the
suggested convention; the app has no turn feed for the watch yet, so this needs
the navigation follow state in `src/core/navigation.ts` (`follow`) sent over the
watch connectivity channel.

Device checks: taps land when the wrist is down; no double fire when the phone
also buzzes (the phone should hold its own haptic while a paired watch is
reachable).

## 5. Siri and Google Assistant (task 138)

Intents, answered from `glance.json` with no network:
- "What is next" answers the glance's next block title and time label.
- "Where is my hotel" answers the night's stay name and address from the lifeline
  data (`src/core/lifeline.ts` carries the stay and address).
Build: iOS App Intents with App Shortcuts phrases; Android App Actions or a
shortcut. Both read the file, never the database.

Device checks: works on the lock screen only if the user allows it; the answer is
spoken in the device language but the place names stay as stored.

## 6. Join a trip in person by QR (task 142)

The invite link comes from `create_trip_invite_link` (see
`src/services/collaboration.ts`). Native or web: render the link as a QR code on
the inviter's phone, and let the other phone scan it (the capture sheet already
has "Scan a code" through `BarcodeDetector` where the device has it, and the
scanned link lands in the box, from where the link opens the join flow).
The web build has no QR drawing library on purpose: adding one is a dependency
decision for the owner. A small, audited encoder written in the repo or a vetted
package are both fine; either way the QR must carry only the invite URL.

Device checks: scan from a second phone at arm's length in sunlight; an expired
link says so plainly.

## 7. Share into the app, native half (task 132)

Web share target is done (`public/manifest.webmanifest`, route `#/share-target`).
Native: the iOS share extension and the Android SEND intent drop text and files
into the inbox that `src/services/share-inbox.ts` drains. Nothing else is needed
in the web layer.
