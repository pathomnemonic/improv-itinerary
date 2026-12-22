# Launch and trip readiness verdict (final, Dec 22, 2026)

**Sign-off: WITHHELD.** Nothing below was checked on a real device, a real purchase or a store build. Headless browser checks and unit tests do not stand in for those.

## Gates still open (none can be closed from this side)
1. Device checklist (`docs/device-checklist.md`) run on real phones.
2. Native confirmation: permission prompts, haptics, widgets, notifications actions, Wallet, share targets.
3. A real purchase test end to end.
4. Store steps: listing, legal pages, signed builds (Orion).
5. Content fact check of the Essentials, money and entry rules (each is a source, not a verification).

## Status against main
- Main head is `cabca796` plus the specs landing `175fbb04` (the per item spec files and index from `23339f0`, documentation only, byte for byte; Orion's gates: tsc clean, 8,374 of 8,374, privacy scan clean).
- Earlier landings: `911195a` (branch up to `2d2449d`), `b0a33584` (`3f15ed9`, L6/L8/M10) and `cabca796` (this verdict).
- `a5d1d6a` (design settlements) landed as `a9129040`, merged three ways with main's audit spot fixes. The offline map route was then viewed at 390 and showed a bug (the scroll ran before the page finished filling in); fixed and viewed again, to land. The token surfaces (discover, archive, carry days) are still not viewed in a browser.
- Gate on my branch tip: tsc clean, 772 files, 8,382 tests, route smoke, clutter ratchet and privacy scan clean; real-touch gesture smoke clean at 390 and 820 widths.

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
