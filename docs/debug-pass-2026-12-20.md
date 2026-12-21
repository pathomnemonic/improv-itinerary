# Debug pass — Improv Itinerary, Dec 20, 2026

Requested by the owner, Dec 20, 2026. A read-only audit of the shipped tree; nothing was fixed. Every finding below was verified against the code end to end (file and line evidence, the guard check, and where feasible a running probe) before inclusion. Candidates that could not be verified were discarded.

**Tree audited:** pathomnemonic/improv-itinerary, main head `9f369ef72392a35ca4beb67e3d55059ff47ddb8d` (re-read at the start of the pass; it had not moved). The working copy was verified blob for blob against that head's tree (`3b0d9027a51e5b6bd6adc3a77ff3388aeef051c2`, 1,416 blobs, 0 mismatches).

## Baseline (own run, this tree)

- `tsc --noEmit`: exit 0, clean.
- `npm test`: 628 test files, **7,059 of 7,060 tests passed, 0 unhandled errors**. Sole failure: `tests/branch-undo-property.test.ts`, `TestTimeoutError` at the 5000 ms test budget — the documented timing flake on this shared-CPU VM (444 of 444 standalone, per the leg 22 settlement).

A behaviour the suite already covers and passes is not listed as a finding. Settled history is not re-reported: FV-08, the FV-14 remainder, FV-27 residuals (i)–(iii), FV-07, FV-28a, and the deferred slices FV-22 to FV-25 are excluded, as is the unbuilt per-country data-pack download feature (leg 21 design, by decision).

## Tally

2 critical, 6 high, 16 medium, 8 low — 32 verified findings.

---

## CRITICAL

### C1. No purchase can ever grant Pro: the verify function calls `pro_grant` with arguments that do not exist

**Evidence.** `supabase/functions/improv-iap-verify/index.ts:145-150`:

```ts
const { error: grantError } = await admin.rpc('pro_grant', {
  p_user_id: user.id,
  p_plan: plan,
  p_source: 'apple',
  p_until: expiresIso,
});
```

The only `pro_grant` in the tree, `supabase/schema.sql:1019-1024`:

```sql
create or replace function daybench.pro_grant(
  p_user uuid,
  p_days integer,
  p_plan text default 'pro',
  p_source text default 'manual'
)
```

No other definition or overload exists anywhere in the tree (grep over `supabase/migrations/`, `src/`, `tests/`). The call passes two parameters the function does not have (`p_user_id`, `p_until`) and omits both required ones (`p_user`, `p_days`), so the RPC errors, `grantError` is set, and the function returns `500 { error: 'Could not save the purchase.' }` (index.ts:152-155).

**Scenario.** Assuming the Apple secrets and the App Store products existed: a user buys Pro, Apple's transaction verifies, the grant call fails as above, the client discards the result (see M2) and re-reads entitlement — inactive. Every purchase and every restore ends the same way: the user is charged and Pro never turns on.

**Second layer.** Even a rename-only fix would be wrong: `pro_grant` *adds* days (`schema.sql`, on-conflict branch: `until = greatest(e.until, now()) + make_interval(days => p_days)`), while the function intends to *set* `until` to Apple's `expiresDate`. Deriving `p_days` from the expiry would re-extend the entitlement on every re-verify (finish listener, restore, renewal check). The fix needs a set-until grant, or an idempotent upsert keyed to the transaction.

**Coverage check.** `tests/pro.test.ts:344-365` pins only the schema text of `pro_grant`; no test reads the edge function's call. `tests/iap-slug.test.ts` checks only the slug.

**Proving test.** A contract test that extracts the `admin.rpc('pro_grant', {…})` argument keys from the function source and asserts they exactly equal `daybench.pro_grant`'s parameter names in `schema.sql`; plus a fake-admin test asserting a valid mocked Apple payload returns `granted: true` with `until === expiresDate`, and that verifying the same transaction twice does not move `until`. (A live-database check that no second overload exists outside the repo is the one confirming step the tree cannot provide.)

**Live confirmation (Dec 20, 2026).** A Supabase Management API database query against project `replaqmcwynrxclunkck` found `pro_grant` in four schemas: `daybench` (`p_user uuid`, `p_days integer`, `p_plan text`, `p_source text`); `language_dash` (`p_user uuid`, `p_days integer`, `p_plan text`, `p_source text`, `p_trial boolean`); `public` (`p_user uuid`, `p_days integer`, `p_plan text`, `p_source text`, `p_trial boolean`); and `slow_news` (`p_user_id uuid`, `p_days integer`, `p_source text`). No live definition takes `p_until`, and none matches the (`p_user_id`, `p_until`) call made by `improv-iap-verify`. C1 is therefore confirmed against the live database, not only the repo tree.

### C2. No transaction-to-account binding: the one server check is dead code because the client never sets `appAccountToken`

**Evidence.** Server, `supabase/functions/improv-iap-verify/index.ts:129-132`:

```ts
const accountToken = typeof txPayload.appAccountToken === 'string' ? txPayload.appAccountToken.toLowerCase() : '';
if (accountToken && accountToken !== String(user.id).toLowerCase()) {
  return json({ error: 'That purchase belongs to a different account.' }, 403);
}
```

The check fires only when the token is present. Nothing in `src/` ever sets it: grep for `appAccountToken` and `applicationUsername` across `src/` returns zero hits; `src/services/iap.ts` `order(id)` calls `plugin.store.order(offer)` with no `additionalData`. The plugin's own types state the field "is only present if your app supplied an appAccountToken when the user made the purchase" (`node_modules/capacitor-plugin-cdv-purchase/www/store.d.ts`). There is also no record anywhere of which transaction or `originalTransactionId` was granted to which user, and no uniqueness check before granting. The function's header (index.ts:7-9) claims it "binds it to this account (one purchase, one account)" — as built, it does not.

**Scenario.** One phone, one Apple ID. User A buys Pro, then signs out of the app. User B signs into the app on the same phone and taps Restore purchases. `ProController.restore()` takes `service.receipt(id)` from the device's local receipts (`src/services/iap.ts:184-192`, which knows nothing about app accounts) and calls `verifyAndSync` under B's auth. The server fetches a genuinely valid, unexpired Apple transaction, finds no `appAccountToken`, and grants Pro to B. The same applies to any valid transaction id presented under any signed-in account by any route.

**Coverage check.** No test mentions `appAccountToken` or transaction reuse; `tests/pro.test.ts` stubs `verifyAndSync` entirely.

**Proving test.** Server test with a mocked Apple payload lacking `appAccountToken` (the only kind this client can produce): after the fix (client sets `applicationUsername` to the user id at order time, and/or the server records `originalTransactionId → user_id` and rejects a second claimant), the same transaction id presented by a second user returns 403 and does not grant.

---

## HIGH

### H1. The backup file carries device-only settings out of the phone: secret calendar-feed URLs, the account-sync toggle, and pending sync-journal entries

**Evidence.** `src/services/backup.ts:39` — the only settings filter in `createBackup` is the FV-05 day-track strip:

```ts
if (name === 'settings') rows = rows.filter((record) => !record.id.startsWith('day-track:'));
```

Restore (`backup.ts:84-99`) writes every settings row back except `day-track:` ones. Three record classes ride along, each contradicting an explicit on-device promise:

- **Calendar feeds.** `src/services/calendar-sync.ts:13-20`: feed records live in `settings` because "a feed URL is a secret link, and the Settings page already promises app settings stay on the device". The promise, `src/ui/app.ts:3818`: "Feeds stay on this device only." The feed record (id prefix `calfeed-`, field `url`) is written verbatim into a file whose own header (`backup.ts:1-6`) says the traveler keeps it "in their own files, email or cloud drive".
- **The sync toggle.** `src/services/account-sync.ts:9-14`: the `account-sync` setting "is deliberately written through the local store directly, never through the gate, so it can never be synced to another device or lost in a swap." A restored `{id:'account-sync', enabled:true}` is read by `AccountSyncController.init()` at next launch and silently enables account sync on the receiving device.
- **Sync-journal entries.** `SyncGateStore.put/remove` writes `sync-journal:<collection>:<recordId>` entries into `settings`; exported and restored, they are acted on by `SupabaseStore.adoptJournal` on the receiving device — stale state from the source device's offline session adopted as new local work under the receiving device's account.

Verified by probe: a store seeded with a `calfeed-` record containing a sentinel secret URL, an `account-sync` record, and a `sync-journal:items:…` record produced a backup JSON containing all three; the `day-track:` record was the only exclusion.

**Scenario.** Traveler attaches their Google Calendar secret ICS link, later emails themselves a backup (the flow the screen encourages). Anyone who obtains that file holds a live secret feed URL that Google treats as a credential. Restoring on a new phone also resurrects the feed there and flips that phone's account-sync toggle on at next launch.

**Coverage check.** `tests/backup.test.ts` covers day-track and generic round-trips only; no test seeds a `calfeed`, `account-sync`, or `sync-journal:` record into a backup.

**Proving test.** Seed `settings` with the three sentinel records plus one ordinary settings record; assert the backup JSON contains none of the three sentinel ids/URL, the ordinary record survives, and a hand-built backup containing them restores everything except those records (mirroring the existing FV-05 restore test).

### H2. The boot-fallback vault can never be unlocked: `LazyVaultService` drops the lock interface

**Evidence.** `src/services/vault-lazy.ts` — `LazyVaultService implements VaultService` forwards only `attach/list/open/delete/linkDocumentToItem/documentForItem/storageStatus/vaultRecoveryInfo`. It has no `unlock`, `isUnlocked`, `lock`, `unlockMethod`, or biometric methods. `src/main.ts:275-285` — the fallback used when vault-engine creation fails or times out at boot wraps a **locking** service in it:

```ts
vaultService = new LazyVaultService(async () => {
  const engine = await createVaultEngine();
  return new LockingVaultService(new EngineVaultService({ engine: new EncryptedVaultEngine(engine, new KeyVault()) }), { gate: new PinFallbackGate(...) });
});
```

The inner service starts locked, so every data call through the wrapper throws `VaultLockedError`, with no way to unlock through the wrapper. `src/ui/vault.ts:96-100` treats a vault as lockable only by duck-typing (`isUnlocked` and `unlock` both functions); for the lazy service `lockable` is `null`, the lock screen still renders via the error path, but `unlockVault()` at `src/ui/vault.ts:391` starts `if (!lockable) return;` — the Unlock button is dead. Same shape at `src/ui/wallet-deck.ts:119`: `options.vault.unlock?.` is `undefined`, so a locked wallet silently renders the "no passes" empty state.

**Scenario.** Boot hits the engine-creation deadline (exactly the resilience case the lazy wrapper exists for) → engine later recovers → first `list()` resolves the inner `LockingVaultService`, which is locked → `VaultLockedError` → lock screen → tapping Unlock does nothing, for the whole session. The vault is bricked in precisely the degraded-boot scenario the wrapper was built to save.

**Coverage check.** Grep of `tests/` for `LazyVault`/`vault-lazy` returns nothing — zero coverage. Probe-verified: a lazy wrapper over a locked `LockingVaultService` rejects `list()` with the locked error and exposes no `unlock`/`isUnlocked`.

**Proving test.** Construct `LazyVaultService` over a locked `LockingVaultService` with a stub gate; assert the wrapper exposes the lock interface, `unlock()` unlocks the resolved inner service, and `list()` then succeeds. Plus a UI-level test: mount the vault view over the lazy-wrapped locked service, click Unlock, assert the document list renders.

### H3. "Forgot PIN" is an unauthenticated, same-session vault bypass

**Evidence.** `src/services/vault-pin.ts:131`: the enter prompt is handed `onForgot: () => this.pins.clear()`. `src/ui/pin-pad.ts:113-117`: the Forgot button calls `opts.onForgot?.()` and finishes with `null` — no identity check of any kind. `src/services/vault-pin.ts:133-141` then:

```ts
if (this.pins.has()) throw new UnlockCancelled();
note = 'Choose a new PIN.';
...
const fresh = await this.prompt({ mode: 'set', note });
if (fresh === null) throw new UnlockCancelled();
await this.pins.set(fresh);
return { method: 'pin' };
```

Because Forgot already cleared the PIN, `has()` is false and the flow proceeds straight to setting a new one. `LockingVaultService.unlock()` trusts the gate's result, and the data key (`vault-crypto.ts`) is independent of the PIN — this gate result is the only barrier bypassed. Probe-verified: with PIN `4821` stored, a prompt that invokes `onForgot` and then returns `9999` at the set screen resolves `gate.unlock()` with `{method:'pin'}`; `9999` verifies, `4821` no longer does.

**Scenario.** Anyone holding the traveler's unlocked phone taps Unlock → cancels or waits out the biometric prompt → PIN pad → **Forgot PIN** → sets their own PIN → vault unlocked, owner's PIN replaced. No biometric, account password, or any other factor is required anywhere in the flow.

**Caveat, stated plainly.** The code comments present this as intended recovery ("Forgot PIN clears it, and the traveler goes straight on to choose a new one"). No compensating verification step exists anywhere in the flow, and no settled decision recording this tradeoff was found in the project record (findings.md, docs/). It is included as a verified weakness for disposition: as built, the PIN — and, after a timeout or cancel, the biometric — provides no protection against a person holding the device. Companion gap, same area: no attempt counter, delay, or lockout exists for PIN entry anywhere (`vault-pin.ts`, `pin-pad.ts`, tests all grep-clean for attempt/lockout); PBKDF2 at 100k iterations is the only brake.

**Coverage check.** `tests/vault-pin.test.ts` covers wrong-PIN rejection and set/enter, never the `onForgot` path.

**Proving test.** Gate with an existing PIN and a prompt that invokes `onForgot`; assert `unlock()` does not resolve successfully unless some independent factor has passed, and that the stored PIN is unchanged.

### H4. On-device replan proposes a replacement placed in the past

**Evidence.** `src/core/replan.ts:215-216` (`proposeReplacement`):

```ts
const placedStart = input.gap.startMin;
const placedEnd = placedStart + dur;
```

`rankCandidates` filters only on duration vs. gap length (line 121). `input.now` reaches only the reflow call (line ~250), and `reflowDay` returns early for `delay <= 0` (`src/core/reflow.ts:198`), so it provides no past-placement guard either. Both drop call sites in `src/ui/app.ts` (header skip ~L7989, detail `onDrop` ~L8664) pass `gap: gapForDropped(target)` — the dropped item's own slot — and `derive.nextAnchor` keeps an item "next" until it *ends*, so a traveler can drop an item that has already started. Nothing between the tap and `proposeReplacement` clamps the gap to `now`.

**Scenario (probe-verified).** Dropped item 10:00–11:00 (600–660), `now = 630`, bench idea of 30 minutes → proposal `placedStart 600, placedEnd 630`: a replacement that has already fully elapsed at the moment it is offered. Applying it writes an anchor at 10:00–10:30, already over.

**Coverage check.** `tests/replan.test.ts` uses `now: 540` with the gap at 600–660 in every case; no `gap.startMin < now` case exists in any `tests/replan*.test.ts`.

**Proving test.** `proposeReplacement` with gap 600–660, `now = 630`, 30-minute bench idea → expect `null`, or `placedStart >= 630` with the idea still fitting before 660.

### H5. Track recording binds to the previewed day and never re-targets when the day on show changes

**Evidence.** The day on show can be a future day: `src/ui/app.ts:7291-7296` — `pickDay` prefers `this.dayPreview.date` when a preview is set; `today-peek` sets it (`app.ts:13804`) and `peekButton` (`app.ts:4399`) offers the next day. The recording start block (`app.ts:7897-7906`) has no preview guard:

```ts
if (trackEnabled && locationEnabled()) {
  const { startRecording, isRecording } = await import('../services/track-recording');
  if (!isRecording()) {
    startRecording(this.repo.rawStore(), trip.id, day.id);
  }
}
```

Neighbouring blocks in the same render explicitly guard on `previewDate === null` (adjust ~L7556, arrivals ~L7653, energy meter ~L7657); this one does not. And once `isRecording()` is true, no later render calls `startRecording` again: `src/services/track-recording.ts` exposes no accessor for the active trip/day, and `recordPoint` writes to the `activeTripId`/`activeDayId` captured at start (lines 82-83, 102-103, 132-167). Leaving and returning within the Today route (peek, toggle, peek-back) never stops the recording.

**Scenario.** Opt-in off, location on. The traveler opens Today, taps "Tomorrow ›" (now previewing tomorrow), and taps the "Record walk" quickbar toggle (rendered unconditionally in preview, `app.ts:7606`). The handler (`app.ts:13247-13270`) flips the opt-in on and re-renders, still previewing; the start block runs with `day` = tomorrow's record, so `startRecording(store, trip.id, tomorrow.id)` binds the recording to tomorrow. Every point walked today lands in `settings / day-track:<tomorrow's id>`. Tapping "Back to today" does not re-target: the rest of today's walk also lands in tomorrow's record. Today's map and evening recap show no track; tomorrow — a day not yet walked — shows today's polyline. This contradicts the feature's own on-screen model ("recorded … while Today is open and drawn on the day's map", `app.ts:7635`).

**Coverage check.** `tests/day-track.test.ts` covers the service in isolation with one fixed day; no test combines preview state, the opt-in toggle, or a day change with recording.

**Proving test.** Render Today in preview for day D+1 with opt-in off, fire the `track-recording` action, feed one watcher position, assert no `day-track:` record is created for D+1 (recording either does not start in preview or binds to the real today); end preview, feed another position, assert it lands in today's record.

### H6. Sandbox transactions are accepted for production grants; `environment` is never checked

**Evidence.** `supabase/functions/improv-iap-verify/index.ts:105-118` tries the production transaction endpoint, then the sandbox endpoint, and accepts whichever answers:

```ts
const urls = [
  `https://api.storekit.itunes.apple.com/inApps/v1/transactions/${token}`,
  `https://api.storekit-sandbox.itunes.apple.com/inApps/v1/transactions/${token}`,
];
```

After decoding, the code checks `bundleId` (line 124), `productId` (line 125, when present), expiry and revocation (lines 135-139) — but never `txPayload.environment`. The word `environment` appears nowhere in the function.

**Scenario.** A transaction id from the sandbox environment — a Sandbox Apple ID purchase, an Xcode/StoreKit-testing purchase, or a TestFlight purchase, none of which cost real money — 404s on production, succeeds on sandbox, decodes with `environment: "Sandbox"`, matching bundle/product and a future `expiresDate`, and is granted as a real Pro entitlement in the live shared project. The deliberate production→sandbox fallback turns Apple's test environment into a free Pro mint. (Independent of C1: once the grant call is fixed, this path grants for real.)

**Coverage check.** No test reads the function's environment handling.

**Proving test.** Mocked Apple fetch returning a payload with `environment: "Sandbox"` (and, separately, `"Production"`): assert sandbox is rejected with no `pro_grant` call and production is granted — or, if sandbox support is wanted for TestFlight, assert it grants only against a non-production backend.

---

## MEDIUM

### M1. Restore purchases stops after the first product with a receipt, even when that product's verification fails

**Evidence.** `src/services/pro-controller.ts:160-167`:

```ts
for (const id of PRO_PRODUCT_IDS) {
  const token = this.service.receipt(id);
  if (token) {
    const state = await this.service.verifyAndSync(id, token);
    this.updateState(state);
    break;
  }
}
```

`PRO_PRODUCT_IDS` is `[monthly, annual]` (`src/services/pro.ts:74-77`). `receipt()` (`src/services/iap.ts:184-192`) returns the local receipt's transaction id with no expiry or revocation filtering, and the `break` is unconditional — it does not depend on the returned state being active.

**Scenario.** A user had monthly (now expired), later bought annual (active). Restore: `receipt(monthly)` returns the stale monthly transaction id, the server correctly answers inactive, and the loop breaks — annual is never verified. The trailing `refresh()` only re-reads the server, still inactive precisely because annual was never sent. Restore reports `{ ok: true }` while Pro stays off. The `onFinished` listener in `init()` iterates all finished ids correctly; only restore has the break.

**Coverage check.** `tests/pro.test.ts:528-545` restore tests use a fake whose `verifyAndSync` always returns the active state, so this case cannot occur in the suite.

**Proving test.** Fake service where `receipt(monthly)` returns a token and verifies inactive, `receipt(annual)` returns a token and verifies active; assert `restore()` ends with `state.active === true` and both products were attempted.

### M2. Verification failure is invisible end to end; purchase and restore report success based on the store alone

**Evidence.** `src/services/pro.ts:181-191`:

```ts
async verifyAndSync(productId: string, token: string): Promise<ProState> {
  if (!this.functions) return this.myPro();
  try {
    await this.functions.invoke('improv-iap-verify', {
      body: { platform: 'ios', product_id: productId, token },
    });
  } catch {
    // Network failure; fall through to the read.
  }
  return this.myPro();
}
```

The invoke result is never inspected. supabase-js returns HTTP errors (400, 403, the 500 from C1, 503) as a returned `error`, not a throw, so the `catch` does not even fire; the function's `{ ok, valid, granted }` body and every error status are discarded identically. `ProController.purchase()` returns the store's result unchanged and `restore()` has the same shape; the UI handler (`src/ui/app.ts:13109-13117`) re-renders on `result.ok` with no surface for "paid but not verified".

**Scenario.** This is what makes C1 silent in production — and independently, any transient server 500 or a `valid: false` answer leaves a paying user with a success-path purchase, no error, no retry cue, and Pro off; support has no client-side signal distinguishing "verified" from "verification never happened".

**Coverage check.** No test drives `SupabaseProService.verifyAndSync` with a functions transport; controller tests stub the service.

**Proving test.** `SupabaseProService` with a fake functions transport returning an HTTP-error result; assert `verifyAndSync` surfaces the failure per the chosen fix contract, and a controller test asserting `purchase()` does not return plain `{ ok: true }` when the post-verify state is inactive.

### M3. Import undo never restores records deleted during the import

**Evidence.** `src/services/import-undo.ts:27-43`:

```ts
for (const [c, before] of snap.rows) {
  const now = await store.allByTrip<{ id: string }>(c, snap.tripId);
  for (const r of now) {                       // iterates CURRENT rows only
    const old = before.get(r.id);
    if (old === undefined) { await store.remove(c, r.id); changed++; }
    else if (JSON.stringify(old) !== JSON.stringify(r)) { await store.put(c, old); changed++; }
  }
}
```

A row present in `before` but absent in `now` is never visited, so it is never put back — despite the file header promising undo "removes what the import added and puts back what it changed". Deletions do happen inside the import window: the hub confirm handler snapshots, runs `applyImportPlan`, registers the undo callback (`src/ui/import-hub.ts:540`), then runs `dedupeImportedItems` (`src/ui/import-hub.ts:567`), which calls `repo.removeItem` / `removeCheck` / `removeGuideNote` / `removeEmergencyContact` on pre-existing duplicate rows (`src/parse/apply-plan.ts`). Checks are deduped by title alone (a second, completed check with the same title is removed), and guide notes and contacts have no "touched" guard at all.

**Scenario.** Traveler imports into an existing trip; the automatic dedupe removes a pre-existing check (same title, already completed) and a guide note. The traveler taps "Undo this import" (`src/ui/app.ts:4661`); the import's additions are removed, but the deduped check and note stay deleted, silently, and the returned count does not mention them. Probe-verified: snapshot a trip with item `a`, remove `a`, `undoImport` returns `0` and `a` is still gone.

**Coverage check.** `tests/import-undo.test.ts` covers added and changed rows only; no deletion case.

**Proving test.** In `tests/import-undo.test.ts`: put a row, snapshot, remove it, undo, expect the row restored and counted.

### M4. `applyImportPlan` is not atomic: a mid-import failure leaves a half-applied import and reports only "The import failed"

**Evidence.** `src/parse/apply-plan.ts` (the whole function, lines 122-435) writes sequentially — `saveTrip/saveDay/saveItem/saveCheck/…` — with no try/catch and no rollback. Contrast `src/parse/apply-doc.ts:146-154`, which rolls back explicitly: "An interrupted import must not leave a half built trip behind" → `repo.deleteTrip(...)` on error. In `src/ui/import-hub.ts:536-580`, the confirm handler's rejection branch only sets an error string (line 578); the undo snapshot is handed to `onUndoable` only in the success branch (line 540).

**Scenario.** Probe-verified with a repo whose `saveItem` throws on the 3rd call against the example itinerary: `applyImportPlan` rejected, and the store afterwards contained 1 trip and 2 items. For a new trip, the partial trip stays on Home and a retry creates a second, duplicate trip. For an add-to-trip import, the partial additions stay in the existing trip with no undo offered.

**Coverage check.** No failure-injection or rollback test exists for `applyImportPlan`; the atomicity tests that exist cover `applyParsedBookings`, a different function.

**Proving test.** Wrap the repo so the Nth `saveItem` throws; expect rejection and (new-trip mode) no trip or items left in the store, or (existing-trip mode) the trip byte-identical to its pre-import state.

### M5. Two ICS events sharing a UID: the second can never be imported (silent drop)

**Evidence.** `src/parse/ics.ts:396`: `const uid = (get('UID')?.value ?? '').trim() || 'ics-event-' + ++anonymous;` — a duplicated UID is kept verbatim on both events, and `RECURRENCE-ID` is never read, so the standard "same UID, one VEVENT per occurrence/exception" shape yields two distinct events with one identity. The queue is keyed entirely by UID: `src/ui/app.ts:5717` filters pending by `!this.icsHandled.has(e.uid)`; `app.ts:13490` resolves an add with `this.icsEvents.find((e) => e.uid === data.uid)` (always the first); after one add, `icsHandled.add(event.uid)` removes both from the pending list. Skip does the same.

**Scenario.** An .ics file with two VEVENTs, same `UID`, different `DTSTART` (a moved occurrence carrying `RECURRENCE-ID`, or a producer that reuses a UID). Both parse and display (probe-verified: `parseIcs` returns 2 events, both with the shared UID, dates a week apart); tapping Add on either adds only the first, both rows disappear, and the second event is silently lost with no note. `applyCalendarEvents`' own dedupe (date+title+start, `src/parse/apply-ics.ts`) would have accepted both — the loss is purely the UID keying.

**Coverage check.** `tests/ics-import.test.ts`, `tests/ics-import-safety.test.ts`, `tests/ics-add-inflight-guard.test.ts` all use distinct UIDs per event.

**Proving test.** Parse the two-VEVENT/same-UID file, drive the queue add for each rendered row, expect 2 items created (fix could disambiguate UIDs at parse time, e.g. suffixing duplicates or folding in `RECURRENCE-ID`).

### M6. A delta update that drops a bench idea via the top-level `ideas` list is silently ignored

**Evidence.** `src/parse/plan-diff.ts:120-124` handles the requested-removal case only inside `consider()` (day entries):

```ts
if (plan.delta && p.dropped) {
  removals.push({ itemId: found.id, title: found.title, date, booking: found.kind === 'booking', requested: true });
  return;
}
```

The top-level ideas loop (`plan-diff.ts:145-190`) never reads `idea.dropped`: a matched idea falls through to `unchanged += 1` (or move detection). The parser does read the flag there — `readItem` in `src/parse/itinerary-json.ts` sets `dropped` from `status` for ideas too — and the update prompt's rule 4 tells the AI to remove an entry by sending it with `"status": "dropped"` without restricting that to day entries.

**Scenario (probe-verified).** Delta update `{"update": true, …, "ideas": [{"title": "Cooking class", "status": "dropped"}]}` against a trip whose bench holds "Cooking class": `diffPlanAgainstTrip` returns `removals: []` with the idea counted as unchanged; the review shows it as "already on the trip and unchanged", `planAddsOnly` filters it out as matched, and the item stays `planned`. The traveler's explicit removal request is dropped with no warning. The same root cause in a non-delta re-import counts an existing idea re-sent as dropped as unchanged instead of moving it to Backup plans.

**Coverage check.** `tests/update-by-ai.test.ts` covers delta-dropped only for a day entry; no ideas-list case in `tests/plan-diff.test.ts` or `tests/update-by-ai.test.ts`.

**Proving test.** Delta plan with a dropped top-level idea matching a stored bench item → expect one `requested: true` removal.

### M7. On-device replan proposes bench ideas that are closed on that day

**Evidence.** `src/core/replan.ts` contains no `closedOnDate` check at all (grep: zero occurrences). Ranking considers only link, suggest rank, condition score, travel, importance, and duration. Both drop sites pass `benchIdeas: items.filter(i => i.kind === 'bench' && i.startMin === null && i.status === 'planned')` (`src/ui/app.ts` ~L7991-7993 and ~L8666-8668) with no closed-day filter, and `proposeReplacement` never applies `core/closed-days.ts` `closedOnDate` — the module the rest of the app uses for exactly this. Contrast `src/core/adjust-day.ts:106-107`, which sorts closed stops first in every situation ("Likely closed today … Skipped first").

**Scenario (probe-verified).** Day 2027-05-17 (a Monday), bench idea with `notes: 'Closed Mondays'`, 30 minutes, gap 600–660 → proposed as the replacement. Same for `conditions.dayOfWeek`-sourced closures.

**Coverage check.** No "closed" case in any `tests/replan*.test.ts`; closed-first behaviour is tested only for adjust-day.

**Proving test.** Bench idea closed on the day's date (via notes and via `conditions`) → expect it excluded, and `null` when it is the only candidate.

### M8. AI replan can never succeed on a day containing an untimed locked block

**Evidence.** `src/core/replan-apply.ts` (request building): `if (!timed && i.durationMin === null) continue;` — so an untimed item *with* a duration becomes a block, with `startMin: null, endMin: null`, and line 36 locks it:

```ts
locked: i.kind === 'booking' || timeFlexOf(i) === 'fixed',
```

`src/core/replan-engine.ts:200` then rejects every possible proposal:

```ts
if (pb.startMin !== src.startMin || pb.endMin !== src.endMin) v.push(pb.ref + ' is locked and moved');
```

`parseProposal` requires numeric `startMin`/`endMin` (line 171), so any proposal block necessarily differs from the locked block's null times; omitting the block instead yields "is locked and missing" (line 215). Every route fails validation, burns its repair rounds, and the run queues. The same validator gates the cloud wire (`src/services/replan.ts` revalidate), the on-device route, and the handoff answer. Constructible from the UI: Plan's "How it counts" control lets the traveler set Time = "Set time" (`timeFlex: 'fixed'`) on any item, including an untimed anchor with a duration; an untimed hotel booking with a `durationMin` hits the booking branch.

**Scenario (probe-verified).** Request with one untimed locked anchor (start/end null, duration 60) plus one normal anchor → `validateProposal` returns `["b1 is locked and moved"]` for the only well-formed proposal shape. User-visible result: AI replan on that day always ends in waiting/handoff, never a proposal.

**Coverage check.** `tests/replan-engine.test.ts` locked cases are all timed, or an untimed *unlocked* bench item. No untimed locked block case.

**Proving test.** Untimed locked block in the request → a proposal that assigns it times (or that leaves it out, per the chosen fix in `buildReplanRequest`/`validateProposal`) validates clean; plus a `buildReplanRequest` test pinning whichever exclusion is chosen.

### M9. The AI replan validator allows a kept block's duration to be stretched, despite the stated hard rule

**Evidence.** Prompt rule, `src/core/replan-engine.ts:129`: "Keep every kept block's duration. …" Validator, lines 203-204:

```ts
const span = spanOf(src);
if (span !== null && pb.endMin - pb.startMin < span) v.push(pb.ref + ' lost duration');
```

Only shrinkage is rejected.

**Scenario (probe-verified).** Anchors 600–660 and 900–960 → a proposal moving the first to 600–840 returns `validateProposal(...) === []`; applied via `applyReplan` (`src/core/replan-apply.ts`), a 60-minute stop silently becomes 4 hours. The overlap check catches stretching *into another kept block*; stretching the last block of the day, or into a free gap, is unchecked except for `DAY_END_MIN`.

**Coverage check.** `tests/replan-engine.test.ts:110` tests only the shrink case. No stretch case.

**Proving test.** Proposal with a kept block longer than its source span and overlapping nothing → expect a duration violation.

### M10. Today repick does not converge when the repicked day is in a different zone: the rendered day ≠ the recomputed `today`

**Evidence.** `src/ui/app.ts:7319-7336` (`renderToday`): one repick, then the date is recomputed in the final day's zone, with no further repick:

```ts
const repicked = pickDay(today);
if (repicked && repicked.id !== day.id) { day = repicked; items = await this.repo.listItems(day.id); … }
const dayZone = dayZoneFor(day, items, trip.destinations);
const placeLocal = dayZone ? utcToLocalInZone(dayZone, instant) : null;
today = placeLocal ? placeLocal.dateIso : todayIso();
```

The block's own comment (L7325-7332) states `day.date === today` "gates the behind card, the alert dispatch, and the header state". If the final day's zone maps the instant to a date other than that day's date, the invariant is broken again: `isToday` is false for the day rendered as Today, and `assessBehindSchedule` (L7566) vetoes itself on its date-honesty check, so the behind card silently never appears for that day.

**Scenario.** Instant `2027-06-15T03:30:00Z`; the device-frame date Jun 14 picks the Jun 14 day whose place is Auckland (+12) → provisional local date Jun 15 → repick to the Jun 15 day, whose place is Honolulu (−10) → final local date Jun 14, minutes 17:30. Today renders the Jun 15 day with `today = Jun 14`: header not-today, behind/alert gates off, for the whole session until the frames happen to agree.

**Coverage check.** `tests/today-repick-zone-date.test.ts` pins the single-recompute wiring with a NY→Auckland pair where the final date equals the repicked day; it never exercises a final zone whose date differs from the repicked day's date.

**Proving test.** Simulate the pick sequence (provisional zone → repick → final zone) with the Auckland→Honolulu instant above and assert the finally rendered day satisfies `day.date === today` (the pick iterates, or falls back consistently).

### M11. A successful Settings sign-in is invisible to the app for the whole session if boot-time `auth.init()` threw

**Evidence.** `src/services/auth.ts:155-166` — `init()` caches `start()` and clears the cache on failure, so a *later* `init()` can retry. But the Supabase `onAuthStateChange` subscription that populates `this.user` is registered inside `start()` *after* `getSession()` (`auth.ts:180-196`); if `getSession()` throws, `start()` aborts before subscribing. And `signInWithPassword` (`auth.ts:223-233`) discards the returned session and never calls `applySession` — the service learns about sign-ins only through that subscription. `src/main.ts:199-206` catches the boot failure on the explicit assumption recovery works ("the traveler can sign in later from Settings"). Nothing in `src/` ever calls `auth.init()` again after boot (grep-verified): the only other caller is `SupabaseStore.init()` (`src/services/supabase-store.ts:728`), reached only by flipping the sync toggle on. Settings handlers call only `account.signInWith*`, which forwards straight to the client.

**Scenario.** Transient storage error during boot's `getSession()` → boot logs `account.init`, app opens signed-out → traveler enters the correct password in Settings → the client holds a session and fires `SIGNED_IN` to subscribers, of which the service has none → `currentUser()` stays `null` all session: sync never engages, records keep stamping `createdBy` as `'local'`, and the Settings screen re-renders still signed-out. Proof reproduced in this pass: a scratch test with a faithful fake client (getSession throws once; signInWithPassword notifies subscribers) — after failed `init()` + successful `signInWithPassword`, `auth.currentUser()?.id` is `undefined`, expected `'user-1'`. A reload, or flipping the sync toggle, rescues it.

**Coverage check.** `tests/boot-auth-startup.test.ts` proves only that a manually repeated `auth.init()` works — no production caller repeats it. `tests/auth-parity.test.ts` asserts only the arguments passed to the client, never `currentUser()` after sign-in.

**Proving test.** Failed `init()`, then `signInWithPassword` with a client that notifies subscribers; assert `currentUser()?.id === 'user-1'` with no second `init()` call.

### M12. `account.init` failing inside sync-store init leaves the gate ON and the sync store latched half-initialised — boot's "gate stays disabled" fallback is false for this failure point

**Evidence.** `src/services/account-sync.ts:197-208` — the gate is enabled *before* the fallible remote init:

```ts
async init(): Promise<void> {
  await this.auth.init();
  const setting = await this.local.get<…>('settings', ACCOUNT_SYNC_SETTING_ID);
  this.gate.setEnabled(setting?.enabled === true);
  this.remote.setSyncEnabled(this.gate.isEnabled());
  if (this.gate.isEnabled()) {
    await this.remote.init();      // ← can throw with the gate already on
  }
}
```

`src/services/supabase-store.ts:659-662` — the latch is set before any await, so a failed init can never be retried:

```ts
async init(): Promise<void> {
  if (this.closed) throw new Error('SupabaseStore is closed');
  if (this.initialized) return;
  this.initialized = true;
```

`src/main.ts:195-205` states the invariant boot relies on: "The gate stays disabled (its default), so the app is local only." For this failure point it is false: `remote.init()` proceeds through state load and the auth listener, then reaches `handleUser(this.auth.currentUser())` (line 729) and `syncNow()` (line 731); `handleUser` performs real store writes whose `persist()` can reject (IndexedDB abort/quota). The rejection propagates to boot, which records `account.init` and continues believing the app is local-only — while `gate.isEnabled() === true`, so the `Repo(gate)` built in `main.ts` routes every read/write through the sync store for the whole session: a store whose init aborted before the initial `syncNow()` and the `online` listener, whose interrupted journal adoption never completes, and which early-returns on every later `init()` (the latch).

**Scenario.** Sync toggle on, signed in, one journaled off-sync edit pending; IndexedDB persist aborts during adoption at boot → Diagnostics gains an `account.init` entry, the app opens "local only" per the code comment, but the gate is syncing, initial adoption/sync never finish, and the pending edit stays un-uploaded until the user happens to sign out and back in — while new writes do sync. A split, half-initialised state, not the documented degradation.

**Coverage check.** `tests/boot-resilience.test.ts` Gate 2 injects `initAccount` as an atomic throw (no partial controller state). No test fails `remote.init()` partway and then inspects gate state or retryability.

**Proving test.** Controller-level test with a stubbed remote whose `init()` throws after being called, toggle persisted on, signed-in fake auth: assert after `controller.init()` rejects that the gate is not syncing (the documented degradation), or that a subsequent `remote.init()` actually re-runs rather than hitting the latch.

### M13. `LockingVaultService`'s mid-flight lock check suppresses the result but not the write: attach/delete/link complete in the store while the caller is told the vault locked

**Evidence.** `src/services/vault-lock.ts:350-398` — same shape in `attach` (:350), `delete` (:384), and `linkDocumentToItem` (:392):

```ts
async attach(file: Blob, input: AttachInput): Promise<VaultDocument> {
  const generation = this.captureSession();
  const doc = await this.inner.attach(file, input);   // write fully executes first
  this.assertSession(generation);
  …
}
async delete(id: string): Promise<void> {
  const generation = this.captureSession();
  await this.inner.delete(id);                        // deletion fully executes first
  this.assertSession(generation);
  …
}
```

This contradicts the module header (:22-27), which says the generation check exists so an operation fails "instead of completing (open handing back a blob, **attach finishing its write**)" under a vault the traveler just locked. For reads (`open`, `list`) suppressing delivery is sufficient; for writes the side effect has already landed in IndexedDB / the native filesystem before the check runs.

**Scenario.** A 15 MB attach (or a delete) is in flight on a slow store; the traveler taps Lock, or the 5-minute idle window passes mid-await. The call rejects with `VaultLockedError` — the UI reports it as locked/failed — but on next unlock the "failed" document is present in the vault; worse, the "failed" delete has permanently removed a document the traveler believes still exists because its deletion errored. Probe-verified with the real `EngineVaultService` over a stateful engine whose `put`/`remove` are held in flight: attach crossing `lock()` rejects **and** the document is stored; delete crossing `lock()` rejects **and** the document is gone.

**Coverage check.** `tests/vault-lock.test.ts:154-280` covers these mid-flight cases but its stub inner service is stateless and the tests assert only that the promise rejects — the side effect is structurally unobservable there.

**Proving test.** Stateful inner engine with a gateable `put`/`remove`: hold the write, `lock()`, release; assert rejection **and** unchanged engine state (attach → no document stored; delete → document still present; link → metadata unchanged).

### M14. Kotlin `setLockScreen` resolves before the wallpaper is set, and the actual set failure is swallowed

**Evidence.** `android/app/src/main/java/com/improvitinerary/app/WallpaperPlugin.kt:50-59`:

```kotlin
activity.runOnUiThread {
    try {
        rasterizeAndSet(svg, width, height)
        call.resolve()
    } catch (e: Exception) {
        call.reject("Failed to set wallpaper: ${e.message}")
    }
}
```

But `rasterizeAndSet` (lines 113-155) only *starts* the work: it calls `webView.loadDataWithBaseURL(...)` and returns. The bitmap creation and `WallpaperManager.setBitmap` happen later in `onPageFinished` → `postDelayed(…, 200)`, inside a catch whose whole body is `// Wallpaper set failed; silent degradation.` The try/catch around `rasterizeAndSet` can only catch synchronous load errors; `call.resolve()` fires immediately after the load is queued.

**Scenario.** The WebView render fails, the page never finishes, or `setBitmap` throws (e.g. `SecurityException`/IO): the exception is swallowed in the delayed runnable and the Capacitor call has already resolved successfully. On the TS side, `setWallpaper` (`src/services/wallpaper.ts:42-52`) therefore proceeds to `cacheSvg` and returns normally: the user tapped "Set as wallpaper", got no error anywhere, and the lock screen is unchanged — and the daily worker is left holding a cache whose set path fails the same way. (The worker path threads a `(Boolean) -> Unit` callback through the identical rasterize path precisely so success is only reported after the set; the plugin path has no equivalent signal.)

**Coverage check.** `tests/lifeline-wallpaper-wiring.test.ts` pins only names, `FLAG_LOCK`, registration, and the cache contract. `androidTest/WallpaperPluginTest.kt` is an enqueue smoke test and never invokes `setLockScreen`.

**Proving test.** Instrumented Android test (or refactor `rasterizeAndSet` to take the worker-style completion callback): invoke `setLockScreen` with a `WallpaperManager` path forced to fail; assert the `PluginCall` is rejected and not resolved before the delayed runnable completes; and a success case asserting resolution happens only after `setBitmap` returns.

### M15. The wallpaper raster is hard-coded 16:9 (1080×1920) for a 19.5:9 canvas; no caller ever supplies real device dimensions

**Evidence.** The only call site passes no dimensions — `src/ui/app.ts:10058`: `await setWallpaper(lifelineData);`. The bridge default, `src/services/wallpaper.ts:38-41`:

```ts
const dims = dimensions ?? { width: 1080, height: 1920, dpr: 1 };
const svg = renderLifelineSvg(lifeline, dims);
```

`renderLifelineSvg` (`src/core/lifeline-svg.ts:30-44`) rewrites only the opening tag's `width`/`height` to 1080/1920 and keeps `viewBox="0 0 390 844"`. Nothing in the wallpaper path reads the device's screen size. The Kotlin defaults agree with the wrong shape (`getInt("width", 1080)`/`1920`; the worker's `DEFAULT_WIDTH = 1080`, `DEFAULT_HEIGHT = 1920`), so the worker path inherits it via the cached dims file.

**Scenario.** Canvas aspect is 390/844 = 0.4621; the raster is 1080/1920 = 0.5625. The SVG carries no `preserveAspectRatio` attribute, so the default `xMidYMid meet` applies in the Kotlin WebView wrapper (`svg{width:100%;height:100%}`): scale = min(1080/390, 1920/844) = 2.275, content renders 887×1920 centred, leaving ~96 px transparent bands on each side of the bitmap (verified arithmetically). The lifeline's dark ground (the `#14101e` rect covers only the viewBox) therefore never reaches the bitmap's left/right edges on any device, and on a typical 19.5:9 phone `WallpaperManager` must additionally upscale/crop the already-letterboxed 16:9 bitmap to fill the taller screen, eating into the 24 pt text inset. Deterministic wrong output for the feature's primary action, on the default (and only) path.

**Coverage check.** `tests/lifeline-svg.test.ts` asserts only that the `width`/`height` attributes equal the requested dims × dpr and that the viewBox is unchanged; it never checks aspect compatibility, and itself uses 1080×1920 throughout.

**Proving test.** Call the default path (or `renderLifelineSvg` with the bridge defaults) and assert the produced SVG's width/height ratio equals the viewBox ratio within tolerance — fails today (0.5625 vs 0.4621), passes once defaults preserve the canvas aspect or real screen dimensions are plumbed through.

### M16. `restoreBackup` is atomic only for validation: a failure mid-write leaves a partially restored, mixed state while the UI reports plain failure

**Evidence.** `src/services/backup.ts:71`: "Check the whole file before writing anything, so a damaged file changes nothing." The pre-check (lines 72-82) covers only shape. The write loop (lines 88-99) is unguarded sequential awaits:

```ts
if (await store.get(collection, row.id)) { kept++; continue; }
await store.put(collection, row);
added++;
```

Any `store.put` rejection propagates out of `restoreBackup` — it never returns `{ok:false, reason}` — and every record written before the failure stays. This is not exotic: the real store is `SqliteStore`, whose every `put` re-exports and persists the whole database to IndexedDB (`src/services/store.ts`, `persist()`), so quota exhaustion part-way through a large restore is the natural trigger; the `SyncGateStore` journal write ahead of each synced put is a second per-record failure point.

**Scenario (probe-verified).** With `put` rigged to throw on the 2nd record, `restoreBackup` threw `disk full` and the store was left holding the restored trip but neither of the remaining collections. The caller (`src/ui/data-settings.ts:154-157`) catches the throw and shows the generic failure string — the user is told the restore failed while an arbitrary prefix of their data (trips and days but no items, or items whose days never landed) is now live, with no counts and no indication a retry is safe or needed. (A retry does converge, since restore is additive — that mitigates, but the mixed state is presented as "nothing happened".)

**Coverage check.** `tests/backup.test.ts` covers damaged/foreign files writing nothing; no test makes `put` fail mid-restore.

**Proving test.** A store that throws on the Nth `put`; assert `restoreBackup` returns `{ok:false}` (not a throw) and either the store is unchanged or the result/UI path reports the partial counts truthfully.

---

## LOW

### L1. The Pro entitlement cache never consults `until`; it is also not bound to a user

**Evidence.** `src/services/pro-entitlement-cache.ts:53-60` — `readEntitlementCache` rejects only snapshots older than 7 days (`GRACE_MS`, measured from `cachedAt`); the stored `until` is returned but never compared to `now`. `src/services/pro-controller.ts:38-49` adopts `cached.active` at cold start and fabricates `signedIn: true`; `onSignIn()` ignores the user id passed to it.

**Scenario.** User buys monthly Pro, entitlement cached with `until` = Jan 5. No connectivity until Jan 12. Cold start on Jan 12: the snapshot is under 7 days old, so the controller reports Pro active although the subscription expired a week earlier. Bounded: the server-gated tier-3 reads (`src/main.ts:293`) always re-read `myPro()`, so this cannot unlock the cloud features themselves; the exposure is the in-app Pro surfaces that read controller state (Plan's Pro section, the vault's Pro rows, export's `pro` flag). Same class, narrower: sign out of account A (Pro), sign in as B (never subscribed) offline — the cached `active: true` is adopted under B with no revalidation. A clean sign-out or account switch drops the cache, so that path needs a session expiry or an offline sign-in.

**Coverage check.** `tests/pro-entitlement-cache.test.ts` ages only `cachedAt`, never `until`.

**Proving test.** Cache entry with `until` yesterday and `cachedAt` now → expect `readEntitlementCache` to return `null` (or an inactive state); and a controller test that a cached snapshot from a different user id is not adopted.

### L2. An unfenced itinerary JSON preceded by a brace in the prose is never found

**Evidence.** `src/parse/itinerary-json.ts:236-252` (`extractJsonText`): candidates are fenced blocks, then only the **first** balanced `{…}` object in the text (`balancedObject(text, firstBrace)`). Scoring (`parseItineraryJson`, lines 279-308) ranks candidates but cannot choose an object that was never a candidate.

**Scenario (probe-verified).** Pasting `Note {draft} first. {"format":"improv-itinerary",…}` (unfenced): `parseItineraryJson` fails with "no JSON object was found in the pasted text", and `looksLikeItineraryJson` is false, so the import hub routes the paste to the document importer instead of the itinerary path. Narrow (fenced replies, the path the prompts produce, are unaffected), but deterministic for brace-bearing prose before an unfenced object.

**Coverage check.** `tests/import-paste.test.ts` covers leading prose only without an earlier brace; no brace-in-prose case in `tests/import.test.ts` or `tests/itinerary-json.test.ts`.

**Proving test.** Paste `Note {draft} first. ` + a minimal itinerary object → expect `parseItineraryJson(...).ok === true`.

### L3. The Plan day card does not filter dropped items before `authoredDayOrder`, so Plan and Today order the same day differently

**Evidence.** `src/core/day-order.ts:60`: "Dropped items should be filtered out by the caller." Every other caller does: `src/ui/day-list.ts:393` (`i.status !== 'dropped'`), `src/ui/journey.ts:52`, `src/core/today-header.ts:41`. The Plan call, `src/ui/app.ts:6264`:

```ts
const stops = authoredDayOrder(visible.filter((i) => i.kind !== 'bench'), dayOrderAnchorIds(day));
```

`visible` (`app.ts:6144-6162`) is filtered only by branch visibility, not by `status`. `authoredDayOrder` dedupes by `previousId` (`day-order.ts:73-78`), so a dropped item in the input competes for the link that should attach its successor to its predecessor.

**Scenario (probe-verified).** Day: B (anchor 09:00) → C (previousId B) → D (previousId C); drop C. Plan's input keeps C, which holds the `previousId === B` link; D links only to C, so it falls into the unlinked tail: Plan renders `[B, C(hidden at render), D]` → displayed B, D. Today's `day-list` input filters C, so D chains directly after B. In a denser chain (two linked successors after a dropped middle item), Plan and Today visibly diverge in order.

**Coverage check.** `tests/day-order.test.ts` never passes a dropped item in the input; no test renders the Plan day card with a dropped chain item.

**Proving test.** `authoredDayOrder` over the B→C→D chain with C dropped in the input set exactly as `app.ts:6264` builds it, asserting Plan's visible order equals `day-list`'s (or a render-level test of `renderPlanDay` with a dropped chain item).

### L4. The drop-time replan bench pool ignores branch visibility: the accepted replacement is then hidden by the branch filter

**Evidence.** Both drop sites build the pool from unfiltered day items — `benchIdeas: items.filter(i => i.kind === 'bench' && i.startMin === null && i.status === 'planned')` (`src/ui/app.ts` ~L7991 and ~L8666) — while the `dayItems` passed alongside is the branch-filtered `visible`. `proposeReplacement` (`src/core/replan.ts`) never checks `branchId`/`branchOptionId`; the placed copy keeps those fields, is saved on apply, and `visibleUnderBranch` (`app.ts:6144`) then hides it because its branch option is not the active one.

**Scenario.** Trip with branches; a bench idea belongs to the non-active option. The traveler drops an anchor; the replan offers that idea as "fits the gap"; they accept; it is saved — and never appears on the day, because it belongs to the inactive branch. No error, no explanation.

**Coverage check.** No branch case in `tests/replan*.test.ts` or the app-level replan tests.

**Proving test.** Pool containing a bench item with `branchOptionId` different from the day's active option → expect it excluded from proposals (or the proposal flagged), matching `visibleUnderBranch` semantics.

### L5. `SqliteStore.allByTrip` is the one entry point missing the `assertCollection` guard

**Evidence.** `src/services/store.ts`: `put` (:400), `get` (:412), `all` (:421), and `remove` (:438) each call `assertCollection(collection)`; `allByTrip` (:427-433) interpolates the collection name directly into SQL (`'select payload from ' + collection + ' where trip_id = ?'`) without it. `MemoryStore.allByTrip` has the same gap. The module's own comment (:66-74) states the rule the other methods follow: the name is interpolated into SQL, so an unknown name must be rejected.

**Honest scope.** Every in-app caller passes a literal collection name (`COLLECTION_NAMES` / `COLLECTIONS` constants), so there is no live untrusted path today. This is a guard-completeness gap against the module's stated invariant, not a live exploit.

**Coverage check.** `tests/store-sqlite.test.ts` collection-guard tests cover `put`/`get`/`all` only.

**Proving test.** `allByTrip` with an unknown collection name (e.g. `'items; drop table items'`) → expect the same "unknown collection" rejection as the other entry points, in both store implementations.

### L6. The default Capacitor watcher's stop/start race orphans a native watch

**Evidence.** `src/services/track-recording.ts:39-71`: one shared `stopped` flag and one shared `callbackId` serve every `watch()` the watcher ever starts. `start()` sets `stopped = false` and kicks off `watch()`, which learns its native watch id only asynchronously:

```ts
const id = await Geolocation.watchPosition({ enableHighAccuracy: true }, (position, err) => {
  if (stopped) return;
  …
});
if (!stopped) { callbackId = id; } else { await Geolocation.clearWatch({ id }); }
```

**Scenario.** `start()` (watch #1 pending) → `stop()` while `callbackId` is still `null` (nothing is cleared; `stopped = true`) → `start()` again (`stopped = false`) → watch #1's promise resolves: `stopped` is false, so it stores `callbackId = id1` and does not clear watch #1 → watch #2 resolves and overwrites `callbackId = id2`, orphaning id1 forever. While recording, two native watches feed `recordPoint` concurrently; `recordPoint` is an unserialised get→append→put, so two callbacks arriving together can each append from the same base and one point is lost. A later `stop()` mutes the orphan's callbacks via the flag, which is why this stays low; the stop→start→stop toggle is user-reachable (the Today quickbar toggle).

**Coverage check.** `tests/day-track.test.ts` injects a custom watcher; the default watcher path is never exercised.

**Proving test.** A fake `Geolocation` whose `watchPosition` promises resolve under test control: start → stop → start, resolve both, assert exactly one live watch remains and `clearWatch` was called for the orphaned id.

### L7. Global error capture writes the raw URL hash into the persisted, shareable error log

**Evidence.** `src/services/error-log.ts:179-187`:

```ts
function currentContext(): string {
  …
  if (location.hash) parts.push('route ' + location.hash);
  return parts.join(' · ');
}
```

Entries persist to `localStorage` (`error-log.ts:95-100`) and are exactly what Share diagnostics, the Settings export, and feedback emit (`src/ui/data-settings.ts:60-73`, `src/ui/app.ts:13437-13465`, `src/ui/plan-import.ts:1481-1492`). Meanwhile the client is built with `detectSessionInUrl: true` (`src/services/supabase-client.ts:88`), so on web a magic-link or OAuth return arrives as `#access_token=…&refresh_token=…` in that same hash, and supabase-js strips it only when it processes the URL — during `getSession()`, which runs after `store.init` (given up to its 15 s deadline at boot).

**Scenario.** Traveler opens the web build from an emailed magic link; any error captured in the window before session processing lands — a boot-degraded error, a render error — writes `'route #access_token=…'` into the log, where it persists across sessions and is one tap away from being pasted into a feedback message or shared diagnostics file. Bounded by `CONTEXT_MAX = 200` (`error-log.ts:36`, applied at :125): what persists is a non-usable prefix of the token rather than a credential — a disclosure wart in a log users are explicitly invited to share, not a live credential leak.

**Coverage check.** `tests/error-log.test.ts` pins the context format but never with a token-bearing hash.

**Proving test.** `recordError` with `location.hash = '#access_token=SECRET'` → assert the stored entry's context contains neither `SECRET` nor `access_token`.

### L8. The Phase C sync codec has no envelope-only fallback, despite a comment claiming one — latent today (live columns verified present), a trap for the next codec column

**Evidence.** `src/services/supabase-store.ts:175-188`:

```ts
/** … When the migration has not been applied yet, every new column returns
 *  null and the pull falls back to payload. */
function syncColumnsFor(collection: CollectionName): string {
  if (!isSyncedCollection(collection)) return ENVELOPE_COLUMNS;
  const codecCols = COLUMN_MAP[collection].map((s) => s.col);
  return ENVELOPE_COLUMNS + ',client_id,extras,' + codecCols.join(',');
}
```

PostgREST does not return nulls for a missing column — it errors the whole select (42703 / PGRST204). `pullCollection` issues `.select(syncColumnsFor(collection))` with no retry on `ENVELOPE_COLUMNS`; the error propagates, the collection's pull counts as failed, its cursor never advances, and no rows — payload included — are pulled for that collection, on every run. The claimed payload fallback exists only inside `applyRemote`, for rows that were successfully selected. Push side: `pushEntry` unconditionally merges `encodeRecord(...)` output into the upsert body, and `isPermanentSyncErrorCode` (`supabase-store.ts:477-488`) classifies `PGRST204` as permanent, so a missing column quarantines pushes after 3 attempts. Contrast `relational-sync.ts`, which has an explicit `schemaNotReady` guard for exactly this situation; the envelope engine has none. The codec already emits `category` (`src/services/sync-columns.ts:54`) whose column lives solely in the second migration file, and both migration files' headers still say "NOT applied".

**Live-state verification (why this is low, not high).** The Dec 20, 2026 migrations settlement applied **both** migrations to the live project and verified all 100 columns present afterwards, project `ACTIVE_HEALTHY` (`settlements/supabase-migrations-settlement.md`). So nothing is broken against the live backend today; the migration files' headers are simply stale. What remains is real but latent: the fallback the code comment promises does not exist, so the next time a codec column ships ahead of its migration, that collection's sync breaks outright (pulls fail wholesale, pushes quarantine) instead of degrading to payload-only as documented.

**Coverage check.** `tests/sync-columns.test.ts` exercises the codec in isolation; the fake clients in the supabase-store suites accept any select string, and none simulates a 42703/PGRST204 select or upsert error for a synced collection.

**Proving test.** Fake Supabase client whose `select`/`upsert` return `{code:'PGRST204'}` when the request names `client_id` (or `category` for items) but succeed for envelope-only requests; assert a pull still applies payload rows and a push still lands, with no quarantine. That test fails on the current code at the first select.

---

## Examined and found sound (condensed)

- **Purchase (other than the findings above):** product ids agree across client, server, and docs; server-side auth, bundleId, expiry, and revocation checks exist; Apple JWT construction is sound; Android cannot be charged (`iap.ts` forces platform `''` off iOS); `pro_grant` permissions are service-role-only — the defect in C1 is the call contract, not permissions.
- **Import:** `apply.ts` reimport gating, `apply-doc.ts`'s rollback pattern, `apply-ics`/`apply-statement` dedupe, the parse client ↔ `parse-document` function schema match, and `itinerary-json`'s other validation (calendar dates, past-midnight ends, duplicate-day merge, warn-don't-drop) all hold.
- **Sync codec:** script-compared — every `COLUMN_MAP` column exists in the two migrations and vice versa (68 columns, excluding `client_id`/`extras`); optionality flags match `types.ts`; explicit-null optionals survive via the `__nullKeys` extras mechanism. `decodeRow` is not on the production read path (payload is authoritative), so codec decode quirks cannot silently degrade live data. Relational undo identity and field-confirmation identity survive re-push (probed end to end). Backup validation basics (unknown collection, non-string ids, wrong format/version) reject before any write.
- **Today/replan:** `buildDayRecap` and `buildRecapMoney` correctness, behind-schedule, now-mode, adjust-day guards, forecast-last-good, and the replan engine's other validations (locked timed blocks, unknown refs, overlaps, starts-before-now) all hold.
- **Vault/offline:** `vault-crypto` (fresh IV per record, AES-GCM-256, fail-closed decrypt, transactional key load), `IndexedDbVaultEngine` single-transaction writes, `vault-native` serial queue and torn-index handling, offline-pack caps and abort behaviour, offline-contract conservatism.
- **Wallpaper/tracking (other than the findings above):** FV-05 stands (`backup.ts:39` filters `day-track:` on create, `:91` skips on restore); `settings` is local-only so tracks never sync; `deleteTrip` removes the trip's track records; Kotlin/TS names, keys, and cache file names match; haversine and `appendTrackPoint` dedupe/thinning are sound.
- **Boot:** `bootWithRetry` bounded at 2 attempts; error-log caps (100 entries, message 500 / context 200 / stack 4000) and storage touches that cannot throw inside handlers; failure-screen escaping; startup-flow dedupe.

## Method note

Seven area readers fanned out over the shipped tree (import/parsing, sync/backup/restore, offline/vault, purchase, Today/replan, wallpaper/tracking, boot/errors). Each candidate finding was then re-verified centrally: code path re-read end to end, guards elsewhere grepped, tests checked for existing coverage, and a running probe executed wherever the behaviour was probe-able (C2's chain, H1, H3, H4, M3, M4, M5, M6, M7, M8, M9, M11, M13, M16, L2, L3 were all reproduced by probe or trace against the tree's own modules). Known non-defects were excluded per the brief: `improv-iap-verify` answers 503 until the `APPLE_IAP_*` secrets exist; App Store products do not exist yet; `parse-document` answers `not_configured` until `ANTHROPIC_API_KEY` is set.
