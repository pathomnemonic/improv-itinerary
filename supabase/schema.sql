-- Improv Itinerary schema for the shared Supabase project (schema: daybench).
--
-- *** APPLIED Nov 28, 2026 to the shared project (daybench schema only). ***
-- Applied through the Management API after a line by line scope review;
-- verified after applying: 8 daybench tables, row level security on all
-- of them, and the other app schemas unchanged (public 47 tables,
-- language_dash 46, meddaily 11, studybible 3). The daybench schema is
-- exposed through PostgREST and its two auth redirect entries were added
-- the same day. Any further change to this file must be applied as a new
-- migration, not by rerunning this file.
--
-- Shape: docs/decisions/0001-schema-shape.md (ACCEPTED, Nov 28, 2026).
-- This replaces the earlier fully relational draft (Option A) with the
-- accepted envelope plus payload document shape:
-- * Client generated ids. Envelope ids are canonical UUIDs, minted on
--   the client. The app's local model still carries string ids; the
--   client maps them to envelope UUIDs at the sync boundary
--   (src/services/id-map.ts) and the payload carries the record
--   verbatim, local id included. No server side id generation, no
--   created_by uuid foreign key as record identity.
-- * Envelope plus payload. Each synced record is a row of envelope key
--   columns (id, trip_id, owner/authorship, sync stamps, tombstone)
--   beside payload jsonb holding the record as in src/core/types.ts.
-- * Hybrid last write wins, per whole record. updated_at is the client
--   stamp, issued monotonically by the client against stamps it has
--   issued or seen; the envelope_guard trigger clamps future stamps to
--   the server clock and rejects stale non tombstone updates, so last
--   write wins is atomic on the server too. synced_at is maintained by
--   the trigger and is only the pull cursor.
-- * Tombstone deletes. deleted = true is the delete; it wins over a
--   concurrent edit at the same stamp. Hard deletes are not granted to
--   clients. The user facing, reversible removal stays the separate
--   status: 'dropped' inside the payload.
-- * Authorship is not a display string. updated_by (and trips.owner_id)
--   carry the account identity in the envelope; the payload's createdBy
--   display string is presentation only and is never an authorization
--   input.
--
-- Carried over from the relational draft's hardening:
-- * Separate select/insert/update policies per table (no delete policy
--   for clients at all; tombstones are updates).
-- * Only the owner manages membership. The owner row in trip_members is
--   created by trigger from trips.owner_id and cannot be removed or
--   demoted.
-- * Private items stay visible only to their creator: enforced in the
--   client today; remotely it is approximated by membership plus the
--   share allowlist below, and is a known gap (see the divergence note).
-- * item_events is append only.
-- * Shared reads go through daybench.get_shared_trip(token), which
--   builds its answer from the payloads through an allowlist. It never
--   returns prices, booking references, addresses, notes, conditions,
--   cutoffs, checks, or user ids.
--
-- Known divergences from decision 0001, kept visible on purpose:
-- * Share links. RESOLVED Nov 28, 2026: share creation and revocation
--   are now server authoritative commands (daybench.create_share_link
--   and daybench.revoke_share_link, security definer, membership
--   checked), applied to the live project as the migration at the end
--   of this file. Clients can no longer insert or update share_links
--   rows directly, and the client no longer syncs shareLinks as an
--   envelope collection. What remains short of the decision's full
--   wording: the payload still carries the raw token (get_shared_trip
--   looks it up directly), not a hashed, one time secret.
-- * Membership. APPLIED Nov 30, 2026: trip membership changes are
--   server authoritative commands (daybench.add_trip_member,
--   daybench.add_trip_member_by_email, daybench.remove_trip_member
--   and daybench.leave_trip, security definer, owner and membership
--   checked) in the migration at the end of this file, which also
--   closes direct client insert, update and delete on trip_members.
--   That migration was applied to the live project on Nov 30, 2026
--   and verified after applying (see the migration header below);
--   the live project no longer carries the original owner managed
--   membership write policies from the body of this file.
--   Adding by email resolves only an existing auth account (the
--   schema has no pending invitation table); there is no invite for
--   an address with no account.
-- * Branch deletion. The decision records two panel positions (detach
--   on the server vs treat items as unbranched in derivation). The
--   envelope shape is neutral; the client currently follows derivation.
--
-- Plain CREATE TABLE is used deliberately so a partial or old shape
-- fails loudly instead of being silently skipped.
--
-- PostgREST: add "daybench" to the exposed schemas only when the web
-- client talks to it directly. anon gets no access to anything here.

create schema if not exists daybench;
revoke all on schema daybench from public;

-- Membership (server authoritative; not a synced collection)

create table daybench.trip_members (
  trip_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'viewer'
  check (role in ('owner', 'editor', 'viewer')),
  primary key (trip_id, user_id)
);

-- Envelope tables
--
-- Every synced collection has the same envelope:
--   id uuid primary key            client generated envelope UUID
--   trip_id uuid not null          the trip's envelope UUID (for trips,
--                                  equal to id; enforced by check)
--   payload jsonb not null         the record, verbatim, as in types.ts
--   updated_at timestamptz not null  hybrid last write wins stamp
--   updated_by uuid not null       auth.uid() of the writer
--   deleted boolean not null default false   tombstone flag
--   synced_at timestamptz not null default now()  pull cursor, trigger set

create table daybench.trips (
  id uuid primary key,
  trip_id uuid not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null,
  updated_by uuid not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  constraint trips_trip_id_is_id check (trip_id = id),
  constraint trips_payload_object check (jsonb_typeof(payload) = 'object')
);

create table daybench.days (
  id uuid primary key,
  trip_id uuid not null references daybench.trips (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null,
  updated_by uuid not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  constraint days_payload_object check (jsonb_typeof(payload) = 'object')
);

create table daybench.branches (
  id uuid primary key,
  trip_id uuid not null references daybench.trips (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null,
  updated_by uuid not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  constraint branches_payload_object check (jsonb_typeof(payload) = 'object')
);

create table daybench.items (
  id uuid primary key,
  trip_id uuid not null references daybench.trips (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null,
  updated_by uuid not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  constraint items_payload_object check (jsonb_typeof(payload) = 'object')
);

create table daybench.checks (
  id uuid primary key,
  trip_id uuid not null references daybench.trips (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null,
  updated_by uuid not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  constraint checks_payload_object check (jsonb_typeof(payload) = 'object')
);

create table daybench.share_links (
  id uuid primary key,
  trip_id uuid not null references daybench.trips (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null,
  updated_by uuid not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  constraint share_links_payload_object check (jsonb_typeof(payload) = 'object')
);

-- Append only: the tombstone flag must stay false (enforced in the
-- envelope guard), and no update or delete policy is granted below.
create table daybench.item_events (
  id uuid primary key,
  trip_id uuid not null references daybench.trips (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null,
  updated_by uuid not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  constraint item_events_payload_object check (jsonb_typeof(payload) = 'object')
);

-- Foreign key from membership to trips (added after trips exists).
alter table daybench.trip_members
  add constraint trip_members_trip_fk
  foreign key (trip_id) references daybench.trips (id) on delete cascade;

-- Indexes: the pull cursor walks (synced_at, id) per trip and globally.

create index trips_cursor_idx on daybench.trips (synced_at, id);
create index days_cursor_idx on daybench.days (synced_at, id);
create index days_trip_idx on daybench.days (trip_id);
create index branches_cursor_idx on daybench.branches (synced_at, id);
create index branches_trip_idx on daybench.branches (trip_id);
create index items_cursor_idx on daybench.items (synced_at, id);
create index items_trip_idx on daybench.items (trip_id);
create index checks_cursor_idx on daybench.checks (synced_at, id);
create index checks_trip_idx on daybench.checks (trip_id);
create index share_links_cursor_idx on daybench.share_links (synced_at, id);
create index share_links_trip_idx on daybench.share_links (trip_id);
create index item_events_cursor_idx on daybench.item_events (synced_at, id);
create index item_events_trip_idx on daybench.item_events (trip_id);
create index trip_members_user_idx on daybench.trip_members (user_id);

-- Membership helpers (read only daybench tables)

create or replace function daybench.is_trip_owner(target uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from daybench.trips t
    where t.id = target and t.owner_id = (select auth.uid())
  );
$$;

create or replace function daybench.can_read_trip(target uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select daybench.is_trip_owner(target) or exists (
    select 1 from daybench.trip_members m
    where m.trip_id = target and m.user_id = (select auth.uid())
  );
$$;

create or replace function daybench.can_write_trip(target uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select daybench.is_trip_owner(target) or exists (
    select 1 from daybench.trip_members m
    where m.trip_id = target and m.user_id = (select auth.uid())
      and m.role in ('owner', 'editor')
  );
$$;

-- Envelope guard, shared by every envelope table:
-- * synced_at is server maintained.
-- * updated_at is clamped: a client stamp more than five minutes ahead
--   of the server clock is pulled back to the server clock (the hybrid
--   stamp's server side clamp from decision 0001).
-- * Identity columns (id, trip_id) are immutable on update.
-- * Last write wins: a non tombstone update whose stamp is older than
--   the stored stamp is rejected. A tombstone is always accepted
--   (delete wins over a concurrent edit).
-- * item_events rows can never be tombstoned.

create or replace function daybench.envelope_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.synced_at := now();
  if new.updated_at > now() + interval '5 minutes' then
    new.updated_at := now();
  end if;
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.trip_id is distinct from old.trip_id then
      raise exception 'envelope identity (id, trip_id) is immutable'
      using errcode = '42501';
    end if;
    if not new.deleted and new.updated_at < old.updated_at then
      raise exception 'stale write: a newer version of this record exists'
      using errcode = '40001';
    end if;
  end if;
  if tg_table_name = 'item_events' and new.deleted then
    raise exception 'item_events is append only and cannot be tombstoned'
    using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trips_envelope before insert or update on daybench.trips
for each row execute function daybench.envelope_guard();

create trigger days_envelope before insert or update on daybench.days
for each row execute function daybench.envelope_guard();

create trigger branches_envelope before insert or update on daybench.branches
for each row execute function daybench.envelope_guard();

create trigger items_envelope before insert or update on daybench.items
for each row execute function daybench.envelope_guard();

create trigger checks_envelope before insert or update on daybench.checks
for each row execute function daybench.envelope_guard();

create trigger share_links_envelope before insert or update on daybench.share_links
for each row execute function daybench.envelope_guard();

create trigger item_events_envelope before insert or update on daybench.item_events
for each row execute function daybench.envelope_guard();

-- The trip's owner is fixed at insert from the envelope and is always a
-- member with role 'owner'.

create or replace function daybench.trips_owner_guard()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.owner_id := new.updated_by;
  elsif new.owner_id is distinct from old.owner_id then
    raise exception 'trip ownership transfer is a server command, not a synced edit'
    using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trips_owner_guard
before insert or update on daybench.trips
for each row execute function daybench.trips_owner_guard();

create or replace function daybench.add_owner_as_member()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into daybench.trip_members (trip_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (trip_id, user_id) do update set role = 'owner';
  return new;
end;
$$;

create trigger trips_add_owner
after insert on daybench.trips
for each row execute function daybench.add_owner_as_member();

-- Membership rows: only the trip owner may hold the 'owner' role, and
-- the owner row cannot be demoted or deleted directly. Cascades from
-- trip or user deletion run at trigger depth > 1 and are allowed.

create or replace function daybench.trip_members_guard()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if tg_op = 'DELETE' then
    select t.owner_id into v_owner
    from daybench.trips t where t.id = old.trip_id;
    if pg_trigger_depth() = 1 and old.user_id = v_owner then
      raise exception 'the trip owner cannot be removed from members'
      using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE'
    and (new.trip_id <> old.trip_id or new.user_id <> old.user_id) then
    raise exception 'trip_members.trip_id and user_id are immutable'
    using errcode = '42501';
  end if;
  select t.owner_id into v_owner
  from daybench.trips t where t.id = new.trip_id;
  if new.role = 'owner' and new.user_id is distinct from v_owner then
    raise exception 'only the trip owner can hold the owner role'
    using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.user_id = v_owner and new.role <> 'owner' then
    raise exception 'the trip owner cannot be demoted'
    using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trip_members_guard
before insert or update or delete on daybench.trip_members
for each row execute function daybench.trip_members_guard();

-- Row level security

alter table daybench.trips enable row level security;
alter table daybench.trip_members enable row level security;
alter table daybench.days enable row level security;
alter table daybench.branches enable row level security;
alter table daybench.items enable row level security;
alter table daybench.checks enable row level security;
alter table daybench.share_links enable row level security;
alter table daybench.item_events enable row level security;

-- trips: a first insert is the creator's own (updated_by = auth.uid());
-- the trigger derives owner_id from it and adds the owner member row.

create policy trips_select on daybench.trips for select to authenticated
using (daybench.can_read_trip(id));

create policy trips_insert on daybench.trips for insert to authenticated
with check (updated_by = (select auth.uid()));

create policy trips_update on daybench.trips for update to authenticated
using (daybench.can_write_trip(id))
with check (daybench.can_write_trip(id) and updated_by = (select auth.uid()));

-- trip_members: the owner manages membership; any member may leave.
-- The insert, update and delete policies below are the shape this
-- file was first applied with; the membership commands migration at
-- the end of this file drops all three and revokes the grants,
-- leaving select only (writes become server commands). They are kept
-- here as the record of the originally applied shape, exactly as the
-- share_links write policies are kept below.

create policy members_select on daybench.trip_members for select to authenticated
using (daybench.can_read_trip(trip_id));

create policy members_insert on daybench.trip_members for insert to authenticated
with check (daybench.is_trip_owner(trip_id));

create policy members_update on daybench.trip_members for update to authenticated
using (daybench.is_trip_owner(trip_id))
with check (daybench.is_trip_owner(trip_id));

create policy members_delete on daybench.trip_members for delete to authenticated
using (daybench.is_trip_owner(trip_id) or user_id = (select auth.uid()));

-- days, branches, items, checks: the same envelope policy shape per
-- table. share_links carries only the select policy of that shape; its
-- writes are server commands (see the migration at the end of this
-- file). No delete policy anywhere: clients tombstone through update,
-- and hard delete is reserved to the service role.

create policy days_select on daybench.days for select to authenticated
using (daybench.can_read_trip(trip_id));

create policy days_insert on daybench.days for insert to authenticated
with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));

create policy days_update on daybench.days for update to authenticated
using (daybench.can_write_trip(trip_id))
with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));

create policy branches_select on daybench.branches for select to authenticated
using (daybench.can_read_trip(trip_id));

create policy branches_insert on daybench.branches for insert to authenticated
with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));

create policy branches_update on daybench.branches for update to authenticated
using (daybench.can_write_trip(trip_id))
with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));

create policy items_select on daybench.items for select to authenticated
using (daybench.can_read_trip(trip_id));

create policy items_insert on daybench.items for insert to authenticated
with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));

create policy items_update on daybench.items for update to authenticated
using (daybench.can_write_trip(trip_id))
with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));

create policy checks_select on daybench.checks for select to authenticated
using (daybench.can_read_trip(trip_id));

create policy checks_insert on daybench.checks for insert to authenticated
with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));

create policy checks_update on daybench.checks for update to authenticated
using (daybench.can_write_trip(trip_id))
with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));

create policy share_links_select on daybench.share_links for select to authenticated
using (daybench.can_write_trip(trip_id));

-- Share link writes were originally the envelope insert/update pair
-- below; the share commands migration at the end of this file drops
-- both policies and revokes the grants, leaving select only. They are
-- kept here as the record of the shape this file was first applied
-- with:
--
-- create policy share_links_insert on daybench.share_links for insert to authenticated
-- with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));
--
-- create policy share_links_update on daybench.share_links for update to authenticated
-- using (daybench.can_write_trip(trip_id))
-- with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));

-- item_events: append only. Select and insert; no update, no delete.

create policy events_select on daybench.item_events for select to authenticated
using (daybench.can_read_trip(trip_id));

create policy events_insert on daybench.item_events for insert to authenticated
with check (daybench.can_write_trip(trip_id) and updated_by = (select auth.uid()));

-- Share read path (allowlist; bypasses RLS after checking the token)
-- Returns null for an unknown, revoked, or tombstoned token. Built from
-- the payloads through an allowlist: never returns cost, booking
-- reference, address, provider, cutoffs, terminal, room type, notes,
-- day notes, bench conditions, checks, private or dropped items, or
-- user ids. Payload ids are the app's local string ids, which is what
-- the share view renders.

create or replace function daybench.get_shared_trip(p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_trip_id uuid;
  v_result jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select s.trip_id into v_trip_id
  from daybench.share_links s
  where s.payload ->> 'token' = p_token
    and not s.deleted
    and coalesce(s.payload ->> 'revoked', 'false') <> 'true';
  if v_trip_id is null then
    return null;
  end if;
  select jsonb_build_object(
    'trip', jsonb_build_object(
      'id', t.payload ->> 'id',
      'title', t.payload ->> 'title',
      'startDate', t.payload ->> 'startDate',
      'endDate', t.payload ->> 'endDate',
      'destinations', coalesce(t.payload -> 'destinations', '[]'::jsonb)),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.payload ->> 'id',
        'date', d.payload ->> 'date',
        'title', d.payload ->> 'title') order by d.payload ->> 'date')
      from daybench.days d
      where d.trip_id = t.id and not d.deleted), '[]'::jsonb),
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.payload ->> 'id',
        'dayId', b.payload ->> 'dayId',
        'label', b.payload ->> 'label',
        'scope', b.payload ->> 'scope',
        'options', coalesce(b.payload -> 'options', '[]'::jsonb),
        'selectedOptionId', b.payload ->> 'selectedOptionId'))
      from daybench.branches b
      where b.trip_id = t.id and not b.deleted), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.payload ->> 'id',
        'dayId', i.payload ->> 'dayId',
        'kind', i.payload ->> 'kind',
        'title', i.payload ->> 'title',
        'startMin', i.payload -> 'startMin',
        'endMin', i.payload -> 'endMin',
        'durationMin', i.payload -> 'durationMin',
        'branchId', i.payload ->> 'branchId',
        'branchOptionId', i.payload ->> 'branchOptionId',
        'status', i.payload ->> 'status',
        'sortOrder', i.payload -> 'sortOrder',
        'booking', case
          when i.payload -> 'booking' is null then null
          else jsonb_strip_nulls(jsonb_build_object(
            'subtype',      i.payload -> 'booking' -> 'subtype',
            'carrier',      i.payload -> 'booking' -> 'carrier',
            'carrierName',  i.payload -> 'booking' -> 'carrierName',
            'flightNumber', i.payload -> 'booking' -> 'flightNumber',
            'fromCode',     i.payload -> 'booking' -> 'fromCode',
            'toCode',       i.payload -> 'booking' -> 'toCode',
            'fromCity',     i.payload -> 'booking' -> 'fromCity',
            'toCity',       i.payload -> 'booking' -> 'toCity',
            'departureUtc', i.payload -> 'booking' -> 'departureUtc',
            'arrivalUtc',   i.payload -> 'booking' -> 'arrivalUtc',
            'checkInDate',  i.payload -> 'booking' -> 'checkInDate',
            'checkOutDate', i.payload -> 'booking' -> 'checkOutDate',
            'nights',       i.payload -> 'booking' -> 'nights'))
        end)
      order by i.payload ->> 'dayId', (i.payload ->> 'sortOrder')::int)
      from daybench.items i
      where i.trip_id = t.id
        and not i.deleted
        and i.payload ->> 'visibility' = 'shared'
        and i.payload ->> 'status' <> 'dropped'), '[]'::jsonb)
  )
  into v_result
  from daybench.trips t
  where t.id = v_trip_id and not t.deleted;

  return v_result;
end;
$$;

-- Privileges (shared project: be explicit, give anon nothing)

grant usage on schema daybench to authenticated, service_role;
revoke all on all tables in schema daybench from public, anon;
grant select, insert, update on
  daybench.trips, daybench.days, daybench.branches,
  daybench.items, daybench.checks, daybench.share_links
  to authenticated;
grant select, insert, update, delete on daybench.trip_members to authenticated;
grant select, insert on daybench.item_events to authenticated;
grant all on all tables in schema daybench to service_role;
revoke execute on all functions in schema daybench from public, anon, authenticated;
grant execute on function daybench.is_trip_owner(uuid) to authenticated;
grant execute on function daybench.can_read_trip(uuid) to authenticated;
grant execute on function daybench.can_write_trip(uuid) to authenticated;
-- The share edge function calls this with the service role. To serve
-- shares directly through PostgREST instead, grant usage on the schema
-- and execute on this function to anon.
grant execute on function daybench.get_shared_trip(text) to service_role;

-- =====================================================================
-- Migration: server authoritative share commands (decision 0001).
-- APPLIED Nov 28, 2026 to the live project through the Management API
-- and verified after applying: both functions exist as security
-- definer with execute granted to authenticated, share_links keeps
-- only its select policy, and authenticated no longer holds insert or
-- update privilege on the table. Do not rerun the file above; this
-- section is the migration record.
--
-- Scope: every object created or altered lives in schema daybench.
-- The only outside references are auth.uid() calls. No other schema,
-- table, or function is touched.

create or replace function daybench.create_share_link(
  p_id uuid,
  p_trip_id uuid,
  p_payload jsonb
)
returns daybench.share_links
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row daybench.share_links;
begin
  if (select auth.uid()) is null then
    raise exception 'a signed in user is required to create a share link'
      using errcode = '42501';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'share payload must be a JSON object'
      using errcode = '22023';
  end if;
  if coalesce(p_payload ->> 'token', '') = '' then
    raise exception 'share payload carries no token'
      using errcode = '22023';
  end if;
  if coalesce(p_payload ->> 'revoked', 'false') = 'true' then
    raise exception 'a new share link cannot start out revoked'
      using errcode = '22023';
  end if;
  if not daybench.can_write_trip(p_trip_id) then
    raise exception 'only a trip writer can create a share link for this trip'
      using errcode = '42501';
  end if;
  insert into daybench.share_links (id, trip_id, payload, updated_at, updated_by, deleted)
  values (p_id, p_trip_id, p_payload, now(), (select auth.uid()), false)
  on conflict (id) do nothing;
  select * into v_row from daybench.share_links where id = p_id;
  if v_row is null or v_row.trip_id <> p_trip_id then
    raise exception 'share link id is already in use'
      using errcode = '23505';
  end if;
  if v_row.deleted then
    raise exception 'this share link was revoked; mint a new link instead'
      using errcode = '42501';
  end if;
  return v_row;
end;
$$;

create or replace function daybench.revoke_share_link(p_id uuid)
returns daybench.share_links
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row daybench.share_links;
  v_trip_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'a signed in user is required to revoke a share link'
      using errcode = '42501';
  end if;
  select s.trip_id into v_trip_id from daybench.share_links s where s.id = p_id;
  if v_trip_id is null then
    raise exception 'share link not found'
      using errcode = 'P0002';
  end if;
  if not daybench.can_write_trip(v_trip_id) then
    raise exception 'only a trip writer can revoke a share link for this trip'
      using errcode = '42501';
  end if;
  update daybench.share_links
  set deleted = true,
      payload = jsonb_set(payload, '{revoked}', 'true'::jsonb, true),
      updated_at = now(),
      updated_by = (select auth.uid())
  where id = p_id
  returning * into v_row;
  return v_row;
end;
$$;

-- Share links are no longer ordinary synced edits: clients may read
-- their trips' links, but rows are written only by the two commands
-- above (security definer) and by the service role.
drop policy share_links_insert on daybench.share_links;
drop policy share_links_update on daybench.share_links;
revoke insert, update on daybench.share_links from authenticated;
grant execute on function daybench.create_share_link(uuid, uuid, jsonb) to authenticated;
grant execute on function daybench.revoke_share_link(uuid) to authenticated;

-- =====================================================================
-- Migration: collaboration foundation (parity build step 1, Dec 2,
-- 2026): trip comments and member invite links. Membership roles
-- Note (merge leg 34, Dec 2, 2026): this section sits ahead of the
-- Pro section in this file so the per section schema tests keep
-- their slice boundaries. It was applied live as its own section;
-- its position in this file does not change what was applied.
-- themselves (owner, editor, viewer in daybench.trip_members, with
-- can_read_trip for members and can_write_trip for owners and
-- editors) already exist above and were applied live Nov 28 to 30,
-- 2026; this section does not touch them.
--
-- Scope: one new table (daybench.trip_comments) and two new
-- functions (daybench.create_trip_invite_link and
-- daybench.accept_trip_invite_link). The invite functions write and
-- read public.share_links, the push and share foundation's table
-- (applied live Dec 2, 2026 by that leg): a trip invite is a
-- foundation share link with app_id 'improv' and kind 'trip_invite'
-- whose payload_ref is a JSON object {"trip_id": <envelope uuid>,
-- "role": "editor" | "viewer"}. Nothing else is created or altered.
--
-- Comments posture: discussion is not a plan write. Any trip member
-- (owner, editor, or viewer) may read and post comments; the plan
-- tables above keep their can_write_trip gate, so a viewer still
-- cannot change the plan. A comment is editable only by its author
-- and deletable by its author or the trip owner. day_id and item_id
-- are text in the client's local id space (the same space
-- field_confirmations uses): a day comment carries day_id only, a
-- block comment carries both day_id and item_id.
--
-- Invite posture, mirroring the membership commands: only the trip
-- owner may mint an invite link, and acceptance re checks that the
-- link's creator is still the trip owner before it writes the
-- membership row, so a link minted by a former owner is dead.
-- Acceptance never downgrades an existing member: a caller who is
-- already a member keeps their current role.
--
-- Status: APPLIED live Dec 2, 2026 to the shared project through
-- the Management API (sb_driver.py), as this section only; the file
-- above was not rerun. Verified after applying: trip_comments
-- exists with RLS on and its four policies, both invite functions
-- exist as security definer with execute granted to authenticated
-- only, and rolled back transaction smokes confirmed the empty
-- body check fires, a non member reads no comments and is refused
-- on insert, and a viewer member reads the trip but is refused a
-- plan write on daybench.items. Zero residue after the smokes.
-- Full record: hidden_files/collab-build-report-2026-12-02.md in
-- the apps goal.

create table daybench.trip_comments (
  id uuid primary key,
  trip_id uuid not null references daybench.trips (id) on delete cascade,
  day_id text,
  item_id text,
  author_id uuid not null,
  body text not null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  constraint trip_comments_target_present
    check (day_id is not null or item_id is not null),
  constraint trip_comments_body_nonempty
    check (char_length(btrim(body)) between 1 and 2000)
);

create index trip_comments_trip_day_idx
  on daybench.trip_comments (trip_id, day_id, created_at);
create index trip_comments_trip_item_idx
  on daybench.trip_comments (trip_id, item_id, created_at);

alter table daybench.trip_comments enable row level security;

create policy trip_comments_select on daybench.trip_comments
  for select to authenticated
  using (daybench.can_read_trip(trip_id));
create policy trip_comments_insert on daybench.trip_comments
  for insert to authenticated
  with check (
    daybench.can_read_trip(trip_id)
    and author_id = (select auth.uid())
  );
create policy trip_comments_update on daybench.trip_comments
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy trip_comments_delete on daybench.trip_comments
  for delete to authenticated
  using (
    author_id = (select auth.uid())
    or daybench.is_trip_owner(trip_id)
  );

revoke all on daybench.trip_comments from anon;
grant select, insert, update, delete on daybench.trip_comments to authenticated;

create or replace function daybench.create_trip_invite_link(
  p_trip_id uuid,
  p_role text default 'viewer',
  p_expires_at timestamptz default null
)
returns public.share_links
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.share_links;
  v_token text;
begin
  if (select auth.uid()) is null then
    raise exception 'a signed in user is required to create a trip invite link'
      using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('editor', 'viewer') then
    raise exception 'invite role must be editor or viewer; the owner role is never granted by a link'
      using errcode = '22023';
  end if;
  if not daybench.is_trip_owner(p_trip_id) then
    raise exception 'only the trip owner can invite members to this trip'
      using errcode = '42501';
  end if;
  -- Same token shape as the foundation's create_share_link: 32
  -- random bytes, base64url without padding (256 bits of entropy).
  v_token := rtrim(
    replace(
      replace(encode(extensions.gen_random_bytes(32), 'base64'), '+', '-'),
      '/', '_'),
    '=');
  insert into public.share_links
    (app_id, owner_user_id, kind, token, payload_ref, expires_at)
  values
    ('improv', (select auth.uid()), 'trip_invite', v_token,
     jsonb_build_object('trip_id', p_trip_id::text, 'role', p_role)::text,
     p_expires_at)
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function daybench.accept_trip_invite_link(
  p_token text
)
returns daybench.trip_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.share_links;
  v_payload jsonb;
  v_trip_id uuid;
  v_role text;
  v_row daybench.trip_members;
  v_owner uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'a signed in user is required to accept a trip invite'
      using errcode = '42501';
  end if;
  select l.* into v_link
  from public.share_links l
  where l.token = p_token
    and l.app_id = 'improv'
    and l.kind = 'trip_invite'
    and l.revoked_at is null
    and (l.expires_at is null or l.expires_at > now());
  if v_link is null then
    raise exception 'this invite link is not valid, has expired, or was revoked'
      using errcode = 'P0002';
  end if;
  v_payload := v_link.payload_ref::jsonb;
  v_trip_id := (v_payload ->> 'trip_id')::uuid;
  v_role := v_payload ->> 'role';
  if v_role is null or v_role not in ('editor', 'viewer') then
    raise exception 'this invite link carries no valid role'
      using errcode = '22023';
  end if;
  select t.owner_id into v_owner from daybench.trips t where t.id = v_trip_id;
  if v_owner is null then
    raise exception 'the trip behind this invite link no longer exists'
      using errcode = 'P0002';
  end if;
  if v_link.owner_user_id is distinct from v_owner then
    raise exception 'this invite link was not created by the trip owner'
      using errcode = '42501';
  end if;
  if (select auth.uid()) = v_owner then
    raise exception 'the trip owner is already a member with the owner role'
      using errcode = '42501';
  end if;
  select m.* into v_row
  from daybench.trip_members m
  where m.trip_id = v_trip_id and m.user_id = (select auth.uid());
  if v_row is not null then
    -- Already a member: the link never downgrades (or upgrades) an
    -- existing role. Return the row as it stands.
    return v_row;
  end if;
  insert into daybench.trip_members (trip_id, user_id, role)
  values (v_trip_id, (select auth.uid()), v_role)
  returning * into v_row;
  update public.share_links
     set last_accessed_at = now()
   where id = v_link.id;
  return v_row;
end;
$$;

-- The two commands above were created after the base file's blanket
-- revoke of execute on daybench functions, so they would otherwise
-- keep the default PUBLIC execute grant. Revoke it (and anon)
-- explicitly before granting to authenticated only.
revoke execute on function daybench.create_trip_invite_link(uuid, text, timestamptz) from public, anon;
revoke execute on function daybench.accept_trip_invite_link(text) from public, anon;
grant execute on function daybench.create_trip_invite_link(uuid, text, timestamptz) to authenticated;
grant execute on function daybench.accept_trip_invite_link(text) to authenticated;

-- =====================================================================
-- Migration: Pro entitlements (the fleet pattern, copied from Dx
-- Dash's database/pro.sql as Language Dash and Essentialist News
-- copied it before).
-- APPLIED to the live project on Nov 30, 2026, through the
-- Management API (sb_driver.py), as its own section only; the file
-- above was not rerun. Post application verification is recorded in
-- files/improv-pro-applied-2026-11-30.md in the apps goal.
--
-- Scope: one table and two functions in schema daybench, nothing
-- else. No payment wiring: nothing here takes money. Pro bought in
-- the phone apps will live in the store and be read from there;
-- this layer covers grants made by hand, by a webhook, or by a
-- future purchase verification step, all through the service role.
--
-- Posture, exactly the fleet's: pro_entitlements holds who has Pro
-- and until when, with every client grant revoked, so no client can
-- read or write the table itself. pro_grant is callable only by the
-- service role (and the SQL editor). The one question a client may
-- ask is get_my_pro(), which answers only about the caller; it is
-- granted to anon as well so a signed out caller hears "not signed
-- in" instead of an error.
--
-- What Pro gates in this app: only the surface with a real per use
-- cost, tier 3 cloud parsing (services/parse.ts). Trips, sync, and
-- everything local stay ungated: they cost nothing to run.

create table daybench.pro_entitlements (
  user_id uuid primary key,
  plan text not null default 'pro',
  source text not null default 'manual',
  until timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table daybench.pro_entitlements enable row level security;
revoke all on daybench.pro_entitlements from public, anon, authenticated;

-- Do I have Pro right now? { active, signed_in, until, plan, source }
create or replace function daybench.get_my_pro()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_row daybench.pro_entitlements;
begin
  if v_me is null then
    return jsonb_build_object('active', false, 'signed_in', false);
  end if;
  select * into v_row from daybench.pro_entitlements e where e.user_id = v_me;
  if not found or v_row.until <= now() then
    return jsonb_build_object('active', false, 'signed_in', true);
  end if;
  return jsonb_build_object(
    'active', true,
    'signed_in', true,
    'until', v_row.until,
    'plan', v_row.plan,
    'source', v_row.source
  );
end;
$$;

-- Give Pro for some days (adds to what is left). Service role and
-- SQL editor only: execute is revoked from every client role below.
-- Granting by hand / from a webhook:
--   select daybench.pro_grant('<user uuid>', 365, 'pro', 'stripe');
create or replace function daybench.pro_grant(
  p_user uuid,
  p_days integer,
  p_plan text default 'pro',
  p_source text default 'manual'
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_until timestamptz;
begin
  if p_user is null then
    raise exception 'a user id is required to grant Pro'
      using errcode = '22023';
  end if;
  if p_days is null or p_days < 1 or p_days > 3650 then
    raise exception 'days must be 1 to 3650'
      using errcode = '22023';
  end if;
  insert into daybench.pro_entitlements as e (user_id, plan, source, until, updated_at)
  values (
    p_user,
    coalesce(p_plan, 'pro'),
    coalesce(p_source, 'manual'),
    now() + make_interval(days => p_days),
    now()
  )
  on conflict (user_id) do update set
    until = greatest(e.until, now()) + make_interval(days => p_days),
    plan = excluded.plan,
    source = excluded.source,
    updated_at = now()
  returning until into v_until;
  return v_until;
end;
$$;

-- The functions above were created after the base file's blanket
-- revoke of execute on daybench functions, so they would otherwise
-- keep the default PUBLIC execute grant. Revoke it (and anon and
-- authenticated) on the grant, and grant the one client question to
-- anon and authenticated explicitly.
revoke execute on function daybench.pro_grant(uuid, integer, text, text) from public, anon, authenticated;
revoke execute on function daybench.get_my_pro() from public;
grant execute on function daybench.get_my_pro() to anon, authenticated;
-- The service role is the operator: it alone may call the grant
-- (webhooks, purchase verification), and it holds the table the way
-- the base file's blanket grant gave it every earlier table (that
-- grant predates this table, so it is restated here for this one).
grant execute on function daybench.pro_grant(uuid, integer, text, text) to service_role;
grant execute on function daybench.get_my_pro() to service_role;
grant all on daybench.pro_entitlements to service_role;

-- One deliberate widening, needed for that anon grant to be
-- reachable at all: the base file gives anon no schema usage, so an
-- anonymous get_my_pro call would die at the schema door with
-- "permission denied for schema daybench" instead of answering
-- "not signed in" the way the fleet's other apps answer. Usage
-- alone opens nothing else: anon still holds no privilege on any
-- daybench table and no execute on any other daybench function, so
-- every other anonymous call still fails, one level deeper.
grant usage on schema daybench to anon;

-- =====================================================================
-- Migration: server authoritative membership commands (decision 0001).
-- APPLIED Nov 30, 2026 to the live project through the Management API
-- (sb_driver.py), as its own section only; the file above was not
-- rerun. Verified after applying: all four functions exist as
-- security definer with execute granted to authenticated only,
-- trip_members keeps only its members_select policy, and the
-- authenticated role holds SELECT only on the table. The full
-- application record is files/membership-schema-applied-2026-11-30.md
-- in the apps goal. Do not rerun the file above; this section is the
-- migration record.
--
-- Scope: every object created or altered lives in schema daybench.
-- The only outside references are auth.uid() calls and read only
-- lookups in auth.users (account existence and email resolution),
-- which the security definer functions can make and clients cannot.
-- No other schema, table, or function is touched.
--
-- Posture, mirroring the share commands: membership changes are no
-- longer ordinary client writes. Each command checks the caller
-- server side before it writes: adding and removing other members
-- require the trip owner (daybench.is_trip_owner), leaving requires
-- the caller's own membership row, and the trip owner can neither be
-- removed nor leave (ownership transfer stays a separate, future
-- server command, as trips_owner_guard already records). The
-- trip_members_guard trigger's invariants (only the trip owner holds
-- the owner role, the owner row cannot be demoted or deleted) keep
-- applying underneath the commands. After this migration, clients
-- hold no insert, update, or delete privilege or policy on
-- trip_members at all; the owner member row is still created by the
-- trips_add_owner trigger (security definer), and rows are otherwise
-- written only by the commands below and by the service role.

create or replace function daybench.add_trip_member(
  p_trip_id uuid,
  p_user_id uuid,
  p_role text default 'viewer'
)
returns daybench.trip_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row daybench.trip_members;
  v_owner uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'a signed in user is required to add a trip member'
      using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('editor', 'viewer') then
    raise exception 'membership role must be editor or viewer; the owner role belongs to the trip owner only'
      using errcode = '22023';
  end if;
  if not daybench.is_trip_owner(p_trip_id) then
    raise exception 'only the trip owner can add a member to this trip'
      using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'no account exists for that user id'
      using errcode = 'P0002';
  end if;
  select t.owner_id into v_owner from daybench.trips t where t.id = p_trip_id;
  if p_user_id = v_owner then
    raise exception 'the trip owner is already a member with the owner role'
      using errcode = '42501';
  end if;
  insert into daybench.trip_members (trip_id, user_id, role)
  values (p_trip_id, p_user_id, p_role)
  on conflict (trip_id, user_id) do update set role = excluded.role
  returning * into v_row;
  return v_row;
end;
$$;

-- Add by email: the schema carries no pending invitation table, so
-- this resolves an existing auth account by its email address and
-- fails closed when there is none. The owner check runs before the
-- email lookup, so a non owner cannot use this command to probe
-- which addresses hold accounts. It then delegates to
-- add_trip_member, which repeats every check above.
create or replace function daybench.add_trip_member_by_email(
  p_trip_id uuid,
  p_email text,
  p_role text default 'viewer'
)
returns daybench.trip_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'a signed in user is required to add a trip member'
      using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('editor', 'viewer') then
    raise exception 'membership role must be editor or viewer; the owner role belongs to the trip owner only'
      using errcode = '22023';
  end if;
  if not daybench.is_trip_owner(p_trip_id) then
    raise exception 'only the trip owner can add a member to this trip'
      using errcode = '42501';
  end if;
  if coalesce(trim(p_email), '') = '' then
    raise exception 'an email address is required'
      using errcode = '22023';
  end if;
  select u.id into v_user_id
  from auth.users u
  where lower(u.email) = lower(trim(p_email))
  order by u.created_at
  limit 1;
  if v_user_id is null then
    raise exception 'no account exists for that email address; membership can only be added for an existing account'
      using errcode = 'P0002';
  end if;
  return daybench.add_trip_member(p_trip_id, v_user_id, p_role);
end;
$$;

create or replace function daybench.remove_trip_member(
  p_trip_id uuid,
  p_user_id uuid
)
returns daybench.trip_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row daybench.trip_members;
  v_owner uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'a signed in user is required to remove a trip member'
      using errcode = '42501';
  end if;
  if not daybench.is_trip_owner(p_trip_id) then
    raise exception 'only the trip owner can remove a member from this trip'
      using errcode = '42501';
  end if;
  select t.owner_id into v_owner from daybench.trips t where t.id = p_trip_id;
  if p_user_id = v_owner then
    raise exception 'the trip owner cannot be removed from members'
      using errcode = '42501';
  end if;
  select m.* into v_row
  from daybench.trip_members m
  where m.trip_id = p_trip_id and m.user_id = p_user_id;
  if v_row is null then
    raise exception 'trip member not found'
      using errcode = 'P0002';
  end if;
  delete from daybench.trip_members m
  where m.trip_id = p_trip_id and m.user_id = p_user_id;
  return v_row;
end;
$$;

create or replace function daybench.leave_trip(p_trip_id uuid)
returns daybench.trip_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row daybench.trip_members;
begin
  if (select auth.uid()) is null then
    raise exception 'a signed in user is required to leave a trip'
      using errcode = '42501';
  end if;
  select m.* into v_row
  from daybench.trip_members m
  where m.trip_id = p_trip_id and m.user_id = (select auth.uid());
  if v_row is null then
    raise exception 'only a trip member can leave this trip'
      using errcode = '42501';
  end if;
  if v_row.role = 'owner' then
    raise exception 'the trip owner cannot leave the trip; transfer ownership or delete the trip instead'
      using errcode = '42501';
  end if;
  delete from daybench.trip_members m
  where m.trip_id = p_trip_id and m.user_id = (select auth.uid());
  return v_row;
end;
$$;

-- Membership is no longer an ordinary client write: members may
-- still read the membership of trips they can read, but rows are
-- written only by the commands above (security definer), by the
-- trips_add_owner trigger, and by the service role.
drop policy members_insert on daybench.trip_members;
drop policy members_update on daybench.trip_members;
drop policy members_delete on daybench.trip_members;
revoke insert, update, delete on daybench.trip_members from authenticated;
-- The four commands above were created after the base file's blanket
-- revoke of execute on all daybench functions, so they would
-- otherwise keep the default PUBLIC execute grant. Revoke it (and
-- anon) explicitly before granting to authenticated only.
revoke execute on function daybench.add_trip_member(uuid, uuid, text) from public, anon;
revoke execute on function daybench.add_trip_member_by_email(uuid, text, text) from public, anon;
revoke execute on function daybench.remove_trip_member(uuid, uuid) from public, anon;
revoke execute on function daybench.leave_trip(uuid) from public, anon;
grant execute on function daybench.add_trip_member(uuid, uuid, text) to authenticated;
grant execute on function daybench.add_trip_member_by_email(uuid, text, text) to authenticated;
grant execute on function daybench.remove_trip_member(uuid, uuid) to authenticated;
grant execute on function daybench.leave_trip(uuid) to authenticated;

-- =====================================================================
-- Migration: unified undo entries and per field confirmations
-- (owner ruling, Nov 29, 2026: uuid keys with real columns for shared
-- and synced data, payload jsonb only for small extras).
-- APPLIED Dec 4, 2026 to the live project through the Management API
-- (sb_driver.py), as this section only; the file above was not rerun.
-- Verified after applying: both tables exist with RLS on, all eight
-- policies present, and authenticated holds select, insert, update
-- and delete on both while anon holds nothing. The client still
-- keeps both collections local only; wiring them to sync remains a
-- separate client step. Do not rerun the file above; this section is
-- the migration record.
--
-- Scope: two new tables in schema daybench, nothing else. Unlike the
-- envelope tables above, these two carry REAL COLUMNS for every
-- field a query discriminates on (the ruling's shape), with payload
-- jsonb only for the undo snapshot extras: for undo_entries that is
-- the existing undo record itself (a ReflowUndo for reflow and
-- disruption entries, a BranchResolutionUndo for branch entries);
-- field_confirmations needs no payload at all.
--
-- Client state today: both collections are local only in the client
-- store (services/store.ts 'undoEntries' and 'fieldConfirmations',
-- marked local only in services/supabase-store.ts). Wiring them to
-- sync is a separate step after this migration is applied.
--
-- day_id is text, not uuid: days are keyed by client generated ids
-- that the sync boundary maps to envelope UUIDs (src/services/
-- id-map.ts), and an undo entry must name its day in the same id
-- space its payload's undo record uses (ReflowUndo.dayId and
-- BranchResolutionUndo.dayId are the local day id). trip_id is uuid
-- per the ruling: the trip's envelope UUID at the sync boundary.
-- item_id on field_confirmations is likewise the local item id text
-- the confirmation record carries (FieldConfirmation.itemId names an
-- Item id in src/core/types.ts id space).
--
-- RLS posture mirrors the envelope tables: rows are readable by
-- trip members (daybench.can_read_trip over the envelope trip id)
-- and writable by owners and editors (daybench.can_write_trip),
-- and anon gets nothing. The blanket
-- revoke of execute on daybench functions earlier in this file does
-- not affect tables; grants here are explicit.

create table daybench.undo_entries (
  id uuid primary key,
  trip_id uuid not null references daybench.trips (id) on delete cascade,
  kind text not null check (kind in ('reflow', 'disruption', 'branch', 'generic')),
  day_id text not null,
  label text not null default '',
  created_at timestamptz not null,
  undone_at timestamptz null,
  payload jsonb not null,
  constraint undo_entries_payload_object check (jsonb_typeof(payload) = 'object')
);

create index undo_entries_trip_created_idx
  on daybench.undo_entries (trip_id, created_at desc);
create index undo_entries_trip_day_idx
  on daybench.undo_entries (trip_id, day_id);

create table daybench.field_confirmations (
  id uuid primary key,
  trip_id uuid not null references daybench.trips (id) on delete cascade,
  item_id text not null,
  field text not null check (
    field in ('date', 'time', 'terminal-or-station', 'address', 'cancellation-deadline')
  ),
  certainty text not null default 'certain' check (certainty in ('certain')),
  confirmed_by text not null,
  confirmed_at timestamptz not null,
  constraint field_confirmations_one_per_field unique (trip_id, item_id, field)
);

create index field_confirmations_trip_item_idx
  on daybench.field_confirmations (trip_id, item_id);

alter table daybench.undo_entries enable row level security;
alter table daybench.field_confirmations enable row level security;

create policy undo_entries_select on daybench.undo_entries
  for select to authenticated
  using (daybench.can_read_trip(trip_id));
create policy undo_entries_insert on daybench.undo_entries
  for insert to authenticated
  with check (daybench.can_write_trip(trip_id));
create policy undo_entries_update on daybench.undo_entries
  for update to authenticated
  using (daybench.can_write_trip(trip_id))
  with check (daybench.can_write_trip(trip_id));
create policy undo_entries_delete on daybench.undo_entries
  for delete to authenticated
  using (daybench.can_write_trip(trip_id));

create policy field_confirmations_select on daybench.field_confirmations
  for select to authenticated
  using (daybench.can_read_trip(trip_id));
create policy field_confirmations_insert on daybench.field_confirmations
  for insert to authenticated
  with check (daybench.can_write_trip(trip_id));
create policy field_confirmations_update on daybench.field_confirmations
  for update to authenticated
  using (daybench.can_write_trip(trip_id))
  with check (daybench.can_write_trip(trip_id));
create policy field_confirmations_delete on daybench.field_confirmations
  for delete to authenticated
  using (daybench.can_write_trip(trip_id));

revoke all on daybench.undo_entries from anon;
revoke all on daybench.field_confirmations from anon;
grant select, insert, update, delete on daybench.undo_entries to authenticated;
grant select, insert, update, delete on daybench.field_confirmations to authenticated;


-- =====================================================================
-- Migration: trips select visibility for the write path (Dec 4,
-- 2026). APPLIED Dec 4, 2026 to the live project through the
-- Management API (sb_driver.py) and verified after applying (the
-- policy read back matches the shape below, and the full HTTP round
-- trip in the go live report passes).
--
-- Defect found by the go live round trip: a signed in owner could
-- not push a NEW trip. Plain inserts worked, but every
-- INSERT ... ON CONFLICT (the client's only write shape,
-- services/supabase-store.ts upserts every collection) failed with
-- 42501 "new row violates row-level security policy for table
-- trips", and so did a plain insert with RETURNING. Root cause:
-- the ON CONFLICT machinery and RETURNING both require the written
-- row to be visible under the SELECT policy, and trips_select's
-- only arm, daybench.can_read_trip(id), answers by looking the trip
-- up in the stored table, which cannot see the row the same
-- statement is writing. The child tables were never affected: their
-- select policies look up the parent trip, which is already stored.
--
-- Fix: trips_select gains a row local arm, owner_id = auth.uid().
-- For stored rows the arm adds nothing: is_trip_owner inside
-- can_read_trip is the same comparison, so the owner could already
-- read every row this arm exposes. The arm only makes the row being
-- written visible to its own write. No other policy changes.

drop policy trips_select on daybench.trips;
create policy trips_select on daybench.trips for select to authenticated
using (daybench.can_read_trip(id) or owner_id = (select auth.uid()));


-- =====================================================================
-- Migration: user profiles (Dec 6, 2026). APPLIED live Dec 6, 2026
-- to the shared project through the Management API (sb_driver.py),
-- as the migration file supabase/migrations/2026-12-06-profiles.sql
-- only; the file above was not rerun. Verified after applying: the
-- table reads back with row level security on, its three owner
-- policies and the authenticated grants as written, rolled back
-- transaction smokes passed (cross user read and insert refused,
-- owner read and update fine, anon refused outright), and
-- delete_my_app_data now removes the caller's profile row (its no
-- user guard still answers 28000). The section below is that
-- migration file, verbatim.

-- User profiles (spec: owner direction, Dec 1, 2026: accounts and profiles are
-- part of the database). The profile the client carries today is device
-- only (src/ui/profile.ts: name and passport in localStorage, the home
-- currency in the local FX settings record, the traveler look in
-- src/ui/avatar.ts, pacing in src/ui/pacing-settings.ts). That shape
-- does not meet the spec: a profile belongs to the account, so it is
-- here, one row per auth user, readable and writable only by its owner.
--
-- This migration is the server side only. Wiring the client to read and
-- write this table (and to lift the device only copies into it on first
-- sign in) is a separate client step; until then the table simply waits
-- empty and the device only profile keeps working as it does today.
--
-- Fields, each traced to the client shape it replaces:
-- * display_name: Profile.name (src/ui/profile.ts), capped at 80
--   characters there; the same cap is a check here.
-- * passport_country: Profile.passport, the passport country the
--   traveler types (the profile card's "Passport (country)"), also
--   capped at 80 characters there and here. It pre fills the import
--   brief; it is never part of a share or export payload.
-- * home_currency: FxSettings.homeCurrency (src/services/repo.ts), a
--   three letter currency code; the check holds it to exactly that.
-- * traveler_look: the AvatarLook of "Your traveler" (src/ui/avatar.ts),
--   stored as the exact text the client serializes today, the JSON
--   object {"avatar": <avatar id>, "skin": <skin tone id>} (at most
--   200 characters). Kept as text so the wiring step can read and
--   write it with the same parse it already uses.
-- * pacing: the Pacing preference (src/core/leaveby.ts), one of
--   'plenty', 'balanced', 'tight'. A person level preference, so it
--   belongs here; the device level settings around it (appearance,
--   calm mode, hand, calendar feeds) are deliberately not profile
--   fields and stay out of this table.
--
-- Posture, matching the rest of the schema: row level security on,
-- owner only select, insert and update policies keyed on
-- user_id = auth.uid(), no anon access at all, and no client delete
-- policy or grant: removing the profile is part of deleting the
-- account's app data, which daybench.delete_my_app_data() now does
-- (extended below), and a full auth account deletion cascades the row
-- away through the foreign key. created_at and updated_at are server
-- stamped; a small trigger keeps updated_at current on every update.
--
-- delete_my_app_data is recreated below exactly as it stands live
-- (the transfer aware version of Dec 5, 2026) with one added line:
-- the caller's profile row is deleted with the rest of their app data.
-- Nothing else about its behaviour changes: shared trips are handed
-- to another member, solo trips are deleted, auth.users is untouched.
--
-- Status: APPLIED live Dec 6, 2026 to the shared project
-- (replaqmcwynrxclunkck, schema daybench) through the Management API
-- (sb_driver.py), as this file only; schema.sql was not rerun.
-- Verified after applying: the table exists with row level security
-- on, its three owner policies and the authenticated grants read back
-- as written below, and rolled back transaction smokes confirmed a
-- different signed in user reads no profile row and is refused a
-- cross user insert, the owner reads and updates their own row, an
-- anon select is refused outright, and delete_my_app_data removes
-- the caller's profile row. Zero residue after the smokes. Full
-- record: hidden_files/improv-profiles-table-2026-12-06.md in the
-- apps goal.

create table daybench.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text
    check (display_name is null or char_length(display_name) <= 80),
  passport_country text
    check (passport_country is null or char_length(passport_country) <= 80),
  home_currency text
    check (home_currency is null or home_currency ~ '^[A-Za-z]{3}$'),
  traveler_look text
    check (traveler_look is null or char_length(traveler_look) <= 200),
  pacing text
    check (pacing is null or pacing in ('plenty', 'balanced', 'tight')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function daybench.profiles_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch
before update on daybench.profiles
for each row execute function daybench.profiles_touch();

-- The trigger function was created after the base file's blanket
-- revoke of execute on daybench functions, so revoke the default
-- PUBLIC execute grant explicitly, the way the later sections of
-- schema.sql do for their functions.
revoke execute on function daybench.profiles_touch() from public, anon, authenticated;

alter table daybench.profiles enable row level security;

create policy profiles_select on daybench.profiles for select to authenticated
using (user_id = (select auth.uid()));

create policy profiles_insert on daybench.profiles for insert to authenticated
with check (user_id = (select auth.uid()));

create policy profiles_update on daybench.profiles for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- No delete policy and no delete grant for clients: removal runs
-- through daybench.delete_my_app_data() (security definer) or the
-- auth.users cascade, never a direct client delete.

revoke all on daybench.profiles from public, anon;
grant select, insert, update on daybench.profiles to authenticated;
grant all on daybench.profiles to service_role;

-- Account data deletion now covers the profile row too. Recreated
-- exactly as the live transfer aware definition, with the one added
-- delete from daybench.profiles among the final deletes.
create or replace function daybench.delete_my_app_data()
 returns void
 language plpgsql
 security definer
 set search_path to 'daybench', 'public'
as $function$
declare
  uid uuid := auth.uid();
  t record;
  new_owner uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  perform set_config('daybench.allow_owner_transfer', 'on', true);

  -- Owned trips that have other members: hand ownership to another member
  -- (editors first, then by user id for a stable pick) instead of deleting
  -- the trip for everyone.
  for t in select * from daybench.trips where owner_id = uid loop
    select tm.user_id into new_owner
      from daybench.trip_members tm
     where tm.trip_id = t.id and tm.user_id <> uid
     order by (case when tm.role in ('editor','admin','owner') then 0 else 1 end), tm.user_id
     limit 1;
    if new_owner is not null then
      update daybench.trips set owner_id = new_owner, updated_by = new_owner where id = t.id;
      update daybench.trip_members set role = 'owner' where trip_id = t.id and user_id = new_owner;
    end if;
  end loop;

  -- Owned trips with no other members: delete; children cascade.
  delete from daybench.trips tr where tr.owner_id = uid
    and not exists (select 1 from daybench.trip_members tm where tm.trip_id = tr.id and tm.user_id <> uid);
  -- Membership on trips owned by others, and on the trips just handed over.
  delete from daybench.trip_members where user_id = uid;
  delete from daybench.pro_entitlements where user_id = uid;
  delete from daybench.profiles where user_id = uid;
  delete from public.feedback where user_id = uid;
end;
$function$;
