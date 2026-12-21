# Specs for the remaining idea items (Dec 21, 2026)

All examples are fictional. Nothing here is built. Each needs a decision or a backend piece that is not this side's to make.

## Lost phone restore (#194)
Goal: on a borrowed or new phone, sign in and get the trip back with the documents vault locked.
- Web side: the existing safety copy and vault backup (`services/safety-copy.ts`, `services/vault-backup.ts`) already restore from a file; add a "Restore on this phone" entry on first run that offers a signed in restore and a file restore.
- Recovery card: printable page from the trip book route with the trip name, the sign in method (not the password) and where the backup lives.
- Needs Orion: confirm vault backups are encrypted with a key the traveler holds, and that a borrowed phone can sign out and wipe local data in one step. Device check: sign out leaves no trip data in IndexedDB.

## Missed check-in safety net (#195)
Opt in only. The traveler names one chosen contact and a daily check-in hour. If no check-in by a grace period, the contact gets a plain message with the last known stop, never a live location.
- Reuse the check-in model in location sharing and `services/collaboration.ts`; the missed case needs a server timer (Orion). The app never sends on its own without the stored consent.
- Copy rule: calm, never alarming. Free route: the contact can be told by a message the traveler sends from the app.

## Self healing data (#197)
Notice stale hours, a moved venue or a changed price and offer a fix, never apply one.
- Inputs already present: place enrichment and `placeHoursLabel`. Add a freshness date to what the app displays ("hours as of"), already partly in the forecast last good pattern.
- A change found online goes to the review queue like any import; nothing edits the plan directly. Needs a data source decision (owner).

## Handwritten layer (#199) and stickers, stamps and tape (#200)
Both are marks drawn over a stop, a ticket or a map. They need new stored data, so this is a deliberate model change in `src/core/types.ts`:
- `Annotation { id, itemId, kind: 'ink' | 'sticker' | 'tape', x, y (0 to 1), data (ink path points or sticker key), createdAt }`, own rows only, local first.
- Tests: round trip, share sanitizer must DROP annotations (allowlist, fails closed), export and restore include them, undo removes one.
- Backend: an optional sync table is Orion's call; local only is acceptable for the first release.
- Mouse and keyboard: ink with pointer events, stickers placed from a list with arrow keys; reduced motion drops the stamp animation.
Decision for the owner: ship local only, or sync with the trip.

## C5 camera as a feature: what is built, what is native
Built: scan a boarding pass or QR into the wallet, join by QR, photo of a paper itinerary (platform text detector where it exists). Native, for Fleet: a camera plugin behind an owned `CameraPort` for live point and translate (on device text recognition, offline language packs, nothing uploaded) and an arrow overlay toward a saved place using the bearing core (`core/bearing.ts`). Free route: the typed phrase packs and the photo reader already cover it. No microphone, by ruling. Device checks: translation works in airplane mode; the camera light is off the moment the screen closes; permission is asked in context through the permissions center.

## D6 live shared trip space
Exists: members, invites, comments and presence (`services/collaboration.ts`). Missing: reactions on a stop and a nudge ("running late") to the group. Both are small records tied to an item or the trip; they need a trip scoped envelope table like the annotations one (Orion), then a thin UI on the stop sheet. Rules: reactions are one emoji from a fixed set; nudges are plain text templates, rate limited, never location; both off when the sync toggle is off; neither appears in a share view. Not started, blocked on the table and a rate limit decision.
