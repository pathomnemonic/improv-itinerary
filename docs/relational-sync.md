# Undo entries and field confirmations in sync

Code: `src/services/relational-sync.ts` (plan, row mapping, runner), called from
`SupabaseStore.runSync` after the envelope push and pull. Tests: `tests/relational-sync.test.ts`.

Both collections stay out of the envelope sync order (their tables have no stamp, tombstone or
cursor). Each run diffs this device's rows for a member trip against the server's rows.

## Rules
- Identity: undo id = `toRemoteId(local id)`; confirmation id = `toRemoteId('fc|trip|item|field')`, so two
  devices confirming one field converge on one row (the table is unique on trip, item, field; the
  client upserts on that key). A pulled row takes the server uuid as its local id.
- Deletes: a "known" set (ids on both sides after the last run) tells a delete from a new row. Missing
  here and known: delete there. Missing there and known: delete here. Delete beats edit.
- Undo entries: immutable; consuming one deletes it, so it disappears everywhere. Only the writer's own
  rows are pulled (`created_by = me`), so another member's undo stack is never mine to replay. Pulled
  payloads pass the strict parser or are ignored (and not deleted).
- Field confirmations: later `confirmed_at` wins and the older side is rewritten; a pulled row with no
  `value` never confers certainty (old-record rule).
- `edit` undo entries stay on the device until the server's kind check admits `edit`.
- If the server lacks a column below, the run reports `relationalSchemaPending()` and changes nothing; it
  is not counted as a sync failure.

## Migration the client needs (draft, not applied)
```sql
alter table daybench.undo_entries drop constraint undo_entries_kind_check;
alter table daybench.undo_entries add constraint undo_entries_kind_check
  check (kind in ('reflow','disruption','branch','edit','generic'));
alter table daybench.undo_entries add column created_by uuid not null default auth.uid();
create index undo_entries_created_by_idx on daybench.undo_entries (trip_id, created_by);
alter table daybench.field_confirmations add column value text null;
```
Then flip `REMOTE_UNDO_KINDS` in relational-sync.ts to include `'edit'`.
Not carried remotely: the per-trip `seq` tiebreak (entries order by created_at, then id).
