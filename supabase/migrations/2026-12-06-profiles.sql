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
