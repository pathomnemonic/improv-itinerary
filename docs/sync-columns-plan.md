# Sync layer migration plan: real columns (decision 0004)

Written Dec 14, 2026. Nothing here is applied. Orion applies migrations and owns the live project.

## Where things stand (checked in the tree, Dec 14)
- Envelope sync is built (`src/services/supabase-store.ts`, 2,116 lines, SYNC_ORDER over nine
  collections) against tables that hold `payload jsonb` plus envelope columns.
- **Undo entries and field confirmations sync is already written client side**
  (`src/services/relational-sync.ts`, `REMOTE_UNDO_KINDS` already includes `edit`). It waits on
  `supabase/migrations/2026-12-07-sync-edit-created-by.sql` being applied; until then it reports
  `relationalSchemaPending()` and changes nothing. So the work left is applying and verifying
  that migration, not wiring.
- **The profile client is already wired** (`profile-service.ts`, `ui/profile.ts`, started from
  `main.ts`, member faces via `trip_member_faces`). Known gaps: clearing home currency does not
  reach the account (the client omits an empty value; the column is nullable and its check allows
  null, so sending null should work, to confirm against the live column), and no live round trip is
  recorded.
- Server functions that read payload keys and must move to columns: `get_shared_trip` (reads
  trip, day, branch, item payload keys through the allowlist), `delete_my_app_data`, the transfer
  function, and `supabase/schema.sql` itself.

## Sequencing
0. **Purchase flow first.** Its backend is done (`2c1ce48`); the device passes are Orion's. The
   column work touches different tables, so it does not block on those passes, but its migrations
   are numbered after `2026-12-13-pro-record-purchase-max-until.sql` and must not be applied until
   the two Pro migrations are in.
1. **Apply what is already written** (Orion, staging, then live): `2026-12-07-sync-group-records`,
   `2026-12-07-sync-edit-created-by`, `2026-12-06-profiles` check. Run the two device conflict
   drill and a profile round trip. This closes the undo, confirmation and profile items with no new
   code.
2. **Main moves first.** Orion lands the Dec 11 deletion merge (6163cea) after diffing against the
   deployed `delete-account` v3. At last fetch origin/main was still d3a1a1b, which is an ancestor of
   this branch. I start the column branch only after main moves, merge it in, and re-read
   `delete-my-app-data` and `schema.sql` so I do not collide with the deletion work.
3. Column migration, in the phases below, each its own commit, tests and doc.

## Phases (expand, dual write, contract)
**A. Codec and tests, no schema.** New module `src/services/sync-columns.ts`: per collection, record
to row (columns plus extras) and back. Test: for every record in the fixtures and a fuzz generator,
decode(encode(r)) equals r, and every types.ts key is on exactly one side. Unknown keys survive in
extras. Ids stay mapped through `toRemoteId`.

**B. Additive SQL** (`supabase/migrations/2026-12-xx-sync-columns-add.sql`): add typed nullable
columns and an `extras jsonb` per table, keep `payload`. Backfill from payload server side,
idempotent, in batches. No constraint yet beyond types.

**C. Dual write, read columns first.** Client pushes columns, extras and the full payload; pull reads
columns and falls back to payload when columns are null. Old clients keep working on payload. A
`schema_v` stamp on rows plus a minimum client version check decide when phase D is safe.

**D. Constrain.** Add NOT NULL, CHECKs, and foreign keys (items to days and branches) as NOT VALID,
then VALIDATE after backfill. Parent first push order is already in SYNC_ORDER; tombstoned parents
need a decision (keep FK, parents are never hard deleted). Rewrite `get_shared_trip`, delete and
transfer functions to read columns; extend the share sanitizer tests (still an allowlist, fail
closed).

**E. Contract.** Stop writing payload, drop it (or keep as extras only). Update `schema.sql`.

## Risks to settle before B
- Rollback: expand phases are reversible by dropping columns; E is not, so E waits for a stable
  period and Orion's backup.
- The hybrid stamp compare uses stable payload JSON today; it moves to columns plus extras. The
  tiebreak (`sync-conflict-drill.md`) needs rewriting and re-running.
- Fields that look free-form but are filtered in the UI (booking subtype, carrier) become columns by
  the rule in decision 0004; I will list the exact column map for review before writing SQL.
- Real trips already on devices: the migration must not require a re-upload. The backfill is
  server side; devices adopt columns on next pull.

## Ownership
Mine: decision doc, codec, client changes, tests, SQL drafts, doc updates. Orion: staging, applying,
backups, deploys, live verification, device passes. The owner: sign-off on the column map and on when
phase E happens.

## Phase B draft (Dec 14): `supabase/migrations/2026-12-14-sync-columns-add.sql`
DRAFT, NOT APPLIED to any project. Generated from the column map (`src/services/sync-columns-sql.ts`);
a test fails if the file drifts or if it ever contains a drop, a type change or a delete. Do not
re-apply the Dec 7 migrations.
- Adds nullable typed columns, `client_id`, `extras` and a `(trip_id, client_id)` index to the nine
  tables. Nothing is dropped or constrained; `payload` stays and is still written by every client.
- Backfills in one transaction with each table's envelope trigger disabled, so `synced_at` (the pull
  cursor) is not bumped and no client re-pulls everything. It needs a role allowed to alter the tables
  (the migration owner).
- Reference columns resolve through the parents' `client_id`. A reference whose parent is missing, or
  a list only partly resolvable, stays null (the payload still holds the original). The final selects
  report those counts: review them before phase C.
- Tombstone rows (payload is only an id marker) keep null columns.
- Rehearsed here against a stand-in schema in an embedded Postgres (pglite): fixture-shaped rows,
  malformed numbers and dates, null optionals, unknown keys, a missing parent, a partly resolvable list,
  a tombstone, and a second run. This is not the live project: RLS, grants and the real envelope guard
  were not exercised, so staging comes first.
- Lock note for Orion: the updates rewrite every row of the nine tables once. Fine at today's size
  (the group tables are empty); check row counts on staging before live.

## Phase C (Dec 14): client dual write, on the branch, off by default
`SupabaseStore` option `writeColumns` (default false; `main.ts` is unchanged, so no build writes
columns). Code: `columnsFor`, `checkColumns` in `src/services/supabase-store.ts`; tests:
`tests/sync-columns-dual-write.test.ts`.
- On: every push of a live record sends the typed columns, `client_id` and `extras` beside the full
  `payload`. Tombstones send the id marker only.
- **Unknown column fallback:** if the server refuses a column (PGRST204 / 42703: the migration is not
  applied there), the store retries that push payload only and stops sending columns for the session.
  Nothing is lost or quarantined.
- **Reads stay payload first. This differs from the plan text above ("read columns first").** An old
  client writes only the payload, so it leaves the columns stale; reading columns first would then
  resurrect old values. While old clients can exist, payload is the truth on read, and the store only
  counts how often the columns agree (`columnAgreement()`). Flipping reads to columns belongs to phase D,
  after the minimum client version is raised and the agreement count is clean on staging.
- Pull selects `*` while columns are on, so the check can see them.
- To try it on staging: apply the additive migration there, build with `writeColumns: true`, run two
  devices, and watch `columnAgreement()`.
