# Column map for synced records (for owner review before any SQL)

Source of truth: `COLUMN_MAP` in `src/services/sync-columns.ts`; `tests/sync-columns.test.ts` fails if
a `types.ts` key is neither mapped nor an envelope key, and round trips every fixture trip.
Envelope columns on every table (unchanged): `id uuid pk, trip_id uuid, updated_at, updated_by uuid,
deleted, synced_at`. New on every table: `client_id text not null` (the local string id, because the
uuid is a one way hash) and `extras jsonb not null default '{}'` (keys the map does not know, and
which optional fields were explicitly null).

| Table | Columns (type) | jsonb columns |
|---|---|---|
| trips | title text, start_date date, end_date date, destinations text[], created_by_name text, created_at timestamptz | none |
| days | date date, title text, note text | protected_gaps, cut_order (nested, not queried) |
| branches | day_id uuid, label, scope, selected_option_id text, created_by_name, origin | options (share view reads it) |
| items | day_id uuid, for_check_id uuid, substitute_for_ids uuid[], kind, title, notes, gloss, start_min/end_min/duration_min/leave_by_buffer_min/sort_order int, daypart, time_flex, importance, status, visibility, branch_id uuid, branch_option_id, cost_amount/cost_max_amount numeric, cost_currency, created_by_name, created_at | suggest, coords, conditions, booking |
| checks | day_id uuid, item_id uuid, reserved_item_id uuid, recurrence_of uuid, title, notes, deadline date, deadline_time_min int, done bool, status, assignee, completed_by, completed_at timestamptz, created_by_name, created_at, generated bool, source_ref, country | deadline_anchor, recurrence, item_snapshot |
| item_events | item_id uuid, type, at timestamptz, detail | none |
| companions | name, created_by_name | none |
| votes | subject_kind, subject_id text, companion_id uuid, choice, at timestamptz | none |
| cost_splits | item_id uuid, companion_ids uuid[], settled_companion_ids uuid[] | none |

## Decisions I need confirmed
1. **`client_id` beside the uuid id.** The uuid is a hash of the local string id, so it cannot be
reversed. Without `client_id` a pulled row could not restore the local id. References are uuid
columns (real foreign keys possible); on pull they resolve back through the parent rows' `client_id`.
2. **`created_by_name`.** The display string stays a label, never an identity (decision 0001). Account
authorship stays in `updated_by`.
3. **Some columns are still jsonb** (booking, options, conditions, suggest, coords, anchors): nested
values, and `booking` and `options` are read by the share view. `booking_subtype` and `carrier`
are not promoted yet; promote them when a server function or query needs them, in a later
additive migration. Say if you want them now.
4. **Timestamps** come back from Postgres as `+00:00`; the codec normalizes to the app's
`toISOString()` form, so records the app wrote round trip exactly. A record with a non
standard timestamp string is normalized once.
5. `fixture` on Trip has no column: fixture trips are never synced.
