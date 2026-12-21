-- Missed check in safety net: tables, commands, sweep, kill switch,
-- email queue, and RLS.
-- Settled design: bundle-backend-pieces, Dec 21, 2026.
-- Sending is OFF by default (kill switch). The owner flips it after
-- the privacy sign off.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table daybench.improv_safety_checkins (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  trip_id          uuid not null references daybench.trips(id) on delete cascade,
  enabled          boolean not null default false,
  contact_user_id  uuid null,
  contact_email    text null
                   check (char_length(contact_email) <= 320),
  expected_at      timestamptz not null,
  window_minutes   integer not null default 120
                   check (window_minutes between 15 and 1440),
  checked_in_at    timestamptz null,
  alert_sent_at    timestamptz null,
  alert_channel    text null
                   check (alert_channel in ('push', 'email', 'retired', 'suppressed')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- At least one contact channel must be present on an enabled row.
  constraint improv_safety_checkins_contact_present
    check (not enabled or contact_user_id is not null or contact_email is not null)
);

create index improv_safety_checkins_expected_idx
  on daybench.improv_safety_checkins (expected_at);

create index improv_safety_checkins_user_trip_idx
  on daybench.improv_safety_checkins (user_id, trip_id);

-- Kill switch: single row table, service role only.
create table daybench.improv_safety_config (
  id              integer primary key default 1
                  check (id = 1),
  sending_enabled boolean not null default false
);

insert into daybench.improv_safety_config (sending_enabled) values (false);

-- Email queue: one row per expectation, ever.
create table daybench.improv_safety_email_queue (
  expectation_id uuid primary key,
  contact_email  text not null,
  created_at     timestamptz not null default now(),
  sent_at        timestamptz null
);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table daybench.improv_safety_checkins enable row level security;
alter table daybench.improv_safety_config enable row level security;
alter table daybench.improv_safety_email_queue enable row level security;

-- Checkins: authenticated may CRUD only their own rows.
create policy improv_safety_checkins_select
  on daybench.improv_safety_checkins for select to authenticated
  using (user_id = (select auth.uid()));

create policy improv_safety_checkins_insert
  on daybench.improv_safety_checkins for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy improv_safety_checkins_update
  on daybench.improv_safety_checkins for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy improv_safety_checkins_delete
  on daybench.improv_safety_checkins for delete to authenticated
  using (user_id = (select auth.uid()));

-- Config: no client policies at all; service role only.
-- (RLS is enabled, no policies created for authenticated or anon.)

-- Email queue: no client policies; service role only.

revoke all on daybench.improv_safety_checkins from public, anon;
revoke all on daybench.improv_safety_config from public, anon, authenticated;
revoke all on daybench.improv_safety_email_queue from public, anon, authenticated;

grant select, insert, update, delete on daybench.improv_safety_checkins to authenticated;
grant all on daybench.improv_safety_checkins to service_role;
grant all on daybench.improv_safety_config to service_role;
grant all on daybench.improv_safety_email_queue to service_role;

-- ---------------------------------------------------------------------------
-- Commands
-- ---------------------------------------------------------------------------

-- Arm: replace the caller's open expectation for the trip and insert a new one.
create or replace function daybench.improv_safety_arm(
  p_trip_id uuid,
  p_contact_user_id uuid,
  p_contact_email text,
  p_expected_at timestamptz,
  p_window_minutes integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_id uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  -- The caller must be a member of the trip.
  if not exists (
    select 1 from daybench.trip_members m
    where m.trip_id = p_trip_id and m.user_id = uid
  ) then
    raise exception 'you are not a member of this trip' using errcode = '42501';
  end if;

  -- At least one contact channel must be present.
  if p_contact_user_id is null and (p_contact_email is null or p_contact_email = '') then
    raise exception 'a contact is required to arm the safety net' using errcode = '22023';
  end if;

  -- When a contact user is given, they must be a member and not the caller.
  if p_contact_user_id is not null then
    if p_contact_user_id = uid then
      raise exception 'you cannot be your own safety contact' using errcode = '22023';
    end if;
    if not exists (
      select 1 from daybench.trip_members m
      where m.trip_id = p_trip_id and m.user_id = p_contact_user_id
    ) then
      raise exception 'the contact is not a member of this trip' using errcode = '22023';
    end if;
  end if;

  -- expected_at must be in the future.
  if p_expected_at <= now() then
    raise exception 'the expected check in time must be in the future' using errcode = '22023';
  end if;

  -- Replace the caller's open expectation for this trip (neither checked in nor alerted).
  delete from daybench.improv_safety_checkins
  where user_id = uid
    and trip_id = p_trip_id
    and checked_in_at is null
    and alert_sent_at is null;

  v_id := gen_random_uuid();

  insert into daybench.improv_safety_checkins (
    id, user_id, trip_id, enabled, contact_user_id, contact_email,
    expected_at, window_minutes
  ) values (
    v_id, uid, p_trip_id, true, p_contact_user_id,
    case when p_contact_email = '' then null else p_contact_email end,
    p_expected_at, coalesce(p_window_minutes, 120)
  );

  return v_id;
end;
$$;
revoke execute on function daybench.improv_safety_arm(uuid, uuid, text, timestamptz, integer) from public, anon;
grant execute on function daybench.improv_safety_arm(uuid, uuid, text, timestamptz, integer) to authenticated;

-- Check in: stamp checked_in_at on the caller's open expectation.
create or replace function daybench.improv_safety_checkin(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  update daybench.improv_safety_checkins
  set checked_in_at = now(), updated_at = now()
  where user_id = uid
    and trip_id = p_trip_id
    and enabled = true
    and checked_in_at is null
    and alert_sent_at is null;
  -- No row, no error.
end;
$$;
revoke execute on function daybench.improv_safety_checkin(uuid) from public, anon;
grant execute on function daybench.improv_safety_checkin(uuid) to authenticated;

-- Disarm: delete the caller's open expectation for the trip.
create or replace function daybench.improv_safety_disarm(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  delete from daybench.improv_safety_checkins
  where user_id = uid
    and trip_id = p_trip_id
    and checked_in_at is null
    and alert_sent_at is null;
end;
$$;
revoke execute on function daybench.improv_safety_disarm(uuid) from public, anon;
grant execute on function daybench.improv_safety_disarm(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Sweep
-- ---------------------------------------------------------------------------

create or replace function daybench.improv_safety_sweep()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sending boolean;
  v_alerts integer := 0;
  r record;
  v_traveler_name text;
  v_trip_name text;
  v_title text;
  v_body text;
  v_contact_is_member boolean;
  v_suppressed boolean;
begin
  -- Read the kill switch.
  select sending_enabled into v_sending
  from daybench.improv_safety_config
  where id = 1;

  if v_sending is null then
    v_sending := false;
  end if;

  for r in
    select sc.*
    from daybench.improv_safety_checkins sc
    where sc.enabled = true
      and sc.checked_in_at is null
      and sc.alert_sent_at is null
      and now() >= sc.expected_at + (sc.window_minutes || ' minutes')::interval
  loop
    -- Kill switch is off: leave for later sweep, except rows more
    -- than 24 hours past due are retired so they can never fire late.
    if not v_sending then
      if now() >= r.expected_at + (r.window_minutes || ' minutes')::interval + interval '24 hours' then
        update daybench.improv_safety_checkins
        set alert_sent_at = now(), alert_channel = 'retired', updated_at = now()
        where id = r.id
          and enabled = true
          and checked_in_at is null
          and alert_sent_at is null;
        v_alerts := v_alerts + 1;
      end if;
      continue;
    end if;

    -- Re check facts at fire time.
    -- Row still enabled and unchecked (the select guarantees this, but
    -- re check for the transaction).
    if not exists (
      select 1 from daybench.improv_safety_checkins
      where id = r.id and enabled = true and checked_in_at is null and alert_sent_at is null
    ) then
      continue;
    end if;

    -- Determine delivery channel.
    -- A row with both a contact user and an email uses push only.
    -- Email is for a contact who is not a trip member.
    if r.contact_user_id is not null then
      -- Push route: the contact must still be a member.
      select exists (
        select 1 from daybench.trip_members m
        where m.trip_id = r.trip_id and m.user_id = r.contact_user_id
      ) into v_contact_is_member;

      if not v_contact_is_member then
        -- Contact is no longer a member; suppress.
        update daybench.improv_safety_checkins
        set alert_sent_at = now(), alert_channel = 'suppressed', updated_at = now()
        where id = r.id
          and enabled = true
          and checked_in_at is null
          and alert_sent_at is null;
        v_alerts := v_alerts + 1;
        continue;
      end if;

      -- Build the alert text from allowed fields only.
      select coalesce(p.display_name, 'A traveler') into v_traveler_name
      from daybench.profiles p where p.user_id = r.user_id;
      if v_traveler_name is null then v_traveler_name := 'A traveler'; end if;

      select coalesce(t.payload->>'title', 'their trip') into v_trip_name
      from daybench.trips t where t.id = r.trip_id;
      if v_trip_name is null then v_trip_name := 'their trip'; end if;

      v_title := v_traveler_name || ' has not checked in';
      v_body := v_traveler_name || ' asked you to be notified if they did not check in by '
                || to_char(r.expected_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC'
                || ' during ' || v_trip_name || '. They have not checked in yet.';

      -- Preference suppression (mirrors enqueue_push_event).
      select exists (
        select 1 from public.notification_preferences p
        where p.user_id = r.contact_user_id
          and p.app_id = 'improv'
          and p.category = 'safety.checkin_missed'
          and p.enabled = false
      ) into v_suppressed;

      if v_suppressed then
        update daybench.improv_safety_checkins
        set alert_sent_at = now(), alert_channel = 'suppressed', updated_at = now()
        where id = r.id
          and enabled = true
          and checked_in_at is null
          and alert_sent_at is null;
        v_alerts := v_alerts + 1;
        continue;
      end if;

      -- Insert into outbox (the same shape enqueue_push_event uses).
      insert into public.notification_outbox (
        app_id, recipient_user_id, category, title, body, data,
        collapse_key, ttl_seconds, dedupe_key
      ) values (
        'improv',
        r.contact_user_id,
        'safety.checkin_missed',
        v_title,
        v_body,
        jsonb_build_object('tripId', r.trip_id::text, 'expectationId', r.id::text),
        'safety-checkin',
        3600,
        'safety-checkin:' || r.id::text
      )
      on conflict (dedupe_key) do nothing;

      update daybench.improv_safety_checkins
      set alert_sent_at = now(), alert_channel = 'push', updated_at = now()
      where id = r.id
        and enabled = true
        and checked_in_at is null
        and alert_sent_at is null;

      v_alerts := v_alerts + 1;

    elsif r.contact_email is not null then
      -- Email route: queue the email for the Edge Function.
      insert into daybench.improv_safety_email_queue (expectation_id, contact_email)
      values (r.id, r.contact_email)
      on conflict (expectation_id) do nothing;

      update daybench.improv_safety_checkins
      set alert_sent_at = now(), alert_channel = 'email', updated_at = now()
      where id = r.id
        and enabled = true
        and checked_in_at is null
        and alert_sent_at is null;

      v_alerts := v_alerts + 1;

    else
      -- No contact channel; suppress.
      update daybench.improv_safety_checkins
      set alert_sent_at = now(), alert_channel = 'suppressed', updated_at = now()
      where id = r.id
        and enabled = true
        and checked_in_at is null
        and alert_sent_at is null;
      v_alerts := v_alerts + 1;
    end if;
  end loop;

  return v_alerts;
end;
$$;
revoke execute on function daybench.improv_safety_sweep() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- pg_cron schedule
-- ---------------------------------------------------------------------------

do $$
begin
  perform cron.unschedule('improv-safety-checkin-sweep');
exception when others then
  null;
end;
$$;

select cron.schedule(
  'improv-safety-checkin-sweep',
  '*/5 * * * *',
  $$select daybench.improv_safety_sweep()$$
);

-- ---------------------------------------------------------------------------
-- delete_my_app_data: recreated with safety checkin tables added.
-- Base body: Piece 1's redefinition (improv-restore migration).
-- Additions: improv_safety_checkins, improv_safety_email_queue
-- (through the caller's expectation ids).
-- ---------------------------------------------------------------------------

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

  delete from daybench.trips tr where tr.owner_id = uid
    and not exists (select 1 from daybench.trip_members tm where tm.trip_id = tr.id and tm.user_id <> uid);
  delete from daybench.trip_members where user_id = uid;
  delete from daybench.pro_entitlements where user_id = uid;
  delete from daybench.profiles where user_id = uid;
  delete from daybench.improv_email_inbox where user_id = uid;
  delete from daybench.improv_email_receipts where user_id = uid;
  delete from daybench.improv_email_usage where user_id = uid;
  delete from daybench.improv_email_addresses where user_id = uid;
  delete from daybench.improv_restore_files where user_id = uid;
  -- Piece 2: safety checkin email queue (through the caller's expectations).
  delete from daybench.improv_safety_email_queue
  where expectation_id in (
    select id from daybench.improv_safety_checkins where user_id = uid
  );
  delete from daybench.improv_safety_checkins where user_id = uid;
  delete from public.feedback where user_id = uid;
end;
$function$;
