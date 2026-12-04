# 0001: Remote schema shape for trips data

Status: ACCEPTED (Nov 28, 2026). See the Decision section below.

## Context

Three incompatible shapes exist in the repo today. Nothing has been applied
to the live Supabase project, and leg 2 sync (`src/services/supabase-store.ts`)
is a draft that is not wired into the app. The conflict, as recorded in
BUILDLOG.md:

1. **The app model** (`src/core/types.ts`, the shipped and tested truth):
   every record carries a client generated string `id`, and `createdBy` is a
   plain display string (for example `'maya'`) on Trip, Item, and the
   other records that carry it. No type carries an `updated_at` field. The
   local store engines (memory, SQLite via sql.js to IndexedDB) persist
   these records as they are.

2. **The leg 1 schema draft** (`supabase/schema.sql`, hardened, review
   only): relational tables in the `daybench` schema with `uuid` primary
   keys (`default gen_random_uuid()`), `created_by uuid not null default
   auth.uid()` referencing `auth.users`, composite foreign keys, and per
   operation RLS policies. The draft itself notes it has no `updated_at`
   columns because no type in types.ts carries one.

3. **The leg 2 sync draft** (`src/services/supabase-store.ts`): one generic
   remote shape per collection: `id text` primary key, `trip_id text`,
   `payload jsonb` holding the full record exactly as in types.ts,
   `updated_at timestamptz` as the client stamped last write wins clock,
   `updated_by uuid`, `deleted boolean`, `synced_at timestamptz`.

These cannot all be the remote shape. A record written by the app today
cannot be inserted into the leg 1 tables without translating its string id
to a uuid and its `createdBy` display string to an auth user uuid, and the
leg 1 tables cannot feed the leg 2 store, which expects text ids and a
payload column.

## Options

**Option A: Adopt the leg 1 relational schema (uuid PKs, created_by uuid
FK).** The app model changes: ids become server or client generated uuids,
`createdBy` stops being a display string and becomes (or is joined to) an
auth user id, with display names resolved elsewhere. Strongest relational
integrity and RLS story; largest change to the tested core model and to
every fixture, and the offline local store must mirror the same translation.

**Option B: Adopt the leg 2 document shape (id text, payload jsonb).** The
remote mirrors types.ts verbatim; the app model does not change at all.
Sync, the outbox, and last write wins work on whole records. Weaker
relational guarantees: cross trip references and per field constraints live
in application code and RLS on trip membership rather than in foreign keys,
and querying inside payloads is jsonb work.

**Option C: Hybrid mapping layer.** Keep the app model as is locally and
the leg 1 schema remotely, with a translation layer at the sync boundary
(string id to uuid, display string to user id, record to columns). Both
sides keep their preferred shape; the cost is a permanent bidirectional
mapping that every future field change must pass through, and a new class
of sync bugs where the mapping, not the data, is wrong.

## Recommendation (from the types alone)

Option B. The reasoning uses only what types.ts already commits to:

- Ids are client generated strings on every record, and the local offline
  store already persists them. Option B is the only remote shape that
  accepts those ids unchanged; A and C both insert a translation between
  the model and at least one store.
- `createdBy` is a display string in the model, with values an auth uuid
  cannot represent. Option A's `created_by uuid` FK cannot hold the model's
  existing values at all; the model would have to change meaning, not just
  format.
- No type carries `updated_at`, so the last write wins clock is sync
  metadata, which is exactly where the leg 2 shape keeps it (a column
  beside the payload, never a field inside the record).
- The leg 1 draft's own header concedes the model drives the schema ("No
  updated_at columns: no type in src/core/types.ts carries one"), which
  points the same way: the schema should be regenerated from the model,
  not the model rewritten to fit the schema draft.

This was a recommendation inside a PROPOSED record. The data model v2
panel legs have since landed: Claude's design in
`docs/panel/33-data-model-v2-claude.md` and GPT's design, recovered
verbatim, in `docs/panel/37-data-model-v2-gpt-recovered.md`. The Decision
section below records what was accepted from their convergence. The
hardening work in the leg 1 draft (per operation RLS, membership rules,
server side share tokens, the allowlist shared read function) is worth
carrying into whichever shape wins; none of it depends on uuid PKs.

## Decision (accepted Nov 28, 2026)

Both panel models were read in full (docs/panel/33, Claude; docs/panel/37,
GPT). On the points where they converge, the remote shape is decided:

- **Client generated ids.** Ids are minted on the client, offline, before
  any network request, and are canonical UUIDs. No server round trip and
  no translation layer between the local store and the remote shape
  (Option C is rejected; Option A's server side uuid generation and
  `created_by uuid` FK as the record identity are also rejected).
- **Envelope plus payload document shape in Postgres.** Each synced
  record is stored as an envelope of key columns (identity, trip
  membership, authorship, sync stamps) beside a `payload jsonb` holding
  the record as the app model carries it. This is Option B's document
  shape with the envelope made explicit, not the leg 1 fully relational
  shape.
- **Hybrid last write wins.** Conflicts resolve per whole record (never
  per field) on a hybrid timestamp: the client stamp, kept monotonic
  against stamps the device has already seen, with a server stamp beside
  it as the pull cursor and server side clamping of future stamps.
- **Outbox based sync.** Every local mutation and its outbox entry are
  committed in one local transaction; the outbox flushes in order and
  pushes are idempotent, so a retry never double applies.
- **Tombstone deletes.** Deletion is a permanent tombstone, and delete
  wins over a concurrent edit. User facing removal stays the separate,
  reversible `status: 'dropped'`; restoring a tombstoned record means
  creating a new record.
- **Authorship is not a display string.** The display value in today's
  `createdBy` is presentation only and never an authorization identity;
  account identity lives in the envelope, display names resolve
  separately.
- **Server authoritative concerns stay server side.** Membership,
  invitations, and share links are server commands, never ordinary
  synced edits; share reads stay on the allowlist path with hashed,
  one time secrets.

## Where the two panel models still differ

Accepting the convergence above does not paper over these real
differences between docs/panel/33 and docs/panel/37. Each is an open
implementation choice to settle when leg 2 is wired, not a settled part
of this decision:

1. **Id format in detail.** Claude: bare canonical UUID v4, stored as
   `uuid` in Postgres, with deterministic UUID v5 day ids derived from
   trip and date. GPT: string ids keep their `prefix_<uuid>` form, legacy
   strings remain valid, domain primary keys are `text` in Postgres
   (only account ids are `uuid`), and it explicitly rejects forcing one
   day per trip and date (it removes the `unique (trip_id, date)`
   constraint and gives days a sort key instead of a derived id).
2. **How far the payload goes.** Claude promotes only keys, foreign key
   inputs, RLS inputs, and authorship to columns and puts everything
   else in `payload`. GPT rejects a generic `id, trip_id, payload jsonb`
   table as the authoritative database and designs normalized domain
   tables, with JSONB only for nested values such as branch options, a
   branch window, and the schedule. The accepted envelope plus payload
   shape follows Claude here; GPT's position is recorded as the
   dissenting one.
3. **What orders last write wins.** Claude: the hybrid client timestamp
   described above, tie broken by `updated_by`. GPT: server acceptance
   order only, allocated as a server revision under a trip lock; device
   timestamps are never used for ordering, and a stale base revision is
   diagnostic, not a rejection. The accepted rule is the hybrid stamp;
   GPT's server order is the recorded alternative if hybrid stamps prove
   unreliable in testing.
4. **Scope of the v2 model changes.** Claude keeps `startMin`/`endMin`,
   integer `sortOrder`, and `costAmount` as a number, and defers time
   zones, multi day spans, and ordering keys to a later version. GPT
   replaces all three in v2 (a zoned `Schedule` union, fractional
   `sortKey`, decimal string money) and adds companions, item
   participants, and per check privacy and assignees in v2. This
   decision accepts neither scope wholesale: the schema shape above is
   settled, the field level scope is not.
5. **Outbox contents.** Claude's outbox stores references and coalesces
   repeated upserts of one row, reading the row's current state at
   flush. GPT's outbox stores immutable operation envelopes that are
   never mutated after the first send attempt, are never coalesced, and
   replay to their original receipt.
6. **Branch deletion.** Claude: tombstoning a branch does not rewrite
   its items; derivation treats them as unbranched. GPT: branch deletion
   detaches live items and clears both branch fields in the same
   transaction, and removing an option that a live item references is
   rejected until the items are reassigned or detached by command.
   (On days they also differ, as a consequence of point 1: Claude's
   deterministic day ids force an exception where a day tombstone can
   flip back under last write wins; GPT has no such exception.)
7. **Events.** Claude: `ItemEvent` rows are created on the client and
   pushed as appends through the outbox, gaining an `actorId`. GPT:
   events for synced mutations are generated on the server; local only
   events are imported at migration as marked historical records, not as
   server observed actions.

## Migration outline (supported by both models)

- **Snapshot first.** A full export or backup of the current local store
  is written before any transform, and the v1 tables are kept (renamed,
  or archived with format version and checksum) until validation
  succeeds. Nothing is erased up front.
- **One time id mapping.** Existing string ids are mapped once into the
  v2 id space through a stable, permanent legacy id mapping
  (`id_map`), and every reference (`dayId`, `branchId`, `itemId`,
  `tripId`, and the rest) is rewritten through that same mapping.
- **No silent data loss.** Every v1 record either arrives in v2 or
  lands in a visible quarantine (Claude) or Needs review collection
  (GPT) with its complete original body and a reason. Records that fail
  validation stay local and flagged; they are never dropped, coerced,
  or uploaded as valid.
- **Authorship is never inferred.** The original `createdBy` display
  string is preserved (as a display label or in the migration log); no
  account identity is guessed from it. Account attribution is set only
  by an explicit claim or sync adoption step by the signed in user.
- **Counts reconcile before cutover.** Per table, the v2 count plus the
  quarantine count must equal the v1 count, after accounting for logged
  merges; a mismatch rolls back and leaves v1 untouched. On the server,
  v2 is built as new objects beside the draft rather than altered in
  place, so dropping v2 is a clean rollback.
- **First sync is ordered and expected clean.** Rows are enqueued and
  flushed parent first (trips, days, branches, items, checks, then
  events), and any rejection during the migration sync is surfaced per
  row, never auto discarded.

## Consequences if Option B is adopted

- `supabase/schema.sql` is rewritten as per collection sync tables plus
  membership and share tables, keeping the leg 1 hardening policies.
- Leg 2's store can be wired without a mapping layer; its assumed remote
  shape becomes the real one.
- BookingDetails train and event fields (station, coach, seat, venue,
  section) remain a separate, later model change in types.ts; payload jsonb
  absorbs them without a migration when they land.
