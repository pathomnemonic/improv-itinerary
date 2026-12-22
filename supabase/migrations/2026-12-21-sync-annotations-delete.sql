-- Account data deletion now covers annotations (handwriting, stickers, stamps, tape).
-- Base body: the shared space migration's redefinition (the latest one in the chain).
-- Addition: delete from daybench.annotations where updated_by = uid.
-- Apply after 2026-12-21-sync-annotations.sql and 2026-12-21-improv-shared-space.sql. Safe to re-run.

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
  -- Annotations: only the caller's own marks go (updated_by is the author). Marks other members made on a
  -- shared trip stay with the trip; a deleted trip's marks already cascade.
  delete from daybench.annotations where updated_by = uid;
  delete from public.feedback where user_id = uid;
end;
$function$;
