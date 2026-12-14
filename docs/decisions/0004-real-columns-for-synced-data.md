# 0004: Synced and shared data gets real columns

Status: ADOPTED by the owner (Dec 14, 2026), on the Nov 29, 2026 ruling ("uuid keys with real
columns for shared and synced data", recorded in `src/core/field-confirmations.ts`).
Amends 0001: its envelope plus payload shape is replaced for the nine envelope collections.
Everything else in 0001 stands: client generated ids, hybrid last write wins, outbox, tombstones,
authorship in the envelope, membership and share links as server commands.

## What changes
- Each synced collection (trips, days, branches, items, checks, item_events, companions, votes,
  cost_splits; share_links stays a server command) stores every field of its `src/core/types.ts`
  record in a typed column. `payload jsonb` stays only for small extras: nested values that nobody
  queries or constrains (for example booking detail blobs, branch option lists, free-form notes) and
  fields a newer client adds before the schema learns them.
- No new model fields. Columns are derived from types.ts as it is; a field that is not in types.ts
  does not get a column.
- Envelope columns (`id, trip_id, updated_at, updated_by, deleted, synced_at`) and the guard trigger
  are unchanged. RLS is unchanged.
- undo_entries and field_confirmations already have real columns (their jsonb is a snapshot, which is
  an allowed extra). profiles already has real columns.

## Rule for what stays in jsonb
A field goes in `extras` only if all three hold: it is never filtered, joined, sorted or constrained
by the server; it is nested or variable in shape; and no server function (share view, delete, replan)
reads it. Anything else is a column. The split is written once, in one codec module, with a test that
every key of every types.ts record is accounted for on one side or the other.

Plan: `docs/sync-columns-plan.md`.
