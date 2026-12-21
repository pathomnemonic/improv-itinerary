-- D6 Live shared trip space: durable social rows (reactions and nudges).
-- Settled design: bundle-backend-pieces, Dec 21, 2026.
-- Two tables in daybench: trip_reactions and trip_nudges, following
-- the trip_comments shape.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table daybench.trip_reactions (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references daybench.trips(id) on delete cascade,
  day_id     text null,
  item_id    text null,
  author_id  uuid not null,
  kind       text not null
             check (char_length(kind) between 1 and 16),
  created_at timestamptz not null default now(),
  constraint trip_reactions_target_present
    check (day_id is not null or item_id is not null)
);

-- Toggle uniqueness: two partial unique indexes.
create unique index trip_reactions_item_unique
  on daybench.trip_reactions (trip_id, item_id, author_id, kind)
  where item_id is not null;

create unique index trip_reactions_day_unique
  on daybench.trip_reactions (trip_id, day_id, author_id, kind)
  where day_id is not null and item_id is null;

create table daybench.trip_nudges (
  id            uuid primary key default gen_random_uuid(),
  trip_id       uuid not null references daybench.trips(id) on delete cascade,
  day_id        text null,
  item_id       text null,
  author_id     uuid not null,
  recipient_id  uuid not null,
  note          text not null default ''
                check (char_length(note) <= 200),
  created_at    timestamptz not null default now(),
  read_at       timestamptz null,
  constraint trip_nudges_target_present
    check (day_id is not null or item_id is not null)
);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table daybench.trip_reactions enable row level security;
alter table daybench.trip_nudges enable row level security;

-- Reactions: select for trip readers; insert with author = caller and can_read_trip;
-- delete by author or trip owner. No update.
create policy trip_reactions_select on daybench.trip_reactions
  for select to authenticated
  using (daybench.can_read_trip(trip_id));

create policy trip_reactions_insert on daybench.trip_reactions
  for insert to authenticated
  with check (
    daybench.can_read_trip(trip_id)
    and author_id = (select auth.uid())
  );

create policy trip_reactions_delete on daybench.trip_reactions
  for delete to authenticated
  using (
    author_id = (select auth.uid())
    or daybench.is_trip_owner(trip_id)
  );

-- Nudges: select only where can_read_trip and (recipient or author);
-- no direct client insert (command only); update by recipient only (for read_at).
create policy trip_nudges_select on daybench.trip_nudges
  for select to authenticated
  using (
    daybench.can_read_trip(trip_id)
    and (
      recipient_id = (select auth.uid())
      or author_id = (select auth.uid())
    )
  );

-- Nudge read_at stamping: recipient only.
create policy trip_nudges_update on daybench.trip_nudges
  for update to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

revoke all on daybench.trip_reactions from public, anon;
revoke all on daybench.trip_nudges from public, anon;

-- Reactions: select, insert, delete (no update).
grant select, insert, delete on daybench.trip_reactions to authenticated;
-- Nudges: select, update (insert is through the command only).
grant select, update on daybench.trip_nudges to authenticated;

grant all on daybench.trip_reactions to service_role;
grant all on daybench.trip_nudges to service_role;

-- ---------------------------------------------------------------------------
-- Nudge commands
-- ---------------------------------------------------------------------------

create or replace function daybench.improv_nudge_send(
  p_trip_id uuid,
  p_day_id text,
  p_item_id text,
  p_recipient_id uuid,
  p_note text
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

  -- Caller must be able to read the trip.
  if not daybench.can_read_trip(p_trip_id) then
    raise exception 'you do not have access to this trip' using errcode = '42501';
  end if;

  -- Target must be present.
  if p_day_id is null and p_item_id is null then
    raise exception 'a nudge needs a day or an item' using errcode = '22023';
  end if;

  -- Recipient must be a member of the trip.
  if not exists (
    select 1 from daybench.trip_members m
    where m.trip_id = p_trip_id and m.user_id = p_recipient_id
  ) then
    raise exception 'the recipient is not a member of this trip' using errcode = '22023';
  end if;

  -- Recipient must not be the caller.
  if p_recipient_id = uid then
    raise exception 'you cannot nudge yourself' using errcode = '22023';
  end if;

  v_id := gen_random_uuid();

  insert into daybench.trip_nudges (
    id, trip_id, day_id, item_id, author_id, recipient_id, note
  ) values (
    v_id, p_trip_id, p_day_id, p_item_id, uid, p_recipient_id,
    coalesce(left(p_note, 200), '')
  );

  return v_id;
end;
$$;
revoke execute on function daybench.improv_nudge_send(uuid, text, text, uuid, text) from public, anon;
grant execute on function daybench.improv_nudge_send(uuid, text, text, uuid, text) to authenticated;

create or replace function daybench.improv_nudge_read(p_id uuid)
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

  update daybench.trip_nudges
  set read_at = now()
  where id = p_id and recipient_id = uid;
end;
$$;
revoke execute on function daybench.improv_nudge_read(uuid) from public, anon;
grant execute on function daybench.improv_nudge_read(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- delete_my_app_data: recreated with shared space tables added.
-- Base body: Piece 2's redefinition (safety checkin migration).
-- Additions: trip_reactions (authored), trip_nudges (authored or received).
-- Only the caller's own authorship and received nudges go. Other
-- members' rows on shared trips are preserved.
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
  delete from daybench.improv_safety_email_queue
    where expectation_id in (
      select id from daybench.improv_safety_checkins where user_id = uid
    );
  delete from daybench.improv_safety_checkins where user_id = uid;
  -- Piece 3: shared space. Only the caller's own authorship and
  -- their received nudges. Other members' rows are preserved.
  delete from daybench.trip_reactions where author_id = uid;
  delete from daybench.trip_nudges where author_id = uid or recipient_id = uid;
  delete from public.feedback where user_id = uid;
end;
$function$;
