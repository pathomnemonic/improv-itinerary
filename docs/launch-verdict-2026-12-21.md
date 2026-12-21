# Launch and trip readiness verdict (Dec 21, 2026)

**Sign-off: WITHHELD.** Nothing below was checked on a real device, a real purchase or a store build. Headless browser checks and unit tests do not stand in for those.

## Gates still open (none can be closed from this side)
1. Device checklist (`docs/device-checklist.md`) run on real phones.
2. Native confirmation: permission prompts, haptics, widgets, notifications actions, Wallet, share targets.
3. A real purchase test end to end.
4. Store steps: listing, legal pages, signed builds (Orion).
5. Content fact check of the Essentials, money and entry rules (each is a source, not a verification).

## Built and landed on `claude/predeparture-ui-1797900000` (gated: tsc, 753 files, 8,177 tests, route smoke, clutter ratchet, privacy scan)
Viewed in the rendered app at phone width: C1, C2, A1 (also 820), B3 skyline and tile texture, B7, C3 sky, C4 large titles (computed transform), D5 mode chip, A6 harness.
Unit-tested only, not seen: B4 rail draw-in, B6 sheet grow, C3 flythrough, C6 presence (sample stops carry no coordinates), C8 face-down Quiet, haptic maps and sounds, arrival rise, other skyline textures.
Tablet and desktop widths were not viewed for B7, D5, C3 and B3.

## Already built earlier, found during audit
C7 photo to stop matching (`core/photo-match.ts`, EXIF, gallery review), D9 glance card (`core/glance-card.ts`, `docs/glance-card.md`), C9 web and server half (quiet hours, digest, trip mute).

## Built after the first verdict
Marks (handwriting, stickers, stamps, tape) on a stop, synced with the trip by owner ruling (`ee4e02c`, migration `2026-12-21-sync-annotations.sql` not applied until Orion applies it; sheet viewed at 390 only; never in a share view).

D6 reactions and nudges on a stop (`331e823`): fixed reactions, four fixed nudge sentences, ten minute limit, shared trips only, over Orion's live tables. Jsdom and a simulated two account test pass; never seen in a browser or on two real accounts.

## Landing
Trial merge of `origin/main` into the branch is conflict free; tsc clean and 757 files, 8,214 tests pass on the merged tree. Landing and the live two device checks are Orion's (`docs/landing-note-2026-12-21.md`).

## Not built, with reason
- C5 camera: boarding pass and QR scan exist; point and translate and the arrow overlay need a native text and camera plugin behind an owned interface (Fleet).
- #194 lost phone restore, #195 missed check in, #197 self healing data: need backend or native work and an owner decision on privacy; specs written in `docs/ideas-specs-2026-12-21.md`.
- B2 signature typeface: the owner's; #205 vetoed; microphone features removed by ruling.
- Native halves of widgets, Live Activity, actionable notifications, watch, Siri: specs in `docs/native/ecosystem-specs.md`.

## Departure on Dec 27
Web layer is in a landable state. Orion should land the branch (skip intermediate `e696ffb` and `fd5933f`, which had failing tests) and keep the fleet off the hot files listed in the hand-off note.
