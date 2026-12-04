-- Deleting your app data must not delete a shared trip for its other members.
-- delete_my_app_data now hands each owned trip that has other members to
-- another member (editors first, then user id for a stable pick; trip_members
-- keeps no joined date) and deletes only trips with no other members. Applied live on the
-- daybench schema 2026-12-04 and round trip verified in a rolled back
-- transaction (shared trip transferred, solo trip deleted, memberships gone).
--
-- trips_owner_guard normally refuses any owner change on update, because
-- transfer is a server command rather than a synced edit. The guard now lets
-- the change through when the server command sets the transaction local flag
-- daybench.allow_owner_transfer, which delete_my_app_data sets.

create or replace function daybench.trips_owner_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if tg_op = 'INSERT' then
    new.owner_id := new.updated_by;
  elsif new.owner_id is distinct from old.owner_id then
    if coalesce(current_setting('daybench.allow_owner_transfer', true), '') <> 'on' then
      raise exception 'trip ownership transfer is a server command, not a synced edit'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;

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
  delete from public.feedback where user_id = uid;
end;
$function$;
