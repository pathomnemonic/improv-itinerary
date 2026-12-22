# Launch and trip readiness verdict (final, Dec 22, 2026)

**Sign-off: WITHHELD.** Nothing below was checked on a real device, a real purchase or a store build. Headless browser checks and unit tests do not stand in for those.

## Gates still open (none can be closed from this side)
1. Device checklist (`docs/device-checklist.md`) run on real phones.
2. Native confirmation: permission prompts, haptics, widgets, notifications actions, Wallet, share targets.
3. A real purchase test end to end.
4. Store steps: listing, legal pages, signed builds (Orion).
5. Content fact check of the Essentials, money and entry rules (each is a source, not a verification).

## Status against main
- Everything of mine is landed. Landings in order: `911195a` (branch up to `2d2449d`), `b0a33584` (L6, L8, M10), `cabca796` (this verdict), `175fbb04` (per item specs), `a9129040` (design settlements, merged with the audit spot fixes), `e15992a1` (jet lag westbound 23:00, offline route scroll settle, status line) and `865d75ae` (past trips rows and carry days strip after the rendered check), `b75af413` (this status line) and `36ea3309` (past trips rows at 200% text).
- Orion's gates on the last landing: tsc and production build clean, 8,410 of 8,411 tests (the one failure is the known timing flake, green on its own), pages looked right at phone, tablet and desktop, privacy scan clean.
- Rendered checks owed and done: offline route (390), Discover collections, Past trips, carry days (390 and 820, synthetic touch). Past trips rows were also viewed at 200% text and in the midnight palette (390). Not viewed: the remaining palettes, tablet and desktop at 200% text, and carry days on a real finger.

## Verdict
The web layer is ready for the Dec 27 trip as far as headless browser checks and unit tests can show. It is not signed off: nothing below has been run on a real device, a real purchase or a store build.

## Viewed in the rendered app
Phone width: C1, C2, A1, B3 skyline and tile texture, B7, C3 sky, C4 large titles, D5 mode chip, Mark up sheet (390 only). Tablet and desktop: Today quick bar and sheet at 820 and 1440 (a layout bug was found and fixed), A1 at 820. At 1440 the map behind the sheet is blank in the harness (tiles blocked), so the wide-screen map is not judged.

## Unit tested only, never seen
B4 rail draw-in, B6 sheet grow, C3 flythrough, C6 presence, C8 face-down Quiet, haptic maps and sounds, arrival rise, other skyline textures, D5/B7/C3/B3 at tablet and desktop widths, marks at tablet and desktop, reactions and nudges (a simulated two-account test passes; never on two real accounts or devices), L6 and L8 (fake plugin and fake client only).

## Not built, with reason
- C5 camera (point, translate, arrow overlay): needs a native camera and text plugin behind an owned interface (Fleet).
- #194 lost-phone restore, #195 missed check-in, #197 self-healing data: backend or native work and an owner privacy decision; specs in `docs/ideas-specs-2026-12-21.md`.
- B2 signature typeface: the owner's. #205 vetoed. Microphone features removed by ruling.
- Native halves of widgets, Live Activity, actionable notifications, watch taps, Siri: specs in `docs/native/ecosystem-specs.md`.

## Known notes for the trip
- At a stop, Today folds the rest of the day behind "The whole day"; the time slider is inside it.
- Migrations `2026-12-21-sync-annotations.sql` and `-annotations-delete.sql` were applied live by Orion.
- M10 (zones about 22 hours apart): the day stays and reads as not today there; accepted.

## What closes sign-off (owners)
1. Device checklist (`docs/device-checklist.md`) on real phones: Orion/owner.
2. Native confirmation: prompts, haptics, widgets, notification actions, Wallet, share targets: Orion.
3. A real purchase test end to end: Orion/owner.
4. Store steps: listing, legal pages, signed builds: Orion.
5. Content fact check of Essentials, money and entry rules: owner.
6. Live two-account, two-device check of reactions, nudges and marks.
Sign-off stays WITHHELD until those are confirmed by their owners.
