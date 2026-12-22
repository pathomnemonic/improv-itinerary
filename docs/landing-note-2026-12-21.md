# Landing note for Orion (Dec 21, 2026)

Branch: `claude/predeparture-ui-1797900000`, land from the tip `331e823` or later (later commits are docs and tests only). Skip `e696ffb` and `fd5933f` as stopping points (their tests failed); the tip passes the full gate (tsc, vitest, route smoke, clutter ratchet, privacy scan).

## Merge check (done Dec 21)
`origin/main` is 4 commits ahead of the branch point and the branch is 76 commits ahead (170 files). A trial merge of main into the branch is conflict free (auto merges in `day-list.ts` and `journey.ts`); on the merged tree tsc is clean and the full suite passes (757 files, 8,214 tests). Merge, not rebase, keeps the history Orion already has.

## Merge instruction from the bug audit (handled)
Main has been merged into the branch (`6e0c10b`). `src/ui/day-list.ts` and `src/ui/journey.ts` keep main's teaching demo wiring in their empty day states (the `div.empty-state.empty-state--empty-day` wrapper, `p.empty-state__body`, and `buildDemo('empty-day', wrapper)` with its import from `./empty-demos`); everything else in those two files is the branch's. Gate on the merged branch: tsc clean, 758 files and 8,215 tests pass, route smoke clean, clutter check and privacy scan clean. Landing is now a fast forward of main.

## Needs you
1. Applied already (per Orion): `2026-12-21-sync-annotations.sql` and `2026-12-21-sync-annotations-delete.sql`. Still to confirm on real accounts: a reaction, a nudge (and its read stamp) and a mark made on one device appear on a second, and confirm a mark made on one device appears on a second, and survives a reinstall.
2. Native halves from `docs/native/ecosystem-specs.md` (widgets, Live Activity, notification actions, Wallet passes, steps, quick tile, Siri), the `PermissionsPort`, C4 native pieces (edge to edge needs `viewport-fit=cover`), and the C5 camera plugin.
3. D6 UI is built over your tables (`331e823`). A simulated two account test passes (`tests/stop-social-two-accounts.test.ts`); the live two device check is yours: react and nudge from account A, see both on B, mark the nudge read, and toggle the reaction off.
4. Update the header comment in `city-marks.ts`.

## Findings to pass on
Empty-demo accessibility notes: no `aria-hidden` on focusable controls; "Show me" uses tabIndex -1.

## Keep the fleet off these hot files
`src/style.css`, `src/ui/app.ts`, `src/ui/day-list.ts`, `src/ui/sheet-drag.ts`, `src/ui/day-drop.ts`, `src/ui/today-header.ts`, `src/ui/capture-extras.ts`, `src/ui/wallet-deck.ts`, `src/ui/stop-peek.ts`, `src/ui/peek.ts`, `src/ui/import-hub.ts`, `src/ui/toast.ts`, `src/ui/heads-up.ts`, `src/ui/undo-bar.ts`, `src/ui/states.ts`, `src/ui/zine-print.ts`, `src/ui/tuning-settings.ts`, `src/core/prefs.ts`, `src/main.ts`, `src/core/haptic-language.ts`, `src/ui/permission-ask.ts`, `src/ui/shake-undo.ts`, `src/ui/point-home.ts`, `src/ui/gallery-import.ts`, `src/ui/form-sheet.ts`, `src/ui/journey.ts`, `src/ui/city-skyline.ts`, `src/ui/day-map-maplibre.ts`, `src/ui/marks-sheet.ts`, `src/ui/face-down.ts`.

## Honest status
Sign-off withheld: device checklist, native confirmation, a real purchase test, store steps and the content fact-check are not done. See `docs/launch-verdict-2026-12-21.md` for what was viewed and what is unit-tested only.
