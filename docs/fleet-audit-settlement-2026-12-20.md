# Fleet audit settlement — Improv Itinerary, Dec 20, 2026

Settles the GenAI fleet debug pass (six GenAI chats, Claude Opus 4.6) against the local debug pass of the same day (`docs/debug-pass-2026-12-20.md`, 32 findings). Fleet findings were taken **only** from the JSON chat exports; every fleet claim below was then verified against the actual code tree end to end (code path re-read, guards and callers checked, probes run where feasible) before classification.

**Tree:** pathomnemonic/improv-itinerary at `7f0972fc` (code identical to the local pass's audited tree; current main `bf767421` differs only in docs). Working copy verified blob for blob against the audited head's tree (1,416 blobs, 0 mismatches).

**Fleet chats settled:** sync-backup (c/02c52d08), boot-platform chat 1 (c/cb93c4c8, individual files; several files showed empty to the model, so its findings cover mainly main.ts, wallpaper.ts, the Kotlin files and the pasted MainActivity), import (c/64dc3363), today-replan (c/4807a927), purchase (c/cb52d96e), boot-platform chat 2 (c/f904ffe3, bundle). The two boot chats were deduplicated against each other.

## Tally

24 unique fleet claims: **4 confirmed and already in the local pass** (corroborating 3 local findings), **12 confirmed new** (not in the local pass), **8 refuted**.

By severity of the confirmed new findings: 0 critical, 0 high, 3 medium, 8 low, 1 trivial.

---

## CONFIRMED — already found by the local pass (fleet corroboration)

### F-C1. `pro_grant` called with the wrong signature — corroborates local C1 (critical)

Purchase chat, finding 1 (critical). Same evidence as local C1: `supabase/functions/improv-iap-verify/index.ts:145-150` sends `p_user_id`/`p_until`; the only `pro_grant` (`supabase/schema.sql:1019-1024`) takes `p_user`/`p_days`. Verified again in this settlement, including the live-database confirmation appended to C1 in the local report. The fleet's one imprecision: it left open whether PostgREST ignores or rejects the unknown parameters; the local pass's live check settles that the grant fails.

### F-C2. `verifyAndSync` silently discards the verify function's error — corroborates local M2 (medium)

Purchase chat, finding 3 (medium). `src/services/pro.ts:181-191` never inspects the invoke result; supabase-js returns HTTP errors as a value, not a throw. Same code, same scenario as local M2.

### F-C3. Kotlin `setLockScreen` resolves before the wallpaper is set, failures swallowed — corroborates local M14 (medium)

Boot chat 1, finding 1 (rated high there) and boot chat 2, finding 2 (medium); boot chat 1, finding 2 (the `cacheSvg` call in `src/services/wallpaper.ts` sequencing behind the premature resolve) is the same root, not a separate defect. Verified against `WallpaperPlugin.kt:44-59` and `:113-155`: `call.resolve()` fires immediately after `rasterizeAndSet` queues the WebView load; the real set happens in the `postDelayed` runnable whose catch body is a silent-degradation comment. Local severity (medium) stands; the fleet's high in chat 1 is not adopted — the failure is silent but bounded to one user-visible action with a working manual retry.

---

## CONFIRMED NEW — fleet only, verified against the tree

### F-N1. The verify function's catch-all returns HTTP 400 for server-side faults (medium)

Purchase chat, finding 2. `supabase/functions/improv-iap-verify/index.ts:158-161`: the final `catch` returns `json({ error: 'Something went wrong.' }, 400)` for every unexpected fault — an Apple network throw (`Apple said <status>`, :113), a JWT signing failure, a fetch rejection. 400 tells any HTTP-semantics client the request was malformed and must not be retried; these are server faults and should be 500. User impact today is masked by local M2 (the client discards all outcomes), but the contract defect is real and verified in the source.

### F-N2. `mergeImportPlans` loses the `delta` flag when only one part carries it (medium)

Import chat, finding 2. `src/parse/itinerary-json.ts:1364`: `...(first.delta && next.delta ? { delta: true } : {})`. The continuation message the app hands the traveler (`continueText`, `src/parse/trip-brief.ts:85-90`) asks for "the rest of the itinerary in the same JSON format" and never asks the AI to repeat `"update": true`; a continuation part of an update reply therefore parses with `delta` undefined (parse sets it only from `root.update === true`, :973), and the merged plan loses delta even when the first part had it. Downstream verified at `src/parse/plan-diff.ts:184`: for a non-delta plan, every planned stop on a covered date that the reply does not mention becomes a removal candidate ("Your AI left these out"), where a delta plan generates none. The merged two-part update thus shows spurious removal suggestions for every stop the second part did not repeat. Removals are unchecked by default in the review, so the loss path needs a traveler tick — medium, not high.

### F-N3. A WebView is leaked whenever `onPageFinished` never fires, in both wallpaper rasterizers (medium)

Boot chats 1 (finding 3). `WallpaperPlugin.kt:138-155` and `WallpaperWorker.kt:138-160`: `view.destroy()` exists only inside the `postDelayed` runnable inside `onPageFinished`. If the load is interrupted or the render process dies, `onPageFinished` never fires: the plugin's WebView is never destroyed (and the call has already resolved, F-C3), and the worker's latch times out at 30 s and returns retry with its WebView likewise never destroyed — so the worker path can leak one off-screen WebView per 12-hour run on a device where the load systematically fails. No timeout or fallback destruction path exists in either file. Verified by full read of both files.

### F-N4. `mergeImportPlans` keeps only the first part's day note for a repeated date (low; fleet said medium)

Import chat, finding 1. `src/parse/itinerary-json.ts:1336`: `have.note = have.note || d.note;` — a second part's note for an already-seen date is silently discarded, while the parser's own intra-file same-date merge concatenates (`:881`, `last.note = [last.note, d.note].filter(Boolean).join('\n')`). The two merges in the same file genuinely disagree, and the continuation path loses content the AI wrote. Downgraded to low because `mergeImportPlans`' own JSDoc documents first-wins ("the first title and note kept unless empty"), so this is a documented rule that is inconsistent with the sibling merge, not an accidental slip; the loss is bounded to one day note in a split reply.

### F-N5. Replan undo never restores the placed item's `kind`: an undone replacement leaves a timeless anchor (low)

Today-replan chat, finding 3. `proposeReplacement` (`src/core/replan.ts:225-232`) places the winning bench idea as `kind: 'anchor'`; the undo entries it builds (:254-284) record only `startMin`/`endMin`/`status`, and `ReflowUndoEntry` has no kind field at all. `undoReflow` (`src/core/reflow.ts:621`) restores exactly those three fields. Undoing an accepted drop-replacement therefore returns the item to `startMin: null, endMin: null, status: 'planned'` but leaves `kind: 'anchor'` — a timeless anchor wearing anchor treatment (Fixed badge, timed-section handling) instead of the bench idea it was. One fleet detail is wrong: it claimed the item "cannot be demoted back to bench through the normal UI flow because `canDemote` checks are for anchors" — in fact `item-demote` exists precisely for anchors (`src/ui/app.ts:14822-14835`), so a manual repair path exists; the undo inconsistency itself is real.

### F-N6. Wallpaper bridge and SVG renderer disagree on the default `dpr` (low, latent)

Today-replan chat, finding 2. `src/services/wallpaper.ts:44-45` computes the plugin bitmap size with `dims.dpr ?? 1`, while `renderLifelineSvg` (`src/core/lifeline-svg.ts:31`) scales the SVG's declared pixel size with `dimensions.dpr ?? 2`. A caller passing `{ width, height }` without `dpr` would get an SVG declaring twice the width/height the plugin is told to rasterize. No live path triggers it today: the only caller (`src/ui/app.ts:10058`) passes no dimensions, so both sides use the bridge default `{ width: 1080, height: 1920, dpr: 1 }` consistently. A latent interface-contract defect, distinct from local M15 (which is about the default path's aspect ratio).

### F-N7. Top-level theme/watch calls in `main.ts` run before error capture is installed (low)

Boot chat 1, finding 11. `src/main.ts:7-10` executes `applyTheme()`, `watchSystemTheme()`, `watchCalm()`, `watchDaylight()` at module level; `installErrorCapture(getErrorLog())` runs later in the same module body (after the import block, ~:60). A throw in any of the four escapes everything: no error-log entry, no boot attempt, no failure screen — a blank page. This also refutes boot chat 2's sound verdict #1 ("the error capture is installed before any other code can throw"); see the contradictions section. Low because the four calls are small DOM/media-query readers.

### F-N8. Boot retry re-runs side effects with no cleanup when the failure is late (low, narrowed)

Boot chat 1, finding 10 and boot chat 2, finding 1 (both medium; narrowed here). Traced through `boot()` (`src/main.ts:131-317`): most failures cannot reach the duplication the fleet describes — store-init failure happens before any side effect, and account/pro/vault failures are caught inside `boot()`. The reachable path is a throw in `steps.createApp`/`steps.startApp`, after `installTips()` and `startUpdateChecks()` (:248-249) and `startSafetyCopy` (~:240) have run. On retry: `startUpdateChecks` has no guard, so a second hourly `setInterval` and a second `visibilitychange` listener are added (`src/ui/update-check.ts:77-88`), and a second safety-copy timer chain starts against a fresh store. Two fleet sub-claims do not survive: duplicate tip installation is prevented by `installTips`' `installed` guard (`src/ui/tip.ts:38-39`), and "multiple store instances competing for the same database" overstates an abandoned store whose only remaining writer is the first attempt's safety-copy timer (same underlying data). Confirmed as duplicated timers/listeners on a rare path — low.

### F-N9. The dead `if (!plugin) return;` guard in the wallpaper bridge (low)

Boot chat 1, finding 6 and boot chat 2, finding 4. `src/services/wallpaper.ts` guards all three exported functions with `if (!plugin) return;`, but `registerPlugin` always returns a proxy object — never null — as the file's own comment (:19-25) explains. The guard can never fire; the platform-absence behaviour comes entirely from the try/catch blocks. Dead code that misleads a reader about where the safety lives. Harmless, verified.

### F-N10. `enableDaily` schedules every 12 hours while everything calls it "daily" (low)

Boot chat 1, finding 7. `WallpaperPlugin.kt:82-85` builds the periodic request with a 12-hour repeat interval and 2-hour flex; the bridge doc says "Enable automatic daily wallpaper updates" and the worker header says it "updates the lock screen wallpaper daily". The schedule and the name/documentation disagree. Functionally benign (the second run re-sets the same day's Lifeline, and the new day's is picked up within 12 hours rather than up to 24), but the mismatch is real and verified.

### F-N11. `setLockScreen` performs none of the SVG validation the worker performs (low, latent)

Boot chat 1, finding 9. `WallpaperWorker.doWork` rejects a blank cache or content not starting with `<svg` (`WallpaperWorker.kt:60-62`); `WallpaperPlugin.setLockScreen` checks only for null (:40-44), so an empty or non-SVG string would be loaded, drawn blank, and set as the wallpaper without any error. No live path passes such a string today — the only caller passes `renderLifelineSvg` output — so this is a defense-in-depth gap between the two entry points to the same rasterizer, not a reachable failure.

### F-N12. Unused `currentContext` import in `main.ts` (trivial)

Boot chat 1, finding 12. `currentContext` is imported at `src/main.ts:41` and referenced nowhere else in the file (grep-verified). `tsconfig` sets no `noUnusedLocals`, which is why the clean baseline `tsc` does not flag it. Dead import only.

---

## REFUTED — fleet claims that do not survive verification

### F-R1. `undoToRow` pushes the local `dayId` into `day_id` untranslated (sync-backup finding 1, medium) — REFUTED

The code fact is real (`src/services/relational-sync.ts:93-104`: `day_id: e.dayId` beside translated `id`/`trip_id`), but the premise is false: the column is `day_id text not null` by deliberate design. `supabase/schema.sql:1326-1331` states it outright: "day_id is text, not uuid … an undo entry must name its day in the same id space its payload's undo record uses (ReflowUndo.dayId and BranchResolutionUndo.dayId are the local day id)". There is no uuid column, no foreign key to fail, and no cross-device format divergence: local ids travel verbatim in payloads and are the same on every device. The local pass's examined-and-sound note ("relational undo identity … survives re-push, probed end to end") stands.

### F-R2. `confirmationToRow` pushes the local `itemId` into `item_id` untranslated (sync-backup finding 2, medium) — REFUTED

Same shape, same refutation. `field_confirmations.item_id` is `text not null` (`schema.sql:1362`), and the schema comment (:1331-1333) says it "is likewise the local item id text the confirmation record carries". The unique constraint is on `(trip_id, item_id, field)` with `trip_id` the envelope uuid; since the same item carries the same local id on every device (payload is verbatim), convergence works as designed, and the row's `id` is `confirmationRemoteId`, a deterministic hash of the same local natural key on every device.

### F-R3. `bytesOf` operator precedence produces a constant-zero XOR fold and materially reduced uuid entropy (sync-backup finding 3, high) — REFUTED

The fleet's precedence parse of `src/services/id-map.ts:58` is correct as far as it goes, but its probability claim inverts the arithmetic. `Math.floor(v / 2 ** 32)` is zero only when the low 21 bits of cyrb53's `h2` are all zero — probability ~2^-21, not "about half of all inputs" (the fleet read `4294967296 * (2097151 & h2)` backwards). Probe against the tree's exact functions: over 200,000 legacy ids, the high part was zero **0** times; fold terms for a sample hash were 67, 33, 144, 67 (nonzero, varied); **0 collisions** in 200,000 generated uuids; byte-0 distribution chi² = 273 on 255 degrees of freedom (uniform). The expression does what its comment says — folds the high bits back in. No entropy defect is demonstrated, and the fleet's "constant zero" title is contradicted by its own sample space.

### F-R4. The `items` column map includes `category` but no migration adds that column (sync-backup finding 4, low) — REFUTED

The fleet checked only `2026-12-17-sync-columns-add.sql`. The tree also carries `supabase/migrations/2026-12-20-item-category.sql:4`: `alter table daybench.items add column if not exists category text;` — the column exists, added by the later migration, and the Dec 20 migrations settlement applied the live side. (This is the same column local L8 discusses; L8's actual subject — the missing envelope-only fallback in the Phase C codec — is untouched by this claim.)

### F-R5. `proposeReplacement` passes `branchSelections: undefined`, so reflow can shift or drop unchosen-branch items (today-replan finding 1, medium) — REFUTED

The mechanism cannot fire. `proposeReplacement` always calls `reflowDay` with delay `0` (`src/core/replan.ts:246-252`), and `reflowDay` returns before any branch filtering or mutation when `delay <= 0` (`src/core/reflow.ts:196-198` — the early return precedes the `branchSelections` use at :202-204). The undefined value is never consulted on this path, and no item is shifted or dropped by this reflow at all. The genuine branch exposure in this flow is the bench-pool visibility issue the local pass already recorded as L4, not this.

### F-R6. `WallpaperWorker` instantiates its WebView with the application context (boot findings, medium) — REFUTED as a defect

The code fact is real (`WallpaperWorker.kt:123`: `WebView(applicationContext)`), but the claimed failure mode does not apply: the WebView is constructed programmatically, not inflated from XML, so the theme/inflation failure the fleet cites cannot occur; construction and load sit inside the `Handler.post` try/catch whose fallback counts the latch down with `success = false` and returns retry. Boot chat 2's elaboration (indefinite battery-burning retries with no backoff) is also unsupported: this is a periodic request whose cadence is the 12-hour schedule, and `Result.retry()` on periodic work reschedules within that cadence. A widely used pattern with a caught failure path; no defect is demonstrated. (Boot chat 1 itself conceded this is "an inherent design tension".)

### F-R7. Unsanitized SVG interpolation into the HTML template is an injection risk (boot findings, medium/low) — REFUTED

Both rasterizers interpolate `<body>$svg</body>` (`WallpaperPlugin.kt:118-123`, `WallpaperWorker.kt:118-123`), but the only producer of that string is the app's own Lifeline renderer, which escapes every text value it emits (`src/core/lifeline.ts:193` `escapeXml`, applied at :350 and throughout) — a literal `</body>` or `<script>` in traveler text cannot survive into the SVG — and JavaScript is disabled in both WebViews (`javaScriptEnabled = false`). The fleet's claim was expressly conditional on the renderer being untrusted; verified against the renderer, it is not a reachable defect.

### F-R8. `ExistingPeriodicWorkPolicy.KEEP` prevents schedule updates (boot chat 1, finding 8, low) — REFUTED as a present defect

The code fact is real (`WallpaperPlugin.kt:86-90`), and this claim also contradicts boot chat 2's sound verdict #41 on the same lines. KEEP is the deliberate, documented semantic for "do not disturb an existing schedule"; there is no present failure — no schedule change has shipped or is pending — and the standing migration paths (disable/re-enable, or a work-name bump) are the normal way such a change would roll out. Recorded as a future-maintenance caveat, not a defect. On present behaviour, boot chat 2's reading stands.

---

## Local findings the fleet independently corroborated

- **C1** (no purchase can ever grant Pro) — purchase chat finding 1, rated critical, same evidence and scenario.
- **M2** (verification failure invisible end to end) — purchase chat finding 3, rated medium.
- **M14** (Kotlin `setLockScreen` resolves before the set, failure swallowed) — boot chat 1 finding 1 (rated high) and boot chat 2 finding 2 (rated medium).

No other local finding was independently reached by the fleet. Notably, the fleet did **not** find C2, H1–H6 (except as contradicted below), or the remaining mediums/lows — its examined-and-sound lists in several places assert the opposite of a local finding, which the next section settles.

## Fleet "examined and sound" verdicts that contradict local findings — checked; the local finding stands in each

1. **Purchase sound #12** ("`ProController.restore` … verifies the first one found, and breaks. Sound") vs **local M1**. The sentence describes M1's exact mechanism and blesses it: `src/services/pro-controller.ts:160-167` breaks unconditionally after the first product with a receipt, without checking whether its verification came back active. M1 stands (re-read in this settlement).
2. **Purchase sound #28** ("`appAccountToken` guard … When absent, allows. Sound") vs **local C2**. The guard is dead code in practice: grep over `src/` for `appAccountToken` and `applicationUsername` returns zero hits — the client never sets the token, so the "when absent, allows" branch is the only branch that ever runs. C2 stands.
3. **Purchase sound #27** ("Apple transaction lookup — tries production first, then sandbox … Sound") vs **local H6**. The same fallback the fleet blesses is H6's subject, and the missing half is verifiable by grep: the word `environment` appears **0** times in `improv-iap-verify/index.ts`. Sandbox transactions are accepted with no environment check. H6 stands.
4. **Sync-backup sound** ("`createBackup` … Sound") vs **local H1**. `src/services/backup.ts:39` filters only `day-track:` records out of `settings`; calendar-feed records, the `account-sync` toggle and `sync-journal:` entries all ride into the backup file, as H1's probe showed. H1 stands.
5. **Sync-backup sound** ("`restoreBackup` … validates … in a pre scan before writing. Sound") vs **local M16**. The sub-claim about the pre-scan is true; the blanket verdict misses that the write loop after it (`backup.ts:88-99`) is unguarded sequential awaits, so a mid-write failure leaves a partial restore reported as plain failure — probe-verified in the local pass. M16 stands.
6. **Sync-backup sound** ("`AccountSyncController.init` … Sound") vs **local M12**. The happy path the fleet describes is real, but the verdict misses the ordering: the gate is enabled **before** the fallible `remote.init()` (`src/services/account-sync.ts:197-208`), and `SupabaseStore.init` latches `initialized = true` before its first await (`src/services/supabase-store.ts:659-662`), so the partial-failure state M12 describes is reachable and unretryable. M12 stands.
7. **Today-replan sound #1** ("`renderToday` zone derivation and day repick … is correct: the date and minutes always come from the same zone frame") vs **local M10**. Re-read at `src/ui/app.ts:7319-7336`: exactly one repick, then one recompute in the final day's zone, with no re-check that `day.date === today` afterwards — the Auckland→Honolulu trace in M10 breaks the invariant the code's own comment says the gates rely on. M10 stands.
8. **Today-replan sound #47** ("`track-recording` … The Capacitor watch handles the async callback id correctly, including a stop that lands before the id arrives") vs **local L6**. The stop-only case is handled; the stop→start case is not: in the shipped watcher (`src/services/track-recording.ts:52-70`), each watch's `.then` stores its id into the single shared `callbackId` unconditionally, so the sequence start → stop → start leaves the first watch's id overwritten and orphaned when both promises resolve — L6's trace reproduces against the actual code. L6 stands.
9. **Boot chat 2 sound #1** ("error capture is installed before any other code can throw") vs **F-N7** above: contradicted by `main.ts:7-10` and by boot chat 1's finding 11. The fleet contradicted itself; the code sides with chat 1.

Two further fleet sound verdicts are **incomplete rather than contradicted**, recorded so they are not read as clearing the local findings: boot chat 2 sound #18 (`currentContext` "safely reads location.hash") assesses only crash-safety of the read and does not touch local **L7** (the raw hash — including any session token — is persisted into the shareable error log, `src/services/error-log.ts:179-187`); today-replan sound #20 (track recording start/stop) never examines the preview path that local **H5** is about; purchase sound #16 (entitlement cache grace window) verifies the `cachedAt` grace only and never the `until` comparison local **L1** is about. Checked and found **not** contradictions: today-replan sound #35 vs M9 (the fleet's "lost duration" is the shrink case M9 agrees is checked; the stretch case is simply unexamined), import sound #42 vs M4 (the fleet's claims concern creation and idempotency, not atomicity), sync-backup's sound notes on `undoFromRow`/`confirmationFromRow` (consistent with F-R1/F-R2).

## Net effect

The fleet's independent pass adds 12 verified findings the local pass missed — the most material being F-N1 (verify function returns 400 for server faults), F-N2 (two-part update replies lose the delta flag and sprout spurious removals) and F-N3 (WebView leak when `onPageFinished` never fires) — and corroborates the local pass's most serious purchase finding (C1) plus M2 and M14. Its sync-backup area, despite four findings, produced zero that survive: all four rest on premises the schema, the later migration, or a 200,000-sample probe refute. Eight of its "examined and sound" verdicts contradict local findings; in every case checked, the local finding stands.
