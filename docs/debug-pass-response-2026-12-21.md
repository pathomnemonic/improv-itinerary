# Response to the Dec 20 debug pass (`docs/debug-pass-2026-12-20.md`)

Worked Dec 21, 2026 on branch `claude/amazing-brown-tkzqui`. Every fix carries a proving test. Gate on the last commit: `npx tsc --noEmit` clean, full suite passing, privacy scan clean, route smoke clean at phone and 1440, visual baselines clean.

## Needs Orion before anything ships

1. **Apply `supabase/migrations/2026-12-21-iap-purchase-binding.sql`** (new table `daybench.iap_transactions` and function `daybench.pro_apply_purchase`). It is NOT applied until Orion says so.
2. **Then redeploy `improv-iap-verify`.** The new function body calls `pro_apply_purchase`; deploying it before the migration makes every purchase verification fail.
3. Optional function env vars: `IAP_ALLOW_SANDBOX` (default allow; set `false` after App Review) and `IAP_REQUIRE_ACCOUNT_TOKEN` (default required).
4. The branch's commits since main's `9f369ef7` need landing (adds the `jsdom` dev dependency, PNG visual baselines, a non-blocking baseline CI step).

## Status by finding

| # | Status | Notes |
|---|---|---|
| C1 | Fixed | One transaction, one claimant; expiry is `greatest(existing, new)`, never additive. New RPC, separate name from `pro_grant`. Cannot confirm from the tree whether a second `pro_grant` overload exists live. |
| C2 | Fixed | Server compares Apple's `appAccountToken` to the Supabase user id; client now sets it (`applicationUsername`, obfuscator off) and refuses to buy while signed out. See disagreement below. |
| H1 | Fixed | Device-only settings (`day-track:`, `calfeed-`, `sync-journal:`, `account-sync`) never enter a backup; old files carrying them are skipped on restore. |
| H2 | Fixed | The lazy vault wrapper now exposes the lock interface (`unlock`, `lock`, `isUnlocked`, biometric status). |
| H3 | **Not changed: owner decision** | "Forgot PIN" reset may be intended recovery. Options: require biometric or account re-auth first, or add an attempt counter. |
| H4 | Fixed | Replan clamps the gap start to now. |
| H5 | Fixed | Track recording only runs for the real today, and re-targets or stops when the day changes. |
| H6 | Fixed, configurable | See disagreement below. |
| M1, M2 | Fixed | Failed verification is now reported in plain words; restore tries every product. |
| M3 | Fixed | Undo puts back rows the import removed. |
| M4 | Fixed | `applyImportPlan` is all or nothing: a new trip is deleted, an existing trip is restored from a snapshot. |
| M5 | Fixed for file import | Events sharing a UID get distinct queue keys in the one-off .ics import. Calendar feeds deliberately keep "last printing wins" (a test depends on it), so they are unchanged. |
| M6 | Fixed | A top level idea sent as dropped is a requested removal. |
| M7 | Fixed | Replan skips ideas closed on the day. |
| M8 | Fixed | An untimed locked block stays out of the AI replan request, so valid proposals can pass. |
| M9 | Fixed | A kept block stretched past its span is rejected (engine and its byte-identical edge function copy). |
| M10 | Settled, no code change | The repick runs once and reads the final zone, so there is no loop. For zones about 22 hours apart neither day's own clock matches its date; the day stays and reads as not today there, which is true in its place. Pinned in `tests/today-repick-zone-date.test.ts`. |
| M11 | Fixed | A password sign in applies the returned session and retries a failed boot init first. Magic link, Google and Apple return through the auth listener or deep link and are not changed. |
| M12 | Fixed | A failed sync store start turns the gate off and can be retried. |
| M13 | Fixed | Attach that crosses a lock is taken back; delete that already happened is reported as done. Link is unchanged (metadata only). |
| M14, M15 | Open: native, Orion | Kotlin wallpaper resolve-before-set; 16:9 raster for a 19.5:9 canvas. |
| L1 | Fixed | Entitlement cache ignores a snapshot whose `until` has passed. Per-user binding of the cache is not done. |
| L2 | Fixed | Every top level object in a reply is a candidate. |
| L3 | Fixed | Plan day card filters dropped items before ordering. |
| L4 | Fixed | Replan bench pool uses branch-visible items. |
| L5 | Fixed | `allByTrip` asserts the collection in both stores. |
| L6 | Fixed | Each start owns a generation, a late native id from a stale start is cleared, and a stop clears every live id. `tests/watcher-race.test.ts`. |
| L7 | Fixed | The error log records only `#/` app routes, without query. |
| L8 | Fixed | A select or upsert refused for a missing column (42703, PGRST204) falls back to the envelope columns for that collection for the session. `tests/sync-missing-column.test.ts`. |
| M16 | Fixed | Failed restore removes what it wrote and returns a plain failure. |

## Where I disagree or qualify

- **H6 severity.** Apple App Review and TestFlight buy in the sandbox, so refusing sandbox receipts outright would fail review. Minting a sandbox purchase needs an App Store Connect sandbox account or a TestFlight invite, and sandbox subscriptions expire in minutes, so real exposure is lower than "high". Implemented as a switch (`IAP_ALLOW_SANDBOX`), granted with source `apple-sandbox`; flip it to `false` once review is through.
- **C2 caveat.** Offer-code redemptions made outside the app carry no account token and are refused while `IAP_REQUIRE_ACCOUNT_TOKEN` is on. If offer codes are planned, that is an owner decision.
- **H3.** A decision, not a defect, until the owner says otherwise.

## Also changed Dec 21 (not from the report)

- Today no longer shows "Leave by: Travel time unknown" with a red "Check the travel time" button. When travel time is unknown the row, the warning and the button are gone; the Next line carries the stop. The airport card likewise omits an unknown Leave by row.

## Fleet settlement (`docs/fleet-audit-settlement-2026-12-20.md`), folded in

C1 is confirmed live (no `pro_grant` overload accepts `p_until`), so the new `pro_apply_purchase` path is the fix and the migration is required.

| Fleet item | Status | Notes |
|---|---|---|
| F-N1 verify catch-all 400 | Fixed | Now 500. Redeploy with the function. |
| F-N2 `mergeImportPlans` drops delta | Fixed | Delta kept when either part carries it. |
| F-N3 WebView leak, both rasterizers | **Open: native, Orion** | Needs a load timeout that destroys the view; I cannot compile or run Kotlin here. |
| F-N4 second part's day note dropped | Fixed, with a qualification | The JSDoc documents first-wins, so it was a documented rule; I changed it to keep both notes (appended when different) to match the parser's own same-date merge. Revert if first-wins was intended. |
| F-N5 replan undo leaves a timeless anchor | Fixed | The undo entry records the original kind and undo restores it. |
| F-N6 default `dpr` mismatch | Fixed | One dpr used for the SVG and the bitmap size. |
| F-N7 theme watchers before error capture | Fixed | They now run right after capture is installed. |
| F-N8 boot retry duplicates | Fixed | `startUpdateChecks` and `startSafetyCopy` are idempotent. |
| F-N9 dead `if (!plugin)` guards | Fixed | Removed. |
| F-N10 "daily" runs every 12 hours | **Open: native, Orion** | Rename or change the interval in `WallpaperPlugin.kt`; behaviour is benign either way. |
| F-N11 `setLockScreen` skips SVG validation | **Open: native, Orion** | Latent; same file as F-N3. |
| F-N12 unused import | Fixed | Removed. |

No fleet item disputed as a defect. F-C2 and F-C3 are the local M2 and M14.
