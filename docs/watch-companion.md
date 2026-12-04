# Watch companion

Written Dec 4, 2026. This is the decision, the design, and the build list for the Improv Itinerary watch companion. The pure data core is built and tested (`src/core/watch.ts`, `tests/watch.test.ts`). The faces are mocked in `docs/watch/faces.html` (open it in a browser; it uses the app's own tokens). The native watch app is not built. It needs Xcode and a device, which this repo's agents have not had. Section 7 is the fleet's build list.

## 1. The decision

**The watch is a glance, not a second app.** A traveler looks at a wrist for two seconds, often with a bag in the other hand, in sun, in a crowd, with a dying phone in a pocket. The phone does planning. The watch answers four questions and nothing else:

1. What is next, and how long until it starts?
2. What am I in the middle of, and how long is left?
3. Is it time to leave?
4. What number do I dial for help here?

It does not edit the plan, show the plan, show bookings, show money, show documents, or list the bench. The phone is one tap away for all of that. This is the same "Next card" idea the Today view already has, made smaller and quieter.

What we deliberately leave out, and why:

- **No plan editing on the wrist.** Bookings never move in reflow, and a change to the day is a decision that wants the phone's review flow. A dropped block from a wrist tap in a taxi is how a day gets damaged by accident.
- **No full day list.** A scrolling list on 40mm is a worse phone. The day path stays on the phone.
- **No maps or turn by turn.** The system maps do this better, and the leave by moment is the planning half of that.
- **No own network.** The watch never talks to Supabase. It receives a plan from the phone and works without either device online.

## 2. How it works, in one paragraph

A watch face cannot run this app's TypeScript, and a complication is only ever a timeline the OS plays back. So the phone precomputes the whole day: `buildWatchPlan` emits a gapless run of **frames**, each the correct face for a window of real time, and sends the plan across (WatchConnectivity on iOS, the Data Layer on Wear OS). The watch picks the frame whose window holds its own clock (`watchFaceAt`). Because every instant is an absolute UTC time converted on the phone from the trip's zone, the watch needs no time zone logic and cannot show a time an hour wrong. This is why it keeps working with the phone out of Bluetooth range, in a tunnel, or after the phone dies.

## 3. The data contract

`WatchPlan` (version 1), built by `src/core/watch.ts`. The shapes there are the truth; this table says what they mean.

| Field | Meaning |
| --- | --- |
| `validFromUtc`, `validUntilUtc` | the one local day this plan may be shown as current |
| `frames[]` | gapless, each `[fromUtc, untilUtc)` with `phase` (`before`, `now`, `between`, `leave`, `done`), `current`, `next`, `targetUtc`, `targetKind` (`leave`, `start`, `end`), `blocksLeft` |
| `state` | `today`, `upcoming`, or `missing-day`; the last two carry no frames and show the placeholder |
| `help` | the local emergency number and place, or null |

Rules the build must keep:

- **Freshness.** Outside `[validFromUtc, validUntilUtc)` the only honest face is the placeholder ("Open Improv Itinerary on your phone"). A yesterday's plan never poses as today's. Native code reimplements `watchFaceAt` exactly; the tests pin the rule.
- **An allowlist, field by field.** The payload carries title, kind, time label and instants, the trip title, and the help card. It never carries booking references, prices, addresses, notes, documents, people, or ids. `tests/watch.test.ts` has a sentinel test for this. Widen it only as a deliberate privacy decision, never to fix a layout.
- **Hide titles.** The glance's hide titles setting applies here too: blocks are named "Stop", "Booking" or "Idea".
- **A block with no stored end** runs until the next block starts. The watch does not invent a duration.
- **Leave by is the caller's.** The core takes a `leaveByMin(item)` function so it stays pure; the app shell passes the real leave by calculator (`src/core/leaveby.ts`). Without one, no leave frames exist and the watch never says "Time to leave". It must not guess.
- **Frame cap.** More than 96 frames means the day is malformed; the plan carries none and the watch shows the placeholder.

## 4. The faces

Mocked in `docs/watch/faces.html`. All colors are the app's tokens (`docs/design-language.md`), on a deeper ground `#071c24` so the screen melts into the bezel on OLED.

| Face | When | Shows | Color |
| --- | --- | --- | --- |
| Next | `before`, `between` | minutes to go in a progress ring, the block, its start time | amber ring (`--amber-bright #ffb84d`): what is ahead |
| Now | `now` | minutes left in a draining ring, the block, "Then ..." one quiet line | leaf ring `#8fd19e`: fixed and in progress |
| Leave | `leave` | "Time to leave", the block, its start, a "Got it" pill | full bleed amber, ink `#241a08`: the one loud face |
| Done | `done` | a full ring, "Nothing left today" | leaf |
| Help | long press on any face | the number at 48px, the place, a Call button | coral `--action-fill #b73a28`, the app's one primary |
| Placeholder | no fresh plan | the trip title if known, "Open Improv Itinerary on your phone" | muted |

Complications: circular (countdown and a word), rectangular (block title, time, "in 40 min"), corner and inline (the same words). Same wording as the faces, from `watchHeadline`.

Contrast, computed from the mockup's colors: ink on ground 14.49, muted on ground 9.12, amber on ground 10.17, leaf on ground 9.81, dark ink on amber 9.96, secondary text on amber 6.75, cream on coral 4.77 (above the 4.5 floor). Nothing on a watch face is smaller than 11px equivalent, and the Call and Got it targets are over 44pt tall.

Rules for any watch screen:

- One idea per screen. The countdown is the largest thing; the block name is the second.
- A rest face is quiet (muted ink, no motion). Only `leave` fills the screen, because only `leave` should make the wearer look.
- Color is never the only signal: every state has its word.
- Respect Dynamic Type and Reduce Motion. Rings animate on a spring only when motion is allowed (the tokens `--spring`, `--motion-*`); otherwise they jump.
- Countdown numbers use the OS's own timer text (`Text(date, style: .timer)` in SwiftUI) so they tick without the app running, and tabular figures so digits do not shift.
- Wording: sentence case, no exclamation marks, "Time to leave" not "LEAVE NOW!".

## 5. Haptics and alerts

One haptic per real event, never a stream: a single tap at the leave moment (the `leave` frame start), and nothing at other boundaries. The phone's existing notify service (`src/core/push-events.ts`, the leave by notice) is the source; the watch mirrors the phone's notification, it does not schedule a second one. This avoids the double buzz.

## 6. Privacy and trust

- The plan crosses devices on the user's own pairing only. No cloud hop.
- The plan is deleted from the watch when the user signs out of the phone (the glance already clears on sign out; the watch plan clears with it), and replaced, never merged, on each send.
- The help card is the one exception to "nothing from Essentials on the wrist": it carries only a number and a place, validated as digits (a malformed number is refused, not repaired). The phone's Essentials screen remains the source for wording. The country source line issue in `docs/orion-major-fixes-2026-12-03.md` item 1 applies: do not extend the help card past a number until that is settled.

## 7. Fleet build list

Do these in order. Each is one slice with its own tests.

1. **Phone side bridge (TypeScript, testable here).** Add `src/services/watch-bridge.ts` behind an owned interface like `widget-bridge.ts`: `publishWatchPlan(plan)` and `clearWatchPlan()`, a Capacitor plugin that hands the JSON to the native layer. The app shell builds the plan next to where it builds the glance (one import, one mount) with the trip zone, the hide titles setting, the real `leaveByMin`, and the help card from `src/core/emergency-contacts.ts` or `essentials-content.ts`. Rebuild and resend on any plan change, at app foreground, and at midnight of the trip zone. Tests: payload equals `buildWatchPlan` output; sign out clears; no send when no zone.
2. **iOS watchOS app (Swift, needs Xcode).** A watchOS target with a SwiftUI app and WidgetKit complications. Receive with `WCSession.updateApplicationContext` (latest value wins, which is the semantics we want) and persist the JSON to the watch's App Group. `WatchPlan` as a `Codable` struct mirroring `src/core/watch.ts`. Reimplement `watchFaceAt` and write a unit test that decodes a plan fixture generated by the TypeScript (`npx tsx` script, committed) and checks the same face at the same instants. Complication timelines come from the frame boundaries (`watchTimelineInstants`). Faces per section 4 and `docs/watch/faces.html`. Add the target to Codemagic only after it builds locally.
3. **Wear OS (Kotlin, needs Android Studio).** Same plan, Data Layer `DataClient`, Tiles and complications. Lower priority than iOS; do it after the iOS faces are on a real device.
4. **On device verification.** Check on a real watch: the leave haptic arrives once, the countdown ticks with the phone off, the placeholder appears the morning after a plan day, a zone change mid trip shows the right clock, 200% text, Reduce Motion on, a 38mm and a 49mm case. Record results in a short file; do not claim it works from the simulator alone.
5. **Later, not now.** A "Got it" that is only a local dismissal, then, if a real need shows up, acknowledgement actions queued back to the phone (never plan edits from the watch). Tomorrow's first block on the done face (needs the plan to carry a second day; a deliberate model decision, not a quiet field). Live Activity parity on the phone.

## 8. What was verified here and what was not

Verified: the core builds and passes 16 tests (phases, countdown targets, leave frames, no invented end, skipped items, upcoming and missing day, spring forward day length of 23 hours, freshness bounds, the privacy sentinel, title truncation, help number validation); `npx tsc --noEmit` is clean; the mockup renders without clipping at 176 by 215 (checked by screenshot) and its contrast was computed.

Not verified: anything on a real watch. No Swift or Kotlin was written, and WatchConnectivity behavior, complication refresh budgets, and haptics are unproven. The mockup is a drawing of intent, not a render of the app.
