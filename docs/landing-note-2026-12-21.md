# Landing note for Orion (Dec 21, 2026)

Branch: `claude/predeparture-ui-1797900000`, land from the latest commit. Skip `e696ffb` and `fd5933f` as stopping points (their tests failed); the tip passes the full gate (tsc, vitest, route smoke, clutter ratchet, privacy scan).

## Needs you
1. Apply `supabase/migrations/2026-12-21-sync-annotations.sql` (marks sync with the trip by owner ruling). Then confirm a mark made on one device appears on a second, and survives a reinstall.
2. Native halves from `docs/native/ecosystem-specs.md` (widgets, Live Activity, notification actions, Wallet passes, steps, quick tile, Siri), the `PermissionsPort`, C4 native pieces (edge to edge needs `viewport-fit=cover`), and the C5 camera plugin.
3. A table for reactions and nudges (D6), then say go and the thin UI follows.
4. Update the header comment in `city-marks.ts`.

## Findings to pass on
Empty-demo accessibility notes: no `aria-hidden` on focusable controls; "Show me" uses tabIndex -1.

## Keep the fleet off these hot files
`src/style.css`, `src/ui/app.ts`, `src/ui/day-list.ts`, `src/ui/sheet-drag.ts`, `src/ui/day-drop.ts`, `src/ui/today-header.ts`, `src/ui/capture-extras.ts`, `src/ui/wallet-deck.ts`, `src/ui/stop-peek.ts`, `src/ui/peek.ts`, `src/ui/import-hub.ts`, `src/ui/toast.ts`, `src/ui/heads-up.ts`, `src/ui/undo-bar.ts`, `src/ui/states.ts`, `src/ui/zine-print.ts`, `src/ui/tuning-settings.ts`, `src/core/prefs.ts`, `src/main.ts`, `src/core/haptic-language.ts`, `src/ui/permission-ask.ts`, `src/ui/shake-undo.ts`, `src/ui/point-home.ts`, `src/ui/gallery-import.ts`, `src/ui/form-sheet.ts`, `src/ui/journey.ts`, `src/ui/city-skyline.ts`, `src/ui/day-map-maplibre.ts`, `src/ui/marks-sheet.ts`, `src/ui/face-down.ts`.

## Honest status
Sign-off withheld: device checklist, native confirmation, a real purchase test, store steps and the content fact-check are not done. See `docs/launch-verdict-2026-12-21.md` for what was viewed and what is unit-tested only.
