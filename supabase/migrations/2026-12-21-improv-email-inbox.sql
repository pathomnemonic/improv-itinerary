-- Inbound email forwarding tables, commands, retention, and RLS.
-- Settled design: panel-packs/inbound-email-consult-settlement.md, Dec 20, 2026.
-- Four tables, all in daybench, all improv_email_ prefixed.
-- Checked against the live shared database Dec 20, 2026: no collisions.
-- The other apps' inbox tables in the public schema belong to other
-- apps and are not referenced.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table daybench.improv_email_addresses (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  token      text not null unique
             check (token ~ '^[0-9a-f]{32}$'),
  enabled    boolean not null default true,
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now()
);

create table daybench.improv_email_inbox (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references auth.users(id) on delete cascade,
  received_at            timestamptz not null default now(),
  expires_at             timestamptz not null,
  sender_display         text not null
                         check (char_length(sender_display) <= 320),
  subject                text not null
                         check (char_length(subject) <= 500),
  date_header            text not null default ''
                         check (char_length(date_header) <= 100),
  body_text              text not null
                         check (octet_length(body_text) <= 262144),
  stored_bytes           integer not null,
  raw_bytes              integer not null,
  attachments_discarded  boolean not null default false,
  body_available         boolean not null default true
);

create index improv_email_inbox_user_received
  on daybench.improv_email_inbox (user_id, received_at, id);

create index improv_email_inbox_expires
  on daybench.improv_email_inbox (expires_at);

create table daybench.improv_email_receipts (
  user_id      uuid not null references auth.users(id) on delete cascade,
  delivery_key text not null,
  inbox_id     uuid not null,
  accepted_at  timestamptz not null default now(),
  primary key (user_id, delivery_key)
);

create table daybench.improv_email_usage (
  user_id        uuid not null references auth.users(id) on delete cascade,
  bucket_start   timestamptz not null,
  accepted_count integer not null default 0,
  rejected_count integer not null default 0,
  primary key (user_id, bucket_start)
);

-- Project-wide daily cap counter. A single-row table keyed by UTC date.
create table daybench.improv_email_global_daily (
  day            date primary key,
  accepted_count integer not null default 0
);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table daybench.improv_email_addresses enable row level security;
alter table daybench.improv_email_inbox enable row level security;
alter table daybench.improv_email_receipts enable row level security;
alter table daybench.improv_email_usage enable row level security;
alter table daybench.improv_email_global_daily enable row level security;

-- Authenticated: SELECT own rows on addresses and inbox only.
create policy improv_email_addresses_select
  on daybench.improv_email_addresses for select to authenticated
  using (user_id = (select auth.uid()));

create policy improv_email_inbox_select
  on daybench.improv_email_inbox for select to authenticated
  using (user_id = (select auth.uid()));

-- No client insert/update/delete on any of the five tables.
-- Receipts, usage, and global_daily: service role only (no authenticated policies).
revoke all on daybench.improv_email_addresses from public, anon;
revoke all on daybench.improv_email_inbox from public, anon;
revoke all on daybench.improv_email_receipts from public, anon, authenticated;
revoke all on daybench.improv_email_usage from public, anon, authenticated;
revoke all on daybench.improv_email_global_daily from public, anon, authenticated;

grant select on daybench.improv_email_addresses to authenticated;
grant select on daybench.improv_email_inbox to authenticated;

grant all on daybench.improv_email_addresses to service_role;
grant all on daybench.improv_email_inbox to service_role;
grant all on daybench.improv_email_receipts to service_role;
grant all on daybench.improv_email_usage to service_role;
grant all on daybench.improv_email_global_daily to service_role;

-- ---------------------------------------------------------------------------
-- Commands
-- ---------------------------------------------------------------------------

-- Enable: identity from auth.uid() only.
create or replace function daybench.improv_email_enable()
  returns text
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  existing_token text;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select token into existing_token
    from daybench.improv_email_addresses
   where user_id = uid;

  if found then
    update daybench.improv_email_addresses
       set enabled = true
     where user_id = uid and not enabled;
    return existing_token;
  end if;

  existing_token := encode(extensions.gen_random_bytes(16), 'hex');

  insert into daybench.improv_email_addresses (user_id, token)
  values (uid, existing_token);

  return existing_token;
end;
$$;
revoke execute on function daybench.improv_email_enable() from public, anon;
grant execute on function daybench.improv_email_enable() to authenticated;

-- Rotate: atomically replace the token.
create or replace function daybench.improv_email_rotate()
  returns text
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  new_token text;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  new_token := encode(extensions.gen_random_bytes(16), 'hex');

  update daybench.improv_email_addresses
     set token = new_token, rotated_at = now()
   where user_id = uid;

  if not found then
    raise exception 'no address to rotate' using errcode = 'P0002';
  end if;

  return new_token;
end;
$$;
revoke execute on function daybench.improv_email_rotate() from public, anon;
grant execute on function daybench.improv_email_rotate() to authenticated;

-- Disable.
create or replace function daybench.improv_email_disable(p_delete_waiting boolean)
  returns void
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  update daybench.improv_email_addresses
     set enabled = false
   where user_id = uid;

  if p_delete_waiting then
    delete from daybench.improv_email_inbox where user_id = uid;
  end if;
end;
$$;
revoke execute on function daybench.improv_email_disable(boolean) from public, anon;
grant execute on function daybench.improv_email_disable(boolean) to authenticated;

-- Ack: delete the caller's own inbox row.
create or replace function daybench.improv_email_ack(p_id uuid)
  returns void
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  delete from daybench.improv_email_inbox
   where id = p_id and user_id = uid;
end;
$$;
revoke execute on function daybench.improv_email_ack(uuid) from public, anon;
grant execute on function daybench.improv_email_ack(uuid) to authenticated;

-- Dismiss: same deletion semantics as ack.
create or replace function daybench.improv_email_dismiss(p_id uuid)
  returns void
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  delete from daybench.improv_email_inbox
   where id = p_id and user_id = uid;
end;
$$;
revoke execute on function daybench.improv_email_dismiss(uuid) from public, anon;
grant execute on function daybench.improv_email_dismiss(uuid) to authenticated;

-- Preflight: service role only.
create or replace function daybench.improv_email_preflight(p_token text)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  return exists (
    select 1 from daybench.improv_email_addresses
     where token = p_token and enabled = true
  );
end;
$$;
revoke execute on function daybench.improv_email_preflight(text) from public, anon, authenticated;

-- Receive: service role only. One transaction.
create or replace function daybench.improv_email_receive(
  p_token text,
  p_delivery_key text,
  p_raw_bytes integer,
  p_sender_display text,
  p_subject text,
  p_date_header text,
  p_body_text text,
  p_attachments_discarded boolean,
  p_body_available boolean
)
  returns text
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_user_id uuid;
  v_hour_start timestamptz;
  v_day_start timestamptz;
  v_accepted_hour integer;
  v_accepted_day integer;
  v_held integer;
  v_global_today integer;
  v_inbox_id uuid;
  v_stored_bytes integer;
  v_today date;
begin
  -- (a) Bounded purge for the receiving user and project-wide expired receipts.
  delete from daybench.improv_email_inbox
   where user_id in (
     select user_id from daybench.improv_email_addresses where token = p_token
   ) and expires_at <= now();

  delete from daybench.improv_email_receipts
   where ctid in (
     select ctid from daybench.improv_email_receipts
      where accepted_at < now() - interval '7 days'
      limit 1000
   );

  delete from daybench.improv_email_usage
   where ctid in (
     select ctid from daybench.improv_email_usage
      where bucket_start < now() - interval '48 hours'
      limit 1000
   );

  -- (b) Look up token.
  select user_id into v_user_id
    from daybench.improv_email_addresses
   where token = p_token and enabled = true;

  if not found then
    return 'rejected';
  end if;

  -- (c) Dedupe by delivery_key.
  if exists (
    select 1 from daybench.improv_email_receipts
     where user_id = v_user_id and delivery_key = p_delivery_key
  ) then
    return 'duplicate';
  end if;

  -- (d) Quota enforcement.
  v_hour_start := date_trunc('hour', now());
  v_day_start := now() - interval '24 hours';

  select coalesce(sum(accepted_count), 0) into v_accepted_hour
    from daybench.improv_email_usage
   where user_id = v_user_id
     and bucket_start >= v_hour_start - interval '1 hour';

  if v_accepted_hour >= 10 then
    -- Record rejection.
    insert into daybench.improv_email_usage (user_id, bucket_start, rejected_count)
    values (v_user_id, v_hour_start, 1)
    on conflict (user_id, bucket_start) do update
      set rejected_count = daybench.improv_email_usage.rejected_count + 1;
    return 'rejected';
  end if;

  select coalesce(sum(accepted_count), 0) into v_accepted_day
    from daybench.improv_email_usage
   where user_id = v_user_id
     and bucket_start >= v_day_start;

  if v_accepted_day >= 30 then
    insert into daybench.improv_email_usage (user_id, bucket_start, rejected_count)
    values (v_user_id, v_hour_start, 1)
    on conflict (user_id, bucket_start) do update
      set rejected_count = daybench.improv_email_usage.rejected_count + 1;
    return 'rejected';
  end if;

  select count(*) into v_held
    from daybench.improv_email_inbox
   where user_id = v_user_id;

  if v_held >= 25 then
    insert into daybench.improv_email_usage (user_id, bucket_start, rejected_count)
    values (v_user_id, v_hour_start, 1)
    on conflict (user_id, bucket_start) do update
      set rejected_count = daybench.improv_email_usage.rejected_count + 1;
    return 'rejected';
  end if;

  v_today := (now() at time zone 'UTC')::date;

  select coalesce(accepted_count, 0) into v_global_today
    from daybench.improv_email_global_daily
   where day = v_today;

  if coalesce(v_global_today, 0) >= 500 then
    insert into daybench.improv_email_usage (user_id, bucket_start, rejected_count)
    values (v_user_id, v_hour_start, 1)
    on conflict (user_id, bucket_start) do update
      set rejected_count = daybench.improv_email_usage.rejected_count + 1;
    return 'rejected';
  end if;

  -- (e) Accept.
  v_stored_bytes := octet_length(p_body_text);

  insert into daybench.improv_email_inbox (
    user_id, expires_at, sender_display, subject, date_header,
    body_text, stored_bytes, raw_bytes, attachments_discarded, body_available
  ) values (
    v_user_id, now() + interval '7 days', p_sender_display, p_subject, p_date_header,
    p_body_text, v_stored_bytes, p_raw_bytes, p_attachments_discarded, p_body_available
  ) returning id into v_inbox_id;

  insert into daybench.improv_email_receipts (user_id, delivery_key, inbox_id)
  values (v_user_id, p_delivery_key, v_inbox_id);

  insert into daybench.improv_email_usage (user_id, bucket_start, accepted_count)
  values (v_user_id, v_hour_start, 1)
  on conflict (user_id, bucket_start) do update
    set accepted_count = daybench.improv_email_usage.accepted_count + 1;

  insert into daybench.improv_email_global_daily (day, accepted_count)
  values (v_today, 1)
  on conflict (day) do update
    set accepted_count = daybench.improv_email_global_daily.accepted_count + 1;

  return 'accepted';
end;
$$;
revoke execute on function daybench.improv_email_receive(text, text, integer, text, text, text, text, boolean, boolean) from public, anon, authenticated;

-- Purge: service role only. Bounded batches.
create or replace function daybench.improv_email_purge()
  returns integer
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_deleted integer := 0;
  v_batch integer;
begin
  -- Expired inbox rows.
  with d as (
    delete from daybench.improv_email_inbox
     where id in (
       select id from daybench.improv_email_inbox
        where expires_at <= now()
        limit 500
     ) returning 1
  ) select count(*) into v_batch from d;
  v_deleted := v_deleted + v_batch;

  -- Expired receipts (older than 7 days).
  with d as (
    delete from daybench.improv_email_receipts
     where ctid in (
       select ctid from daybench.improv_email_receipts
        where accepted_at < now() - interval '7 days'
        limit 500
     ) returning 1
  ) select count(*) into v_batch from d;
  v_deleted := v_deleted + v_batch;

  -- Expired usage buckets (older than 48 hours).
  with d as (
    delete from daybench.improv_email_usage
     where ctid in (
       select ctid from daybench.improv_email_usage
        where bucket_start < now() - interval '48 hours'
        limit 500
     ) returning 1
  ) select count(*) into v_batch from d;
  v_deleted := v_deleted + v_batch;

  -- Expired global daily counters (older than 48 hours).
  with d as (
    delete from daybench.improv_email_global_daily
     where day < (now() at time zone 'UTC')::date - 2
     returning 1
  ) select count(*) into v_batch from d;
  v_deleted := v_deleted + v_batch;

  return v_deleted;
end;
$$;
revoke execute on function daybench.improv_email_purge() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Retention schedule (pg_cron)
-- ---------------------------------------------------------------------------

-- Unschedule first so re-running is safe.
do $$
begin
  perform cron.unschedule('improv-inbound-email-cleanup');
exception when others then
  -- cron.unschedule raises when the job does not exist in some versions.
  null;
end;
$$;

select cron.schedule(
  'improv-inbound-email-cleanup',
  '*/15 * * * *',
  $$select daybench.improv_email_purge()$$
);

-- ---------------------------------------------------------------------------
-- delete_my_app_data: recreated with the four new tables.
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
  delete from daybench.improv_email_inbox where user_id = uid;
  delete from daybench.improv_email_receipts where user_id = uid;
  delete from daybench.improv_email_usage where user_id = uid;
  delete from daybench.improv_email_addresses where user_id = uid;
  delete from public.feedback where user_id = uid;
end;
$function$;
