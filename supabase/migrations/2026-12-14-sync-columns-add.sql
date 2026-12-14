-- Synced records get real columns (decision 0004, column map in docs/sync-columns-map.md).
-- GENERATED from src/services/sync-columns.ts by src/services/sync-columns-sql.ts; do not edit by hand
-- (tests/sync-columns.test.ts fails if this file drifts). Regenerate: UPDATE_SQL=1 npx vitest run tests/sync-columns.test.ts
--
-- DRAFT, NOT APPLIED. Phase B of docs/sync-columns-plan.md: additive only. Nothing is dropped or
-- constrained, payload stays and is still written by every client, old clients keep working.
-- Safe to re-run. Apply to a staging project first, after the two Pro migrations.
--
-- What it does, per table: adds nullable typed columns plus client_id and extras; backfills them from
-- payload with the table's envelope trigger disabled (so synced_at, the pull cursor, is not bumped and
-- no client re-pulls everything); then resolves reference columns through the parents' client_id.
-- Tombstone rows (payload is only an id marker) keep null columns. A value that does not parse stays
-- null and its original is still in payload; the report at the end counts them.
begin;

create or replace function daybench._bf_int(v text) returns integer language plpgsql immutable as $$
begin return round(v::numeric)::integer; exception when others then return null; end $$;
create or replace function daybench._bf_num(v text) returns numeric language plpgsql immutable as $$
begin return v::numeric; exception when others then return null; end $$;
create or replace function daybench._bf_date(v text) returns date language plpgsql immutable as $$
begin return v::date; exception when others then return null; end $$;
create or replace function daybench._bf_ts(v text) returns timestamptz language plpgsql immutable as $$
begin return v::timestamptz; exception when others then return null; end $$;

-- trips
alter table daybench.trips add column if not exists client_id text;
alter table daybench.trips add column if not exists extras jsonb not null default '{}'::jsonb;
alter table daybench.trips add column if not exists title text;
alter table daybench.trips add column if not exists start_date date;
alter table daybench.trips add column if not exists end_date date;
alter table daybench.trips add column if not exists destinations text[];
alter table daybench.trips add column if not exists created_by_name text;
alter table daybench.trips add column if not exists created_at timestamptz;
create index if not exists trips_client_id_idx on daybench.trips (trip_id, client_id);

-- days
alter table daybench.days add column if not exists client_id text;
alter table daybench.days add column if not exists extras jsonb not null default '{}'::jsonb;
alter table daybench.days add column if not exists date date;
alter table daybench.days add column if not exists title text;
alter table daybench.days add column if not exists note text;
alter table daybench.days add column if not exists protected_gaps jsonb;
alter table daybench.days add column if not exists cut_order jsonb;
create index if not exists days_client_id_idx on daybench.days (trip_id, client_id);

-- branches
alter table daybench.branches add column if not exists client_id text;
alter table daybench.branches add column if not exists extras jsonb not null default '{}'::jsonb;
alter table daybench.branches add column if not exists day_id uuid;
alter table daybench.branches add column if not exists label text;
alter table daybench.branches add column if not exists scope text;
alter table daybench.branches add column if not exists options jsonb;
alter table daybench.branches add column if not exists selected_option_id text;
alter table daybench.branches add column if not exists created_by_name text;
alter table daybench.branches add column if not exists origin text;
create index if not exists branches_client_id_idx on daybench.branches (trip_id, client_id);

-- items
alter table daybench.items add column if not exists client_id text;
alter table daybench.items add column if not exists extras jsonb not null default '{}'::jsonb;
alter table daybench.items add column if not exists day_id uuid;
alter table daybench.items add column if not exists kind text;
alter table daybench.items add column if not exists title text;
alter table daybench.items add column if not exists notes text;
alter table daybench.items add column if not exists for_check_id uuid;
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
create index if not exists items_client_id_idx on daybench.items (trip_id, client_id);

-- checks
alter table daybench.checks add column if not exists client_id text;
alter table daybench.checks add column if not exists extras jsonb not null default '{}'::jsonb;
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
create index if not exists checks_client_id_idx on daybench.checks (trip_id, client_id);

-- item_events
alter table daybench.item_events add column if not exists client_id text;
alter table daybench.item_events add column if not exists extras jsonb not null default '{}'::jsonb;
alter table daybench.item_events add column if not exists item_id uuid;
alter table daybench.item_events add column if not exists type text;
alter table daybench.item_events add column if not exists at timestamptz;
alter table daybench.item_events add column if not exists detail text;
create index if not exists item_events_client_id_idx on daybench.item_events (trip_id, client_id);

-- companions
alter table daybench.companions add column if not exists client_id text;
alter table daybench.companions add column if not exists extras jsonb not null default '{}'::jsonb;
alter table daybench.companions add column if not exists name text;
alter table daybench.companions add column if not exists created_by_name text;
create index if not exists companions_client_id_idx on daybench.companions (trip_id, client_id);

-- votes
alter table daybench.votes add column if not exists client_id text;
alter table daybench.votes add column if not exists extras jsonb not null default '{}'::jsonb;
alter table daybench.votes add column if not exists subject_kind text;
alter table daybench.votes add column if not exists subject_id text;
alter table daybench.votes add column if not exists companion_id uuid;
alter table daybench.votes add column if not exists choice text;
alter table daybench.votes add column if not exists at timestamptz;
create index if not exists votes_client_id_idx on daybench.votes (trip_id, client_id);

-- cost_splits
alter table daybench.cost_splits add column if not exists client_id text;
alter table daybench.cost_splits add column if not exists extras jsonb not null default '{}'::jsonb;
alter table daybench.cost_splits add column if not exists item_id uuid;
alter table daybench.cost_splits add column if not exists companion_ids uuid[];
alter table daybench.cost_splits add column if not exists settled_companion_ids uuid[];
create index if not exists cost_splits_client_id_idx on daybench.cost_splits (trip_id, client_id);

-- Backfill. Triggers off for the duration: the envelope guard would otherwise restamp synced_at.
alter table daybench.trips disable trigger trips_envelope;
alter table daybench.days disable trigger days_envelope;
alter table daybench.branches disable trigger branches_envelope;
alter table daybench.items disable trigger items_envelope;
alter table daybench.checks disable trigger checks_envelope;
alter table daybench.item_events disable trigger item_events_envelope;
alter table daybench.companions disable trigger companions_envelope;
alter table daybench.votes disable trigger votes_envelope;
alter table daybench.cost_splits disable trigger cost_splits_envelope;

update daybench.trips set
  client_id = payload ->> 'id',
  title = case when jsonb_typeof(payload -> 'title') = 'string' then payload ->> 'title' end,
  start_date = daybench._bf_date(payload ->> 'startDate'),
  end_date = daybench._bf_date(payload ->> 'endDate'),
  destinations = case when jsonb_typeof(payload -> 'destinations') = 'array' then array(select jsonb_array_elements_text(payload -> 'destinations')) end,
  created_by_name = case when jsonb_typeof(payload -> 'createdBy') = 'string' then payload ->> 'createdBy' end,
  created_at = daybench._bf_ts(payload ->> 'createdAtISO'),
  extras = (payload - array['id', 'tripId', 'title', 'startDate', 'endDate', 'destinations', 'createdBy', 'createdAtISO'])
      || case when cardinality('{}'::text[]) > 0 then jsonb_build_object('__nullKeys', to_jsonb('{}'::text[])) else '{}'::jsonb end
where client_id is null and jsonb_typeof(payload) = 'object' and payload ? 'id' and not (payload - 'id' = '{}'::jsonb);

update daybench.days set
  client_id = payload ->> 'id',
  date = daybench._bf_date(payload ->> 'date'),
  title = case when jsonb_typeof(payload -> 'title') = 'string' then payload ->> 'title' end,
  note = case when jsonb_typeof(payload -> 'note') = 'string' then payload ->> 'note' end,
  protected_gaps = nullif(payload -> 'protectedGaps', 'null'::jsonb),
  cut_order = nullif(payload -> 'cutOrder', 'null'::jsonb),
  extras = (payload - array['id', 'tripId', 'date', 'title', 'note', 'protectedGaps', 'cutOrder'])
      || case when cardinality(array_remove(array[case when payload -> 'protectedGaps' = 'null'::jsonb then 'protectedGaps' end, case when payload -> 'cutOrder' = 'null'::jsonb then 'cutOrder' end], null)) > 0 then jsonb_build_object('__nullKeys', to_jsonb(array_remove(array[case when payload -> 'protectedGaps' = 'null'::jsonb then 'protectedGaps' end, case when payload -> 'cutOrder' = 'null'::jsonb then 'cutOrder' end], null))) else '{}'::jsonb end
where client_id is null and jsonb_typeof(payload) = 'object' and payload ? 'id' and not (payload - 'id' = '{}'::jsonb);

update daybench.branches set
  client_id = payload ->> 'id',
  label = case when jsonb_typeof(payload -> 'label') = 'string' then payload ->> 'label' end,
  scope = case when jsonb_typeof(payload -> 'scope') = 'string' then payload ->> 'scope' end,
  options = nullif(payload -> 'options', 'null'::jsonb),
  selected_option_id = case when jsonb_typeof(payload -> 'selectedOptionId') = 'string' then payload ->> 'selectedOptionId' end,
  created_by_name = case when jsonb_typeof(payload -> 'createdBy') = 'string' then payload ->> 'createdBy' end,
  origin = case when jsonb_typeof(payload -> 'origin') = 'string' then payload ->> 'origin' end,
  extras = (payload - array['id', 'tripId', 'dayId', 'label', 'scope', 'options', 'selectedOptionId', 'createdBy', 'origin'])
      || case when cardinality(array_remove(array[case when payload -> 'origin' = 'null'::jsonb then 'origin' end], null)) > 0 then jsonb_build_object('__nullKeys', to_jsonb(array_remove(array[case when payload -> 'origin' = 'null'::jsonb then 'origin' end], null))) else '{}'::jsonb end
where client_id is null and jsonb_typeof(payload) = 'object' and payload ? 'id' and not (payload - 'id' = '{}'::jsonb);

update daybench.items set
  client_id = payload ->> 'id',
  kind = case when jsonb_typeof(payload -> 'kind') = 'string' then payload ->> 'kind' end,
  title = case when jsonb_typeof(payload -> 'title') = 'string' then payload ->> 'title' end,
  notes = case when jsonb_typeof(payload -> 'notes') = 'string' then payload ->> 'notes' end,
  gloss = case when jsonb_typeof(payload -> 'gloss') = 'string' then payload ->> 'gloss' end,
  start_min = daybench._bf_int(payload ->> 'startMin'),
  end_min = daybench._bf_int(payload ->> 'endMin'),
  duration_min = daybench._bf_int(payload ->> 'durationMin'),
  daypart = case when jsonb_typeof(payload -> 'daypart') = 'string' then payload ->> 'daypart' end,
  suggest = nullif(payload -> 'suggest', 'null'::jsonb),
  coords = nullif(payload -> 'coords', 'null'::jsonb),
  time_flex = case when jsonb_typeof(payload -> 'timeFlex') = 'string' then payload ->> 'timeFlex' end,
  importance = case when jsonb_typeof(payload -> 'importance') = 'string' then payload ->> 'importance' end,
  leave_by_buffer_min = daybench._bf_int(payload ->> 'leaveByBufferMin'),
  conditions = nullif(payload -> 'conditions', 'null'::jsonb),
  booking = nullif(payload -> 'booking', 'null'::jsonb),
  branch_option_id = case when jsonb_typeof(payload -> 'branchOptionId') = 'string' then payload ->> 'branchOptionId' end,
  status = case when jsonb_typeof(payload -> 'status') = 'string' then payload ->> 'status' end,
  sort_order = daybench._bf_int(payload ->> 'sortOrder'),
  cost_amount = daybench._bf_num(payload ->> 'costAmount'),
  cost_max_amount = daybench._bf_num(payload ->> 'costMaxAmount'),
  cost_currency = case when jsonb_typeof(payload -> 'costCurrency') = 'string' then payload ->> 'costCurrency' end,
  created_by_name = case when jsonb_typeof(payload -> 'createdBy') = 'string' then payload ->> 'createdBy' end,
  visibility = case when jsonb_typeof(payload -> 'visibility') = 'string' then payload ->> 'visibility' end,
  created_at = daybench._bf_ts(payload ->> 'createdAtISO'),
  extras = (payload - array['id', 'tripId', 'dayId', 'kind', 'title', 'notes', 'forCheckId', 'gloss', 'startMin', 'endMin', 'durationMin', 'daypart', 'suggest', 'coords', 'timeFlex', 'importance', 'leaveByBufferMin', 'conditions', 'booking', 'branchId', 'branchOptionId', 'status', 'sortOrder', 'costAmount', 'costMaxAmount', 'costCurrency', 'createdBy', 'visibility', 'createdAtISO'])
      || case when cardinality(array_remove(array[case when payload -> 'forCheckId' = 'null'::jsonb then 'forCheckId' end, case when payload -> 'gloss' = 'null'::jsonb then 'gloss' end, case when payload -> 'daypart' = 'null'::jsonb then 'daypart' end, case when payload -> 'suggest' = 'null'::jsonb then 'suggest' end, case when payload -> 'coords' = 'null'::jsonb then 'coords' end, case when payload -> 'timeFlex' = 'null'::jsonb then 'timeFlex' end, case when payload -> 'importance' = 'null'::jsonb then 'importance' end, case when payload -> 'costMaxAmount' = 'null'::jsonb then 'costMaxAmount' end], null)) > 0 then jsonb_build_object('__nullKeys', to_jsonb(array_remove(array[case when payload -> 'forCheckId' = 'null'::jsonb then 'forCheckId' end, case when payload -> 'gloss' = 'null'::jsonb then 'gloss' end, case when payload -> 'daypart' = 'null'::jsonb then 'daypart' end, case when payload -> 'suggest' = 'null'::jsonb then 'suggest' end, case when payload -> 'coords' = 'null'::jsonb then 'coords' end, case when payload -> 'timeFlex' = 'null'::jsonb then 'timeFlex' end, case when payload -> 'importance' = 'null'::jsonb then 'importance' end, case when payload -> 'costMaxAmount' = 'null'::jsonb then 'costMaxAmount' end], null))) else '{}'::jsonb end
where client_id is null and jsonb_typeof(payload) = 'object' and payload ? 'id' and not (payload - 'id' = '{}'::jsonb);

update daybench.checks set
  client_id = payload ->> 'id',
  title = case when jsonb_typeof(payload -> 'title') = 'string' then payload ->> 'title' end,
  notes = case when jsonb_typeof(payload -> 'notes') = 'string' then payload ->> 'notes' end,
  deadline = daybench._bf_date(payload ->> 'deadline'),
  deadline_anchor = nullif(payload -> 'deadlineAnchor', 'null'::jsonb),
  recurrence = nullif(payload -> 'recurrence', 'null'::jsonb),
  item_snapshot = nullif(payload -> 'itemSnapshot', 'null'::jsonb),
  deadline_time_min = daybench._bf_int(payload ->> 'deadlineTimeMin'),
  done = case when jsonb_typeof(payload -> 'done') = 'boolean' then (payload ->> 'done')::boolean end,
  status = case when jsonb_typeof(payload -> 'status') = 'string' then payload ->> 'status' end,
  assignee = case when jsonb_typeof(payload -> 'assignee') = 'string' then payload ->> 'assignee' end,
  completed_by = case when jsonb_typeof(payload -> 'completedBy') = 'string' then payload ->> 'completedBy' end,
  completed_at = daybench._bf_ts(payload ->> 'completedAtISO'),
  created_by_name = case when jsonb_typeof(payload -> 'createdBy') = 'string' then payload ->> 'createdBy' end,
  created_at = daybench._bf_ts(payload ->> 'createdAtISO'),
  generated = case when jsonb_typeof(payload -> 'generated') = 'boolean' then (payload ->> 'generated')::boolean end,
  source_ref = case when jsonb_typeof(payload -> 'sourceRef') = 'string' then payload ->> 'sourceRef' end,
  country = case when jsonb_typeof(payload -> 'country') = 'string' then payload ->> 'country' end,
  extras = (payload - array['id', 'tripId', 'dayId', 'itemId', 'title', 'notes', 'deadline', 'deadlineAnchor', 'recurrence', 'recurrenceOf', 'itemSnapshot', 'reservedItemId', 'deadlineTimeMin', 'done', 'status', 'assignee', 'completedBy', 'completedAtISO', 'createdBy', 'createdAtISO', 'generated', 'sourceRef', 'country'])
      || case when cardinality(array_remove(array[case when payload -> 'notes' = 'null'::jsonb then 'notes' end, case when payload -> 'deadlineAnchor' = 'null'::jsonb then 'deadlineAnchor' end, case when payload -> 'recurrence' = 'null'::jsonb then 'recurrence' end, case when payload -> 'recurrenceOf' = 'null'::jsonb then 'recurrenceOf' end, case when payload -> 'itemSnapshot' = 'null'::jsonb then 'itemSnapshot' end, case when payload -> 'reservedItemId' = 'null'::jsonb then 'reservedItemId' end, case when payload -> 'deadlineTimeMin' = 'null'::jsonb then 'deadlineTimeMin' end, case when payload -> 'status' = 'null'::jsonb then 'status' end, case when payload -> 'assignee' = 'null'::jsonb then 'assignee' end, case when payload -> 'completedBy' = 'null'::jsonb then 'completedBy' end, case when payload -> 'completedAtISO' = 'null'::jsonb then 'completedAtISO' end, case when payload -> 'generated' = 'null'::jsonb then 'generated' end, case when payload -> 'sourceRef' = 'null'::jsonb then 'sourceRef' end, case when payload -> 'country' = 'null'::jsonb then 'country' end], null)) > 0 then jsonb_build_object('__nullKeys', to_jsonb(array_remove(array[case when payload -> 'notes' = 'null'::jsonb then 'notes' end, case when payload -> 'deadlineAnchor' = 'null'::jsonb then 'deadlineAnchor' end, case when payload -> 'recurrence' = 'null'::jsonb then 'recurrence' end, case when payload -> 'recurrenceOf' = 'null'::jsonb then 'recurrenceOf' end, case when payload -> 'itemSnapshot' = 'null'::jsonb then 'itemSnapshot' end, case when payload -> 'reservedItemId' = 'null'::jsonb then 'reservedItemId' end, case when payload -> 'deadlineTimeMin' = 'null'::jsonb then 'deadlineTimeMin' end, case when payload -> 'status' = 'null'::jsonb then 'status' end, case when payload -> 'assignee' = 'null'::jsonb then 'assignee' end, case when payload -> 'completedBy' = 'null'::jsonb then 'completedBy' end, case when payload -> 'completedAtISO' = 'null'::jsonb then 'completedAtISO' end, case when payload -> 'generated' = 'null'::jsonb then 'generated' end, case when payload -> 'sourceRef' = 'null'::jsonb then 'sourceRef' end, case when payload -> 'country' = 'null'::jsonb then 'country' end], null))) else '{}'::jsonb end
where client_id is null and jsonb_typeof(payload) = 'object' and payload ? 'id' and not (payload - 'id' = '{}'::jsonb);

update daybench.item_events set
  client_id = payload ->> 'id',
  type = case when jsonb_typeof(payload -> 'type') = 'string' then payload ->> 'type' end,
  at = daybench._bf_ts(payload ->> 'atISO'),
  detail = case when jsonb_typeof(payload -> 'detail') = 'string' then payload ->> 'detail' end,
  extras = (payload - array['id', 'tripId', 'itemId', 'type', 'atISO', 'detail'])
      || case when cardinality('{}'::text[]) > 0 then jsonb_build_object('__nullKeys', to_jsonb('{}'::text[])) else '{}'::jsonb end
where client_id is null and jsonb_typeof(payload) = 'object' and payload ? 'id' and not (payload - 'id' = '{}'::jsonb);

update daybench.companions set
  client_id = payload ->> 'id',
  name = case when jsonb_typeof(payload -> 'name') = 'string' then payload ->> 'name' end,
  created_by_name = case when jsonb_typeof(payload -> 'createdBy') = 'string' then payload ->> 'createdBy' end,
  extras = (payload - array['id', 'tripId', 'name', 'createdBy'])
      || case when cardinality('{}'::text[]) > 0 then jsonb_build_object('__nullKeys', to_jsonb('{}'::text[])) else '{}'::jsonb end
where client_id is null and jsonb_typeof(payload) = 'object' and payload ? 'id' and not (payload - 'id' = '{}'::jsonb);

update daybench.votes set
  client_id = payload ->> 'id',
  subject_kind = case when jsonb_typeof(payload -> 'subjectKind') = 'string' then payload ->> 'subjectKind' end,
  subject_id = case when jsonb_typeof(payload -> 'subjectId') = 'string' then payload ->> 'subjectId' end,
  choice = case when jsonb_typeof(payload -> 'choice') = 'string' then payload ->> 'choice' end,
  at = daybench._bf_ts(payload ->> 'atISO'),
  extras = (payload - array['id', 'tripId', 'subjectKind', 'subjectId', 'companionId', 'choice', 'atISO'])
      || case when cardinality('{}'::text[]) > 0 then jsonb_build_object('__nullKeys', to_jsonb('{}'::text[])) else '{}'::jsonb end
where client_id is null and jsonb_typeof(payload) = 'object' and payload ? 'id' and not (payload - 'id' = '{}'::jsonb);

update daybench.cost_splits set
  client_id = payload ->> 'id',
  extras = (payload - array['id', 'tripId', 'itemId', 'companionIds', 'settledCompanionIds'])
      || case when cardinality('{}'::text[]) > 0 then jsonb_build_object('__nullKeys', to_jsonb('{}'::text[])) else '{}'::jsonb end
where client_id is null and jsonb_typeof(payload) = 'object' and payload ? 'id' and not (payload - 'id' = '{}'::jsonb);

-- Reference columns, resolved through the parents' client_id (the uuid is a one way hash).
update daybench.branches x set day_id = p.id from daybench.days p
where x.day_id is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'dayId' and x.client_id is not null;
update daybench.items x set day_id = p.id from daybench.days p
where x.day_id is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'dayId' and x.client_id is not null;
update daybench.items x set for_check_id = p.id from daybench.checks p
where x.for_check_id is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'forCheckId' and x.client_id is not null;
update daybench.items x set branch_id = p.id from daybench.branches p
where x.branch_id is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'branchId' and x.client_id is not null;
update daybench.checks x set day_id = p.id from daybench.days p
where x.day_id is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'dayId' and x.client_id is not null;
update daybench.checks x set item_id = p.id from daybench.items p
where x.item_id is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'itemId' and x.client_id is not null;
update daybench.checks x set recurrence_of = p.id from daybench.checks p
where x.recurrence_of is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'recurrenceOf' and x.client_id is not null;
update daybench.checks x set reserved_item_id = p.id from daybench.items p
where x.reserved_item_id is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'reservedItemId' and x.client_id is not null;
update daybench.item_events x set item_id = p.id from daybench.items p
where x.item_id is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'itemId' and x.client_id is not null;
update daybench.votes x set companion_id = p.id from daybench.companions p
where x.companion_id is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'companionId' and x.client_id is not null;
update daybench.cost_splits x set item_id = p.id from daybench.items p
where x.item_id is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> 'itemId' and x.client_id is not null;
update daybench.cost_splits x set companion_ids = s.arr from (
  select x2.id, array_agg(p.id order by e.n) as arr, count(*) as c
  from daybench.cost_splits x2
  cross join lateral jsonb_array_elements_text(x2.payload -> 'companionIds') with ordinality e(v, n)
  join daybench.companions p on p.trip_id = x2.trip_id and p.client_id = e.v
  where x2.companion_ids is null and x2.client_id is not null and jsonb_typeof(x2.payload -> 'companionIds') = 'array'
  group by x2.id) s
where s.id = x.id and s.c = jsonb_array_length(x.payload -> 'companionIds'); -- all or nothing: a partly resolved list stays null
update daybench.cost_splits x set settled_companion_ids = s.arr from (
  select x2.id, array_agg(p.id order by e.n) as arr, count(*) as c
  from daybench.cost_splits x2
  cross join lateral jsonb_array_elements_text(x2.payload -> 'settledCompanionIds') with ordinality e(v, n)
  join daybench.companions p on p.trip_id = x2.trip_id and p.client_id = e.v
  where x2.settled_companion_ids is null and x2.client_id is not null and jsonb_typeof(x2.payload -> 'settledCompanionIds') = 'array'
  group by x2.id) s
where s.id = x.id and s.c = jsonb_array_length(x.payload -> 'settledCompanionIds'); -- all or nothing: a partly resolved list stays null

alter table daybench.trips enable trigger trips_envelope;
alter table daybench.days enable trigger days_envelope;
alter table daybench.branches enable trigger branches_envelope;
alter table daybench.items enable trigger items_envelope;
alter table daybench.checks enable trigger checks_envelope;
alter table daybench.item_events enable trigger item_events_envelope;
alter table daybench.companions enable trigger companions_envelope;
alter table daybench.votes enable trigger votes_envelope;
alter table daybench.cost_splits enable trigger cost_splits_envelope;

drop function daybench._bf_int(text);
drop function daybench._bf_num(text);
drop function daybench._bf_date(text);
drop function daybench._bf_ts(text);

-- Report: rows that still lack client_id (tombstones, malformed payloads) and refs left unresolved.
-- Review these numbers before phase C; nothing here changes them.
select 'rows without client_id' as what, t, n from (
  select 'trips' as t, count(*) filter (where client_id is null and not deleted) as n from daybench.trips
  union all
  select 'days' as t, count(*) filter (where client_id is null and not deleted) as n from daybench.days
  union all
  select 'branches' as t, count(*) filter (where client_id is null and not deleted) as n from daybench.branches
  union all
  select 'items' as t, count(*) filter (where client_id is null and not deleted) as n from daybench.items
  union all
  select 'checks' as t, count(*) filter (where client_id is null and not deleted) as n from daybench.checks
  union all
  select 'item_events' as t, count(*) filter (where client_id is null and not deleted) as n from daybench.item_events
  union all
  select 'companions' as t, count(*) filter (where client_id is null and not deleted) as n from daybench.companions
  union all
  select 'votes' as t, count(*) filter (where client_id is null and not deleted) as n from daybench.votes
  union all
  select 'cost_splits' as t, count(*) filter (where client_id is null and not deleted) as n from daybench.cost_splits
) r;

-- Reference columns left null although the payload names a target (a missing parent, or a value that
-- is not a string). The payload still holds the original, so nothing is lost.
select 'unresolved reference' as what, t || '.' || col as t, n from (
  select 'branches' as t, 'day_id' as col, count(*) as n from daybench.branches where day_id is null and client_id is not null and jsonb_typeof(payload -> 'dayId') in ('string', 'array')
  union all
  select 'items' as t, 'day_id' as col, count(*) as n from daybench.items where day_id is null and client_id is not null and jsonb_typeof(payload -> 'dayId') in ('string', 'array')
  union all
  select 'items' as t, 'for_check_id' as col, count(*) as n from daybench.items where for_check_id is null and client_id is not null and jsonb_typeof(payload -> 'forCheckId') in ('string', 'array')
  union all
  select 'items' as t, 'branch_id' as col, count(*) as n from daybench.items where branch_id is null and client_id is not null and jsonb_typeof(payload -> 'branchId') in ('string', 'array')
  union all
  select 'checks' as t, 'day_id' as col, count(*) as n from daybench.checks where day_id is null and client_id is not null and jsonb_typeof(payload -> 'dayId') in ('string', 'array')
  union all
  select 'checks' as t, 'item_id' as col, count(*) as n from daybench.checks where item_id is null and client_id is not null and jsonb_typeof(payload -> 'itemId') in ('string', 'array')
  union all
  select 'checks' as t, 'recurrence_of' as col, count(*) as n from daybench.checks where recurrence_of is null and client_id is not null and jsonb_typeof(payload -> 'recurrenceOf') in ('string', 'array')
  union all
  select 'checks' as t, 'reserved_item_id' as col, count(*) as n from daybench.checks where reserved_item_id is null and client_id is not null and jsonb_typeof(payload -> 'reservedItemId') in ('string', 'array')
  union all
  select 'item_events' as t, 'item_id' as col, count(*) as n from daybench.item_events where item_id is null and client_id is not null and jsonb_typeof(payload -> 'itemId') in ('string', 'array')
  union all
  select 'votes' as t, 'companion_id' as col, count(*) as n from daybench.votes where companion_id is null and client_id is not null and jsonb_typeof(payload -> 'companionId') in ('string', 'array')
  union all
  select 'cost_splits' as t, 'item_id' as col, count(*) as n from daybench.cost_splits where item_id is null and client_id is not null and jsonb_typeof(payload -> 'itemId') in ('string', 'array')
  union all
  select 'cost_splits' as t, 'companion_ids' as col, count(*) as n from daybench.cost_splits where companion_ids is null and client_id is not null and jsonb_typeof(payload -> 'companionIds') in ('string', 'array')
  union all
  select 'cost_splits' as t, 'settled_companion_ids' as col, count(*) as n from daybench.cost_splits where settled_companion_ids is null and client_id is not null and jsonb_typeof(payload -> 'settledCompanionIds') in ('string', 'array')
) r where n > 0;

commit;
