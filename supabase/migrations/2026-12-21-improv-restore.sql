-- Lost phone recovery: metadata table, private storage bucket, and RLS.
-- Settled design: bundle-backend-pieces, Dec 21, 2026.
-- One table in daybench, improv_restore_ prefixed.
-- One private storage bucket, improv-restore.
-- Storage policies are deliberately absent: all object access is
-- mediated by the improv-restore Edge Function using the service role
-- and short lived signed URLs. An account deletion cascades the
-- metadata row; the orphaned ciphertext object in storage is removed
-- by the function's purge action.

-- ---------------------------------------------------------------------------
-- Storage bucket
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('improv-restore', 'improv-restore', false);

-- No storage policies for any client role (authenticated, anon, or public).
-- Every read and write goes through the improv-restore Edge Function,
-- which uses the service role key from its own environment and mints
-- short lived signed URLs. This is deliberate.

-- ---------------------------------------------------------------------------
-- Metadata table
-- ---------------------------------------------------------------------------

create table daybench.improv_restore_files (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  object_path text not null,
  bytes      integer not null
             check (bytes between 1 and 5242880),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table daybench.improv_restore_files enable row level security;

-- Authenticated: SELECT own row only (metadata; content is never in the database).
create policy improv_restore_files_select
  on daybench.improv_restore_files for select to authenticated
  using (user_id = (select auth.uid()));

-- No client insert, update, or delete grants.
revoke all on daybench.improv_restore_files from public, anon;
grant select on daybench.improv_restore_files to authenticated;
grant all on daybench.improv_restore_files to service_role;

-- ---------------------------------------------------------------------------
-- delete_my_app_data: recreated with the restore table added.
-- Base body: the email inbox migration's definition (carried in Part 3).
-- Addition: delete the caller's improv_restore_files row.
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
  -- Piece 1: restore metadata (the ciphertext object in storage
  -- cannot be deleted from SQL; the purge action removes orphans).
  delete from daybench.improv_restore_files where user_id = uid;
  delete from public.feedback where user_id = uid;
end;
$function$;
