-- Behavioural checks for the Improv push event producer
-- (2026-12-02_improv_push_events.sql) on top of the shared push and
-- share foundation. Run inside a transaction that is rolled back.
-- Requires the daybench schema (supabase/schema.sql), the producer
-- migration, and the foundation migration (public.notification_outbox,
-- public.notification_preferences, public.share_links and their
-- functions) to be applied first, as they are on the live project.
-- Each check raises an exception on failure, so a clean run means
-- everything passed.
--
-- NOT executed on the build VM (no local Postgres); it runs in the
-- project's SQL test environment when the migration is applied.
\set ON_ERROR_STOP on
begin;

create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'ASSERT FAILED: %', msg; end if; end $$;
create or replace function pg_temp.fails(sql text, expect text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm like '%' || expect || '%' then return; end if;
    raise exception 'ASSERT FAILED: wrong error for [%]: %', sql, sqlerrm;
  end;
  raise exception 'ASSERT FAILED: expected error % for [%]', expect, sql;
end $$;

-- fixtures: u1 owner, u2 editor, u3 viewer, u4 outsider.
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000b1'), ('00000000-0000-0000-0000-0000000000b2'),
  ('00000000-0000-0000-0000-0000000000b3'), ('00000000-0000-0000-0000-0000000000b4')
  on conflict do nothing;

insert into daybench.trips (id, trip_id, owner_id, payload, updated_at, updated_by)
values (
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1',
  '00000000-0000-0000-0000-0000000000b1', '{}'::jsonb, now(),
  '00000000-0000-0000-0000-0000000000b1'
);
insert into daybench.trip_members (trip_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'owner'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b2', 'editor'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b3', 'viewer');

-- 1. An owner disruption event writes exactly one outbox row, to the
-- owner, with the right category, dedupe key, and generic text.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.assert(
  (select daybench.enqueue_push_event(
    '00000000-0000-0000-0000-0000000000c1', 'disruption.owner_alert',
    'A change affects your trip', 'Open the app to review what changed.',
    '{"tripId":"00000000-0000-0000-0000-0000000000c1","kind":"replan_ready"}'::jsonb,
    'improv:disruption.owner_alert:00000000-0000-0000-0000-0000000000c1:prop-1',
    86400, null, 'self', null)) = 1,
  'owner disruption inserts exactly one row');
reset role;
select pg_temp.assert(
  (select count(*) from public.notification_outbox
    where app_id = 'improv' and category = 'disruption.owner_alert'
      and recipient_user_id = '00000000-0000-0000-0000-0000000000b1'
      and dedupe_key = 'improv:disruption.owner_alert:00000000-0000-0000-0000-0000000000c1:prop-1') = 1,
  'the row carries the exact category and dedupe key');

-- 2. The same dedupe key again inserts nothing (producer retry safe).
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.assert(
  (select daybench.enqueue_push_event(
    '00000000-0000-0000-0000-0000000000c1', 'disruption.owner_alert',
    'A change affects your trip', 'Open the app to review what changed.',
    '{}'::jsonb,
    'improv:disruption.owner_alert:00000000-0000-0000-0000-0000000000c1:prop-1',
    86400, null, 'self', null)) = 0,
  'a duplicate dedupe key inserts zero rows');
reset role;

-- 3. NEGATIVE CONTROL: a recipient whose preference row disables the
-- category gets no row, while everyone else still does. u3 disables
-- trip.reflowed; the owner (u1) applies a reflow: u2 is notified,
-- u3 is not.
insert into public.notification_preferences (user_id, app_id, category, enabled)
values ('00000000-0000-0000-0000-0000000000b3', 'improv', 'trip.reflowed', false);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.assert(
  (select daybench.enqueue_push_event(
    '00000000-0000-0000-0000-0000000000c1', 'trip.reflowed',
    'Your trip was updated', 'The plan was recalculated.',
    '{}'::jsonb,
    'improv:trip.reflowed:00000000-0000-0000-0000-0000000000c1:plan-1',
    86400, null, 'members_except_self', null)) = 1,
  'reflow inserts for the one member who has not opted out');
reset role;
select pg_temp.assert(
  (select count(*) from public.notification_outbox
    where category = 'trip.reflowed'
      and recipient_user_id = '00000000-0000-0000-0000-0000000000b2') = 1
  and
  (select count(*) from public.notification_outbox
    where category = 'trip.reflowed'
      and recipient_user_id = '00000000-0000-0000-0000-0000000000b3') = 0,
  'the suppressed category produces no event for the opted out member');

-- 4. A collaborator's proposal reaches the owner, not the actor.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select pg_temp.assert(
  (select daybench.enqueue_push_event(
    '00000000-0000-0000-0000-0000000000c1', 'collaborator.proposal',
    'A change is waiting for your review', 'Open the app to look it over.',
    '{}'::jsonb,
    'improv:collaborator.proposal:00000000-0000-0000-0000-0000000000c1:plan-2',
    86400, null, 'owner', null)) = 1,
  'collaborator proposal inserts one row for the owner');
reset role;
select pg_temp.assert(
  (select count(*) from public.notification_outbox
    where category = 'collaborator.proposal'
      and recipient_user_id = '00000000-0000-0000-0000-0000000000b1') = 1,
  'the proposal row is addressed to the owner');

-- 5. A non member cannot produce events, and cannot be named.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b4');
select pg_temp.fails(
  'select daybench.enqueue_push_event(''00000000-0000-0000-0000-0000000000c1'', ''disruption.owner_alert'', ''t'', ''b'', ''{}''::jsonb, ''k-outsider'', 3600, null, ''self'', null)',
  'not a member of this trip');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.fails(
  'select daybench.enqueue_push_event(''00000000-0000-0000-0000-0000000000c1'', ''safety.checkin_missed'', ''t'', ''b'', ''{}''::jsonb, ''k-buddy-outsider'', 3600, null, ''named'', ''00000000-0000-0000-0000-0000000000b4'')',
  'not a member of this trip');
reset role;

-- 6. A named safety buddy (a member) receives the missed check in.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.assert(
  (select daybench.enqueue_push_event(
    '00000000-0000-0000-0000-0000000000c1', 'safety.checkin_missed',
    'A check in was missed', 'Open the app for details.',
    '{}'::jsonb,
    'improv:safety.checkin_missed:00000000-0000-0000-0000-0000000000c1:2027-05-15T21:00',
    43200, null, 'named', '00000000-0000-0000-0000-0000000000b2')) = 1,
  'the missed check in inserts one row for the buddy');
reset role;

-- 7. Day snapshot links: create, resolve, revoke, resolve to nothing.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select (public.create_share_link('improv', 'day_snapshot', '{"v":1}', now() + interval '7 days')).token
  as snap_token \gset
reset role;
select pg_temp.assert(
  (select payload_ref from public.resolve_share_link(:'snap_token')) = '{"v":1}',
  'a live snapshot link resolves');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select public.revoke_share_link(
  (select id from public.share_links where token = :'snap_token'));
reset role;
select pg_temp.assert(
  (select count(*) from public.resolve_share_link(:'snap_token')) = 0,
  'NEGATIVE CONTROL: a revoked snapshot link resolves to nothing');

rollback;
