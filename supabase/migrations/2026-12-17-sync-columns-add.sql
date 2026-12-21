-- ==========================================================================
-- Migration: additive real columns for the nine synced envelope tables
-- (decision 0004, phase B).
--
-- *** APPLIED to the live project on Dec 20, 2026 and verified (leg 15
-- settlement: settlements/supabase-migrations-settlement.md in the fix
-- round records). ***
--
-- What it does:
--   For each of the nine synced tables (trips, days, branches, items,
--   checks, item_events, companions, votes, cost_splits), this migration
--   adds:
--     1. A client_id text column (the local string id, because the uuid
--        envelope id is a one-way hash and cannot be reversed).
--     2. An extras jsonb column (default '{}') for keys the column map
--        does not know and for recording which optional fields were
--        explicitly null.
--     3. Every typed column from docs/sync-columns-map.md, all nullable
--        (phase B adds no constraints; that is phase D).
--     4. A server-side backfill of every new column from the existing
--        payload jsonb, idempotent (only where the column is still null
--        and the payload key exists).
--
-- What it does NOT do:
--   - Drop, rename, or retype any existing column.
--   - Remove the payload column (that is phase E).
--   - Add NOT NULL, CHECK, or foreign key constraints (phase D).
--   - Touch any table outside the nine synced envelope tables.
--   - Touch profiles, undo_entries, field_confirmations, trip_members,
--     trip_comments, pro_entitlements, replan_usage, replan_queue,
--     share_links, or public.feedback.
--
-- Idempotency: every statement uses IF NOT EXISTS or is guarded by a
-- WHERE column IS NULL check on the backfill, so the file is safe to
-- run twice with no effect the second time.
--
-- Preserves every existing row: all new columns are nullable, and the
-- backfill copies from payload only where the column is null, so a row
-- that already has a column value is never overwritten.
-- ==========================================================================

-- =====================================================================
-- TRIPS
-- =====================================================================
alter table daybench.trips add column if not exists client_id text;
alter table daybench.trips add column if not exists extras jsonb not null default '{}';
alter table daybench.trips add column if not exists title text;
alter table daybench.trips add column if not exists start_date date;
alter table daybench.trips add column if not exists end_date date;
alter table daybench.trips add column if not exists destinations text[];
alter table daybench.trips add column if not exists created_by_name text;
alter table daybench.trips add column if not exists created_at timestamptz;

update daybench.trips set
  client_id = payload ->> 'id'
where client_id is null and payload ->> 'id' is not null;

update daybench.trips set
  title = payload ->> 'title'
where title is null and payload ->> 'title' is not null;

update daybench.trips set
  start_date = (payload ->> 'startDate')::date
where start_date is null and payload ->> 'startDate' is not null;

update daybench.trips set
  end_date = (payload ->> 'endDate')::date
where end_date is null and payload ->> 'endDate' is not null;

update daybench.trips set
  destinations = array(select jsonb_array_elements_text(payload -> 'destinations'))
where destinations is null and jsonb_typeof(payload -> 'destinations') = 'array';

update daybench.trips set
  created_by_name = payload ->> 'createdBy'
where created_by_name is null and payload ->> 'createdBy' is not null;

update daybench.trips set
  created_at = (payload ->> 'createdAtISO')::timestamptz
where created_at is null and payload ->> 'createdAtISO' is not null;

-- =====================================================================
-- DAYS
-- =====================================================================
alter table daybench.days add column if not exists client_id text;
alter table daybench.days add column if not exists extras jsonb not null default '{}';
alter table daybench.days add column if not exists date date;
alter table daybench.days add column if not exists title text;
alter table daybench.days add column if not exists note text;
alter table daybench.days add column if not exists protected_gaps jsonb;
alter table daybench.days add column if not exists cut_order jsonb;

update daybench.days set
  client_id = payload ->> 'id'
where client_id is null and payload ->> 'id' is not null;

update daybench.days set
  date = (payload ->> 'date')::date
where date is null and payload ->> 'date' is not null;

update daybench.days set
  title = payload ->> 'title'
where title is null and payload ->> 'title' is not null;

update daybench.days set
  note = payload ->> 'note'
where note is null and payload ->> 'note' is not null;

update daybench.days set
  protected_gaps = payload -> 'protectedGaps'
where protected_gaps is null and payload -> 'protectedGaps' is not null;

update daybench.days set
  cut_order = payload -> 'cutOrder'
where cut_order is null and payload -> 'cutOrder' is not null;

-- =====================================================================
-- BRANCHES
-- =====================================================================
alter table daybench.branches add column if not exists client_id text;
alter table daybench.branches add column if not exists extras jsonb not null default '{}';
alter table daybench.branches add column if not exists day_id uuid;
alter table daybench.branches add column if not exists label text;
alter table daybench.branches add column if not exists scope text;
alter table daybench.branches add column if not exists options jsonb;
alter table daybench.branches add column if not exists selected_option_id text;
alter table daybench.branches add column if not exists created_by_name text;
alter table daybench.branches add column if not exists origin text;

update daybench.branches set
  client_id = payload ->> 'id'
where client_id is null and payload ->> 'id' is not null;

-- day_id is a uuid reference: the payload carries the local string id,
-- and the envelope uuid is a deterministic hash of it. The backfill
-- cannot compute that hash in SQL (it lives in the client's id-map.ts),
-- so day_id is left null here; phase C's dual-write populates it going
-- forward, and a one-time backfill script (run by Orion) can fill
-- historical rows using the client_id values on the days table.
-- For now we skip day_id backfill.

update daybench.branches set
  label = payload ->> 'label'
where label is null and payload ->> 'label' is not null;

update daybench.branches set
  scope = payload ->> 'scope'
where scope is null and payload ->> 'scope' is not null;

update daybench.branches set
  options = payload -> 'options'
where options is null and payload -> 'options' is not null;

update daybench.branches set
  selected_option_id = payload ->> 'selectedOptionId'
where selected_option_id is null and payload ->> 'selectedOptionId' is not null;

update daybench.branches set
  created_by_name = payload ->> 'createdBy'
where created_by_name is null and payload ->> 'createdBy' is not null;

update daybench.branches set
  origin = payload ->> 'origin'
where origin is null and payload ->> 'origin' is not null;

-- =====================================================================
-- ITEMS
-- =====================================================================
alter table daybench.items add column if not exists client_id text;
alter table daybench.items add column if not exists extras jsonb not null default '{}';
alter table daybench.items add column if not exists day_id uuid;
alter table daybench.items add column if not exists kind text;
alter table daybench.items add column if not exists title text;
alter table daybench.items add column if not exists notes text;
alter table daybench.items add column if not exists for_check_id uuid;
alter table daybench.items add column if not exists substitute_for_ids uuid[];
alter table daybench.items add column if not exists gloss text;
alter table daybench.items add column if not exists start_min integer;
alter table daybench.items add column if not exists end_min integer;
alter table daybench.items add column if not exists duration_min integer;
alter table daybench.items add column if not exists daypart text;
alter table daybench.items add column if not exists suggest jsonb;
alter table daybench.items add column if not exists coords jsonb;
alter table daybench.items add column if not exists time_flex text;
alter table daybench.items add column if not exists importance text;
alter table daybench.items add column if not exists leave_by_buffer_min integer;
alter table daybench.items add column if not exists conditions jsonb;
alter table daybench.items add column if not exists booking jsonb;
alter table daybench.items add column if not exists branch_id uuid;
alter table daybench.items add column if not exists branch_option_id text;
alter table daybench.items add column if not exists status text;
alter table daybench.items add column if not exists sort_order integer;
alter table daybench.items add column if not exists cost_amount numeric;
alter table daybench.items add column if not exists cost_max_amount numeric;
alter table daybench.items add column if not exists cost_currency text;
alter table daybench.items add column if not exists created_by_name text;
alter table daybench.items add column if not exists visibility text;
alter table daybench.items add column if not exists created_at timestamptz;

update daybench.items set
  client_id = payload ->> 'id'
where client_id is null and payload ->> 'id' is not null;

-- day_id, for_check_id, branch_id: uuid references whose backfill
-- requires the id-map hash. Left null; phase C dual-write fills them
-- going forward, and a backfill script fills historical rows.

update daybench.items set
  kind = payload ->> 'kind'
where kind is null and payload ->> 'kind' is not null;

update daybench.items set
  title = payload ->> 'title'
where title is null and payload ->> 'title' is not null;

update daybench.items set
  notes = payload ->> 'notes'
where notes is null and payload ->> 'notes' is not null;

update daybench.items set
  gloss = payload ->> 'gloss'
where gloss is null and payload ->> 'gloss' is not null;

update daybench.items set
  start_min = (payload ->> 'startMin')::integer
where start_min is null and payload ->> 'startMin' is not null and payload ->> 'startMin' ~ '^\-?[0-9]+$';

update daybench.items set
  end_min = (payload ->> 'endMin')::integer
where end_min is null and payload ->> 'endMin' is not null and payload ->> 'endMin' ~ '^\-?[0-9]+$';

update daybench.items set
  duration_min = (payload ->> 'durationMin')::integer
where duration_min is null and payload ->> 'durationMin' is not null and payload ->> 'durationMin' ~ '^\-?[0-9]+$';

update daybench.items set
  daypart = payload ->> 'daypart'
where daypart is null and payload ->> 'daypart' is not null;

update daybench.items set
  suggest = payload -> 'suggest'
where suggest is null and payload -> 'suggest' is not null;

update daybench.items set
  coords = payload -> 'coords'
where coords is null and payload -> 'coords' is not null;

update daybench.items set
  time_flex = payload ->> 'timeFlex'
where time_flex is null and payload ->> 'timeFlex' is not null;

update daybench.items set
  importance = payload ->> 'importance'
where importance is null and payload ->> 'importance' is not null;

update daybench.items set
  leave_by_buffer_min = (payload ->> 'leaveByBufferMin')::integer
where leave_by_buffer_min is null and payload ->> 'leaveByBufferMin' is not null and payload ->> 'leaveByBufferMin' ~ '^\-?[0-9]+$';

update daybench.items set
  conditions = payload -> 'conditions'
where conditions is null and payload -> 'conditions' is not null;

update daybench.items set
  booking = payload -> 'booking'
where booking is null and payload -> 'booking' is not null;

update daybench.items set
  branch_option_id = payload ->> 'branchOptionId'
where branch_option_id is null and payload ->> 'branchOptionId' is not null;

update daybench.items set
  status = payload ->> 'status'
where status is null and payload ->> 'status' is not null;

update daybench.items set
  sort_order = (payload ->> 'sortOrder')::integer
where sort_order is null and payload ->> 'sortOrder' is not null and payload ->> 'sortOrder' ~ '^\-?[0-9]+$';

update daybench.items set
  cost_amount = (payload ->> 'costAmount')::numeric
where cost_amount is null and payload ->> 'costAmount' is not null and payload ->> 'costAmount' ~ '^\-?[0-9]*\.?[0-9]+$';

update daybench.items set
  cost_max_amount = (payload ->> 'costMaxAmount')::numeric
where cost_max_amount is null and payload ->> 'costMaxAmount' is not null and payload ->> 'costMaxAmount' ~ '^\-?[0-9]*\.?[0-9]+$';

update daybench.items set
  cost_currency = payload ->> 'costCurrency'
where cost_currency is null and payload ->> 'costCurrency' is not null;

update daybench.items set
  created_by_name = payload ->> 'createdBy'
where created_by_name is null and payload ->> 'createdBy' is not null;

update daybench.items set
  visibility = payload ->> 'visibility'
where visibility is null and payload ->> 'visibility' is not null;

update daybench.items set
  created_at = (payload ->> 'createdAtISO')::timestamptz
where created_at is null and payload ->> 'createdAtISO' is not null;

-- =====================================================================
-- CHECKS
-- =====================================================================
alter table daybench.checks add column if not exists client_id text;
alter table daybench.checks add column if not exists extras jsonb not null default '{}';
alter table daybench.checks add column if not exists day_id uuid;
alter table daybench.checks add column if not exists item_id uuid;
alter table daybench.checks add column if not exists title text;
alter table daybench.checks add column if not exists notes text;
alter table daybench.checks add column if not exists deadline date;
alter table daybench.checks add column if not exists deadline_anchor jsonb;
alter table daybench.checks add column if not exists recurrence jsonb;
alter table daybench.checks add column if not exists recurrence_of uuid;
alter table daybench.checks add column if not exists item_snapshot jsonb;
alter table daybench.checks add column if not exists reserved_item_id uuid;
alter table daybench.checks add column if not exists deadline_time_min integer;
alter table daybench.checks add column if not exists done boolean;
alter table daybench.checks add column if not exists status text;
alter table daybench.checks add column if not exists assignee text;
alter table daybench.checks add column if not exists completed_by text;
alter table daybench.checks add column if not exists completed_at timestamptz;
alter table daybench.checks add column if not exists created_by_name text;
alter table daybench.checks add column if not exists created_at timestamptz;
alter table daybench.checks add column if not exists generated boolean;
alter table daybench.checks add column if not exists source_ref text;
alter table daybench.checks add column if not exists country text;

update daybench.checks set
  client_id = payload ->> 'id'
where client_id is null and payload ->> 'id' is not null;

-- day_id, item_id, recurrence_of, reserved_item_id: uuid references,
-- same backfill note as branches/items above.

update daybench.checks set
  title = payload ->> 'title'
where title is null and payload ->> 'title' is not null;

update daybench.checks set
  notes = payload ->> 'notes'
where notes is null and payload ->> 'notes' is not null;

update daybench.checks set
  deadline = (payload ->> 'deadline')::date
where deadline is null and payload ->> 'deadline' is not null;

update daybench.checks set
  deadline_anchor = payload -> 'deadlineAnchor'
where deadline_anchor is null and payload -> 'deadlineAnchor' is not null;

update daybench.checks set
  recurrence = payload -> 'recurrence'
where recurrence is null and payload -> 'recurrence' is not null;

update daybench.checks set
  item_snapshot = payload -> 'itemSnapshot'
where item_snapshot is null and payload -> 'itemSnapshot' is not null;

update daybench.checks set
  deadline_time_min = (payload ->> 'deadlineTimeMin')::integer
where deadline_time_min is null and payload ->> 'deadlineTimeMin' is not null and payload ->> 'deadlineTimeMin' ~ '^\-?[0-9]+$';

update daybench.checks set
  done = (payload ->> 'done')::boolean
where done is null and payload ->> 'done' is not null;

update daybench.checks set
  status = payload ->> 'status'
where status is null and payload ->> 'status' is not null;

update daybench.checks set
  assignee = payload ->> 'assignee'
where assignee is null and payload ->> 'assignee' is not null;

update daybench.checks set
  completed_by = payload ->> 'completedBy'
where completed_by is null and payload ->> 'completedBy' is not null;

update daybench.checks set
  completed_at = (payload ->> 'completedAtISO')::timestamptz
where completed_at is null and payload ->> 'completedAtISO' is not null;

update daybench.checks set
  created_by_name = payload ->> 'createdBy'
where created_by_name is null and payload ->> 'createdBy' is not null;

update daybench.checks set
  created_at = (payload ->> 'createdAtISO')::timestamptz
where created_at is null and payload ->> 'createdAtISO' is not null;

update daybench.checks set
  generated = (payload ->> 'generated')::boolean
where generated is null and payload ->> 'generated' is not null;

update daybench.checks set
  source_ref = payload ->> 'sourceRef'
where source_ref is null and payload ->> 'sourceRef' is not null;

update daybench.checks set
  country = payload ->> 'country'
where country is null and payload ->> 'country' is not null;

-- =====================================================================
-- ITEM_EVENTS
-- =====================================================================
alter table daybench.item_events add column if not exists client_id text;
alter table daybench.item_events add column if not exists extras jsonb not null default '{}';
alter table daybench.item_events add column if not exists item_id uuid;
alter table daybench.item_events add column if not exists type text;
alter table daybench.item_events add column if not exists at timestamptz;
alter table daybench.item_events add column if not exists detail text;

update daybench.item_events set
  client_id = payload ->> 'id'
where client_id is null and payload ->> 'id' is not null;

-- item_id: uuid reference, same backfill note.

update daybench.item_events set
  type = payload ->> 'type'
where type is null and payload ->> 'type' is not null;

update daybench.item_events set
  at = (payload ->> 'atISO')::timestamptz
where at is null and payload ->> 'atISO' is not null;

update daybench.item_events set
  detail = payload ->> 'detail'
where detail is null and payload ->> 'detail' is not null;

-- =====================================================================
-- COMPANIONS
-- =====================================================================
alter table daybench.companions add column if not exists client_id text;
alter table daybench.companions add column if not exists extras jsonb not null default '{}';
alter table daybench.companions add column if not exists name text;
alter table daybench.companions add column if not exists created_by_name text;

update daybench.companions set
  client_id = payload ->> 'id'
where client_id is null and payload ->> 'id' is not null;

update daybench.companions set
  name = payload ->> 'name'
where name is null and payload ->> 'name' is not null;

update daybench.companions set
  created_by_name = payload ->> 'createdBy'
where created_by_name is null and payload ->> 'createdBy' is not null;

-- =====================================================================
-- VOTES
-- =====================================================================
alter table daybench.votes add column if not exists client_id text;
alter table daybench.votes add column if not exists extras jsonb not null default '{}';
alter table daybench.votes add column if not exists subject_kind text;
alter table daybench.votes add column if not exists subject_id text;
alter table daybench.votes add column if not exists companion_id uuid;
alter table daybench.votes add column if not exists choice text;
alter table daybench.votes add column if not exists at timestamptz;

update daybench.votes set
  client_id = payload ->> 'id'
where client_id is null and payload ->> 'id' is not null;

update daybench.votes set
  subject_kind = payload ->> 'subjectKind'
where subject_kind is null and payload ->> 'subjectKind' is not null;

update daybench.votes set
  subject_id = payload ->> 'subjectId'
where subject_id is null and payload ->> 'subjectId' is not null;

-- companion_id: uuid reference, same backfill note.

update daybench.votes set
  choice = payload ->> 'choice'
where choice is null and payload ->> 'choice' is not null;

update daybench.votes set
  at = (payload ->> 'atISO')::timestamptz
where at is null and payload ->> 'atISO' is not null;

-- =====================================================================
-- COST_SPLITS
-- =====================================================================
alter table daybench.cost_splits add column if not exists client_id text;
alter table daybench.cost_splits add column if not exists extras jsonb not null default '{}';
alter table daybench.cost_splits add column if not exists item_id uuid;
alter table daybench.cost_splits add column if not exists companion_ids uuid[];
alter table daybench.cost_splits add column if not exists settled_companion_ids uuid[];

update daybench.cost_splits set
  client_id = payload ->> 'id'
where client_id is null and payload ->> 'id' is not null;

-- item_id, companion_ids, settled_companion_ids: uuid references,
-- same backfill note.
